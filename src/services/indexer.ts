import fs from "node:fs/promises";
import path from "node:path";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import { chunkId, hasTable, sqlString, type ChunkRow, type Connection, type Table } from "../infra/lancedb.js";
import { hashFile, loadPdf } from "./pdf-loader.js";
import { logger } from "../lib/logger.js";

export type IndexerDeps = {
    db: Connection;
    embeddings: EmbeddingsInterface;
    embeddingModelId: string;
    tableName: string;
    /** Pasta da base; todos os .pdf dentro dela (inclusive subpastas) são indexados. */
    kbDir: string;
    chunkSize: number;
    chunkOverlap: number;
};

/** PDF encontrado na pasta da base. `source` é o caminho relativo à pasta, com "/". */
export type KbFile = { source: string; absPath: string; hash: string };

/** O que precisa mudar no índice para ele corresponder à pasta da base. */
export type IndexPlan = { toIndex: KbFile[]; removed: string[]; unchanged: number };

const log = logger("lancedb");

/** Lista os PDFs da pasta (recursivo), em ordem alfabética. Ignora arquivos auxiliares como "x.pdf:Zone.Identifier". */
export async function listPdfs(kbDir: string): Promise<KbFile[]> {
    const entries = await fs.readdir(kbDir, { recursive: true });
    const files: KbFile[] = [];
    for (const entry of entries.sort()) {
        if (path.extname(entry).toLowerCase() !== ".pdf") continue;
        const absPath = path.join(kbDir, entry);
        if (!(await fs.stat(absPath)).isFile()) continue;
        files.push({ source: entry.split(path.sep).join("/"), absPath, hash: await hashFile(absPath) });
    }
    return files;
}

/** Compara os PDFs atuais com o que está indexado (source → docHash). */
export function planIndex(files: KbFile[], indexed: Map<string, string>): IndexPlan {
    const current = new Set(files.map((file) => file.source));
    const toIndex = files.filter((file) => indexed.get(file.source) !== file.hash);
    const removed = [...indexed.keys()].filter((source) => !current.has(source));
    return { toIndex, removed, unchanged: files.length - toIndex.length };
}

