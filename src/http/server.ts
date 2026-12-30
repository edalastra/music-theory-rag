import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { HttpError, sendJson } from "./utils.js";
import { logger } from "../lib/logger.js";

export type RouteHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/** Chave no formato "MÉTODO /caminho", ex.: "POST /api/chat". */
export type Routes = Record<string, RouteHandler>;

const log = logger("http");

export function createHttpServer(routes: Routes): Server {
    return createServer(async (req, res) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        const handler = routes[`${req.method} ${pathname}`];

        if (!handler) {
            sendJson(res, 404, { error: "Rota não encontrada" });
            return;
        }

        try {
            await handler(req, res);
        } catch (error) {
            if (error instanceof HttpError) {
                sendJson(res, error.status, { error: error.message });
                return;
            }
            log.error(`Erro em ${req.method} ${pathname}`, error);
            if (!res.headersSent) sendJson(res, 500, { error: "Erro ao processar a pergunta" });
            else res.end();
        }
    });
}
