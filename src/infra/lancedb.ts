import * as lancedb from "@lancedb/lancedb";

export type Connection = lancedb.Connection;
export type Table = lancedb.Table;

/** Metadados de cada chunk, gravados como colunas na tabela. */
export type ChunkMetadata = {
    /** Caminho do PDF relativo à pasta da base, ex.: "file.pdf" ou "harmonia/acordes.pdf". */
    source: string;
    /** Página do PDF (começa em 1). */
    page: number;
    /** Posição do chunk dentro do seu documento (0, 1, 2...). */
    chunkIndex: number;
    /** SHA-256 do PDF no momento da indexação. */
    docHash: string;
    /** Modelo que gerou o vetor. */
    embeddingModel: string;
};

/** Linha da tabela de chunks. `id` é "<source>#<chunkIndex>", único entre todos os PDFs. */
export type ChunkRow = ChunkMetadata & { id: string; text: string; vector: number[] };

export function chunkId(source: string, chunkIndex: number): string {
    return `${source}#${chunkIndex}`;
}

/** Literal SQL para filtros do LanceDB (ex.: `source IN (...)`), com aspas simples escapadas. */
export function sqlString(value: string): string {
    return `'${value.replaceAll("'", "''")}'`;
}

export function connect(uri: string): Promise<Connection> {
    return lancedb.connect(uri);
}

// listTables() devolve um iterador assíncrono paginado; para no primeiro nome igual.
export async function hasTable(db: Connection, name: string): Promise<boolean> {
    for await (const tableName of db.listTables()) {
        if (tableName === name) return true;
    }
    return false;
}
