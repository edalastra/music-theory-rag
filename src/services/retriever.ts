import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import type { ChunkRow, Table } from "../infra/lancedb.js";
import { logger } from "../lib/logger.js";

export type RetrievedChunk = {
    id: string;
    text: string;
    source: string;
    page: number;
    chunkIndex: number;
    /** Distância de cosseno; menor = mais parecido. */
    distance: number;
};

export type RetrieverDeps = {
    table: Table;
    embeddings: EmbeddingsInterface;
    topK: number;
};

const log = logger("retriever");

export function createRetriever({ table, embeddings, topK }: RetrieverDeps) {
    /** Busca os topK chunks mais próximos da pergunta. */
    async function retrieve(question: string): Promise<RetrievedChunk[]> {
        log.info("Buscando chunks relevantes no LanceDB...");
        const queryVector = await embeddings.embedQuery(question);
        const rows = await table
            .vectorSearch(queryVector)
            .distanceType("cosine")
            .select(["id", "text", "source", "page", "chunkIndex", "_distance"])
            .limit(topK)
            .toArray() as (Omit<ChunkRow, "vector"> & { _distance: number })[];

        const chunks = rows.map((row) => ({
            id: row.id,
            text: row.text,
            source: row.source,
            page: row.page,
            chunkIndex: row.chunkIndex,
            distance: row._distance,
        }));
        log.info(`${chunks.length} documentos recuperados: ${chunks.map((c) => `${c.source} p.${c.page} (${c.distance.toFixed(3)})`).join(", ")}`);
        return chunks;
    }

    return { retrieve };
}

export type Retriever = ReturnType<typeof createRetriever>;
