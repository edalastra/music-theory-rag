import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Raiz do projeto: src/config/ (dev) e dist/config/ (build) ficam dois níveis abaixo dela.
const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function fromRoot(relativePath: string): string {
    return path.resolve(PROJECT_ROOT, relativePath);
}

function readString(name: string, fallback: string): string {
    const value = process.env[name]?.trim();
    return value ? value : fallback;
}

function readInt(name: string, fallback: number, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}): number {
    const raw = process.env[name]?.trim();
    if (!raw) return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new Error(`Variável de ambiente ${name} inválida: "${raw}" (esperado inteiro entre ${min} e ${max})`);
    }
    return value;
}

function readBool(name: string): boolean {
    return process.env[name]?.trim().toLowerCase() === "true";
}

const region = readString("AWS_REGION", "us-east-1");

export const config = {
    paths: {
        root: PROJECT_ROOT,
        // Pasta da base de conhecimento; todos os .pdf dentro dela (inclusive subpastas) são indexados.
        kb: fromRoot(readString("KB_DIR", "kb")),
        lancedb: fromRoot(readString("LANCEDB_PATH", "ex_lancedb")),
        indexHtml: fromRoot("public/index.html"),
    },
    index: {
        tableName: readString("LANCEDB_TABLE", "teoria_musical"),
        // Força reindexar: `REINDEX=true npm run dev` ou `npm run dev -- --reindex`
        reindex: readBool("REINDEX") || process.argv.includes("--reindex"),
        chunkSize: readInt("CHUNK_SIZE", 1200),
        chunkOverlap: readInt("CHUNK_OVERLAP", 200, { min: 0 }),
    },
    retrieval: {
        topK: readInt("TOP_K", 4),
    },
    bedrock: {
        region,
        chatModelId: readString("BEDROCK_MODEL_ID", "us.anthropic.claude-sonnet-4-5-20250929-v1:0"),
        embeddingModelId: readString("BEDROCK_EMBEDDING_MODEL_ID", "amazon.titan-embed-text-v2:0"),
        temperature: 0,
    },
    http: {
        port: readInt("PORT", 3001, { max: 65535 }),
    },
    history: {
        // Trocas (pergunta + resposta) mantidas por sessão; as mais antigas saem primeiro.
        maxTurns: readInt("HISTORY_MAX_TURNS", 6, { min: 0 }),
        // Sessões sem uso por mais tempo que isso são apagadas da memória.
        ttlMs: readInt("HISTORY_TTL_MINUTES", 60) * 60_000,
    },
} as const;

if (config.index.chunkOverlap >= config.index.chunkSize) {
    throw new Error(`CHUNK_OVERLAP (${config.index.chunkOverlap}) precisa ser menor que CHUNK_SIZE (${config.index.chunkSize})`);
}

export type Config = typeof config;
