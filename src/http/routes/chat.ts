import { randomUUID } from "node:crypto";
import type { ChatService } from "../../services/rag.js";
import type { RouteHandler } from "../server.js";
import { HttpError, readJsonBody, sendJson } from "../utils.js";

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export function parseQuestion(body: unknown): string {
    const question = (body as { question?: unknown } | null)?.question;
    if (typeof question !== "string" || !question.trim()) {
        throw new HttpError(400, "Pergunta inválida");
    }
    return question.trim();
}

/** sessionId opcional; quando ausente, devolve undefined para o chamador criar um novo. */
export function parseSessionId(body: unknown): string | undefined {
    const sessionId = (body as { sessionId?: unknown } | null)?.sessionId;
    if (sessionId === undefined || sessionId === null || sessionId === "") return undefined;
    if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) {
        throw new HttpError(400, "sessionId inválido");
    }
    return sessionId;
}

/**
 * POST /api/chat  { question, sessionId? } → { answer, sources, sessionId }
 * Sem sessionId, cria uma conversa nova; o cliente reenvia o sessionId recebido para manter o histórico.
 */
export function chatRoute(chat: ChatService): RouteHandler {
    return async (req, res) => {
        const body = await readJsonBody(req);
        const question = parseQuestion(body);
        const sessionId = parseSessionId(body) ?? randomUUID();
        const { answer, sources } = await chat.ask(sessionId, question);
        sendJson(res, 200, { answer, sources, sessionId });
    };
}

/** POST /api/chat/reset  { sessionId } → { ok: true }  Apaga o histórico da conversa. */
export function resetChatRoute(chat: ChatService): RouteHandler {
    return async (req, res) => {
        const sessionId = parseSessionId(await readJsonBody(req));
        if (!sessionId) throw new HttpError(400, "sessionId obrigatório");
        chat.reset(sessionId);
        sendJson(res, 200, { ok: true });
    };
}
