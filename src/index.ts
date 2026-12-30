import { config } from "./config/env.js";
import { createChatModel, createEmbeddings } from "./infra/bedrock.js";
import { connect } from "./infra/lancedb.js";
import { createIndexer } from "./services/indexer.js";
import { createRetriever } from "./services/retriever.js";
import { createChatService, createRagService } from "./services/rag.js";
import { createHistoryStore } from "./services/history.js";
import { createHttpServer } from "./http/server.js";
import { chatRoute, resetChatRoute } from "./http/routes/chat.js";
import { indexPageRoute } from "./http/routes/index-page.js";
import { runRepl } from "./cli/repl.js";
import { logger } from "./lib/logger.js";

const log = logger("app");

async function main(): Promise<void> {
    // Infra
    console.log(`[lancedb] Conectando em ${config.paths.lancedb}`);
    const db = await connect(config.paths.lancedb);
    const embeddings = createEmbeddings(config.bedrock);

    // Índice
    const indexer = createIndexer({
        db,
        embeddings,
        embeddingModelId: config.bedrock.embeddingModelId,
        tableName: config.index.tableName,
        kbDir: config.paths.kb,
        chunkSize: config.index.chunkSize,
        chunkOverlap: config.index.chunkOverlap,
    });
    const table = await indexer.ensureIndex({ reindex: config.index.reindex });

    // Modelo e serviços
    console.log("[4/4] Inicializando modelo de chat...");
    const model = createChatModel(config.bedrock);
    console.log(`[4/4] Modelo Bedrock: ${model.model} (${model.region})`);

    const retriever = createRetriever({ table, embeddings, topK: config.retrieval.topK });
    const rag = createRagService({ retriever, model });
    const history = createHistoryStore(config.history);
    const chat = createChatService({ rag, history });
    console.log(`[historico] Até ${config.history.maxTurns} trocas por conversa, expira após ${config.history.ttlMs / 60_000} min sem uso`);

    // Interfaces
    const server = createHttpServer({
        "GET /": indexPageRoute(config.paths.indexHtml),
        "GET /index.html": indexPageRoute(config.paths.indexHtml),
        "POST /api/chat": chatRoute(chat),
        "POST /api/chat/reset": resetChatRoute(chat),
    });
    server.listen(config.http.port, () => console.log(`Interface web: http://localhost:${config.http.port}`));

    await runRepl(chat);

    console.log("Encerrando...");
    server.closeAllConnections();
    server.close();
    db.close();
}

main().catch((error) => {
    log.error("Falha ao iniciar a aplicação", error);
    process.exitCode = 1;
});
