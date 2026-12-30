import type { IncomingMessage, ServerResponse } from "node:http";

/** Erro com status HTTP; o servidor devolve `status` e `message` ao cliente. */
export class HttpError extends Error {
    constructor(public readonly status: number, message: string) {
        super(message);
    }
}

const MAX_BODY_BYTES = 1_000_000;

export async function readJsonBody(req: IncomingMessage): Promise<unknown> {
    let body = "";
    for await (const chunk of req) {
        body += chunk;
        if (body.length > MAX_BODY_BYTES) throw new HttpError(413, "Corpo da requisição muito grande");
    }
    if (!body) return {};
    try {
        return JSON.parse(body);
    } catch {
        throw new HttpError(400, "JSON inválido");
    }
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(payload));
}