export function createIndexer(deps: IndexerDeps) {
    const { db, embeddings, embeddingModelId, tableName, kbDir, chunkSize, chunkOverlap } = deps;
    const splitter = new RecursiveCharacterTextSplitter({ chunkSize, chunkOverlap });

    /** Um PDF → chunks por página → embeddings → linhas da tabela. */
    async function rowsForFile(file: KbFile): Promise<ChunkRow[]> {
        const { pages, hash } = await loadPdf(file.absPath);

        const chunks: Omit<ChunkRow, "vector">[] = [];
        for (const page of pages) {
            if (!page.text.trim()) continue;
            for (const text of await splitter.splitText(page.text)) {
                const chunkIndex = chunks.length;
                chunks.push({
                    id: chunkId(file.source, chunkIndex),
                    text,
                    source: file.source,
                    page: page.num,
                    chunkIndex,
                    docHash: hash,
                    embeddingModel: embeddingModelId,
                });
            }
        }
        console.log(`[2/4] ${file.source}: ${pages.length} páginas, ${chunks.length} chunks`);
        if (chunks.length === 0) return [];

        console.log(`[3/4] ${file.source}: gerando ${chunks.length} embeddings no Bedrock...`);
        const vectors = await embeddings.embedDocuments(chunks.map((chunk) => chunk.text));
        return chunks.map((chunk, i) => ({ ...chunk, vector: vectors[i] }));
    }

    /**
     * Processa cada PDF isoladamente. Um PDF que falha (arquivo corrompido, erro no Bedrock) não impede os outros;
     * ele fica em `failed` e o chamador decide o que fazer com as linhas antigas dele.
     */
    async function rowsForFiles(files: KbFile[]) {
        const rows: ChunkRow[] = [];
        const failed = new Set<string>();
        const empty: string[] = [];
        for (const file of files) {
            try {
                const fileRows = await rowsForFile(file);
                if (fileRows.length === 0) empty.push(file.source);
                rows.push(...fileRows);
            } catch (error) {
                failed.add(file.source);
                const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
                log.error(`Falha ao indexar ${file.source}, arquivo pulado (${reason})`);
            }
        }
        if (empty.length) {
            log.info(`Sem texto extraível (PDF escaneado?), não indexados: ${empty.join(", ")}`);
        }
        return { rows, failed };
    }

    /** Recria a tabela inteira com todos os PDFs da pasta. */
    async function rebuild(files: KbFile[]): Promise<Table> {
        const { rows } = await rowsForFiles(files);
        if (rows.length === 0) throw new Error(`Nenhum texto extraído dos PDFs em ${kbDir}; não há o que indexar`);

        const table = await db.createTable(tableName, rows, { mode: "overwrite" });
        console.log(`[3/4] ${await table.countRows()} vetores salvos no LanceDB (tabela ${tableName})`);
        return table;
    }

    /** Mapa source → docHash do que está indexado, ou o motivo para recriar a tabela inteira. */
    async function readIndexed(table: Table): Promise<Map<string, string> | string> {
        let rows: Partial<ChunkRow>[];
        try {
            rows = await table.query().select(["id", "source", "docHash", "embeddingModel"]).toArray();
        } catch {
            return "índice sem metadados (formato antigo)";
        }
        if (rows.length === 0) return "índice vazio";
        if (rows.some((row) => typeof row.id !== "string")) return "índice no formato de PDF único (formato antigo)";

        const otherModel = rows.find((row) => row.embeddingModel !== embeddingModelId);
        if (otherModel) return `modelo de embedding mudou (${otherModel.embeddingModel} → ${embeddingModelId})`;

        const indexed = new Map<string, string>();
        for (const row of rows) indexed.set(row.source!, row.docHash!);
        return indexed;
    }

    /** Aplica só as diferenças: reindexa PDFs novos ou alterados e apaga os removidos. */
    async function update(table: Table, plan: IndexPlan): Promise<Table> {
        const { rows, failed } = await rowsForFiles(plan.toIndex);

        // PDF que falhou mantém as linhas antigas (se houver) em vez de sumir da base.
        const toDelete = [...plan.removed, ...plan.toIndex.map((file) => file.source).filter((source) => !failed.has(source))];
        if (toDelete.length) await table.delete(`source IN (${toDelete.map(sqlString).join(", ")})`);
        if (rows.length) await table.add(rows);

        console.log(`[3/4] Índice atualizado: ${await table.countRows()} vetores na tabela ${tableName}`);
        return table;
    }

    /**
     * Garante que o índice corresponde aos PDFs da pasta.
     * Recria tudo se não houver tabela, com --reindex, ou se o formato/modelo mudou; senão, atualiza só o que mudou.
     */
    async function ensureIndex({ reindex }: { reindex: boolean }): Promise<Table> {
        const kbLabel = path.relative(process.cwd(), kbDir) || kbDir;
        console.log(`[1/4] Procurando PDFs em ${kbLabel}...`);
        const files = await listPdfs(kbDir);
        if (files.length === 0) throw new Error(`Nenhum PDF encontrado em ${kbLabel}`);
        console.log(`[1/4] ${files.length} PDFs: ${files.map((file) => file.source).join(", ")}`);

        if (!await hasTable(db, tableName)) {
            log.info("Índice não encontrado, criando...");
            return rebuild(files);
        }
        if (reindex) {
            log.info("Reindexando a pedido...");
            return rebuild(files);
        }

        const table = await db.openTable(tableName);
        const indexed = await readIndexed(table);
        if (typeof indexed === "string") {
            log.info(`Reindexando tudo: ${indexed}`);
            return rebuild(files);
        }

        const plan = planIndex(files, indexed);
        if (plan.toIndex.length === 0 && plan.removed.length === 0) {
            log.info(`Índice existente reaproveitado: ${await table.countRows()} vetores de ${files.length} PDFs (use --reindex para recriar)`);
            return table;
        }

        const added = plan.toIndex.filter((file) => !indexed.has(file.source)).map((file) => file.source);
        const changed = plan.toIndex.filter((file) => indexed.has(file.source)).map((file) => file.source);
        log.info(
            `Atualizando índice: ${added.length} novos, ${changed.length} alterados, ${plan.removed.length} removidos, ${plan.unchanged} sem mudança` +
            [["novos", added], ["alterados", changed], ["removidos", plan.removed]]
                .filter(([, list]) => list.length)
                .map(([label, list]) => `\n  ${label}: ${(list as string[]).join(", ")}`)
                .join(""),
        );
        return update(table, plan);
    }

    return { ensureIndex };
}

export type Indexer = ReturnType<typeof createIndexer>;
