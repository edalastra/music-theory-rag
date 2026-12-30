import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { RetrievedChunk, Retriever } from "./retriever.js";
import type { HistoryStore, Turn } from "./history.js";
import {
    CONDENSE_SYSTEM_PROMPT,
    SYSTEM_PROMPT,
    buildCondenseMessage,
    buildUserMessage,
    formatContext,
} from "../prompts/teoria-musical.js";
import { logger } from "../lib/logger.js";

export type RagDeps = {
    retriever: Retriever;
    model: BaseChatModel;
};

/** Página consultada para responder; `distance` é a menor distância entre os chunks dessa página. */
export type Source = { source: string; page: number; distance: number };

export type RagAnswer = {
    answer: string;
    sources: Source[];
    /** Pergunta usada na busca (reescrita a partir do histórico, ou a original). */
    searchQuery: string;
};

type ChatMessage = { role: "system" | "human" | "ai"; content: string };

const log = logger("modelo");

/** Agrupa os chunks por arquivo + página, ordenando do mais parecido para o menos. */
export function toSources(chunks: RetrievedChunk[]): Source[] {
    const byPage = new Map<string, Source>();
    for (const { source, page, distance } of chunks) {
        const key = `${source}#${page}`;
        const current = byPage.get(key);
        if (!current || distance < current.distance) byPage.set(key, { source, page, distance });
    }
    return [...byPage.values()].sort((a, b) => a.distance - b.distance);
}

/** Histórico como mensagens alternadas usuário/assistente. Só texto: o contexto recuperado não é repetido. */
export function historyToMessages(history: Turn[]): ChatMessage[] {
    return history.flatMap((turn): ChatMessage[] => [
        { role: "human", content: turn.question },
        { role: "ai", content: turn.answer },
    ]);
}

/** RAG sem estado: recebe o histórico pronto e não guarda nada. */
export function createRagService({ retriever, model }: RagDeps) {
    /** Sem histórico, a pergunta já é a busca. Com histórico, o modelo a reescreve como pergunta independente. */
    async function condenseQuestion(question: string, history: Turn[]): Promise<string> {
        if (history.length === 0) return question;

        log.info(`Reescrevendo a pergunta com ${history.length} trocas de histórico...`);
        const response = await model.invoke([
            { role: "system", content: CONDENSE_SYSTEM_PROMPT },
            { role: "human", content: buildCondenseMessage(history, question) },
        ]);
        const rewritten = response.text.trim();
        log.info(`Pergunta para busca: ${rewritten || question}`);
        return rewritten || question;
    }

    async function answerQuestion(question: string, history: Turn[] = []): Promise<RagAnswer> {
        console.log(`[pergunta] ${question}`);
        const searchQuery = await condenseQuestion(question, history);
        const chunks = await retriever.retrieve(searchQuery);
        const context = formatContext(chunks);

        log.info("Enviando pergunta ao modelo...");
        const response = await model.invoke([
            { role: "system", content: SYSTEM_PROMPT },
            ...historyToMessages(history),
            { role: "human", content: buildUserMessage(question, context) },
        ]);
        log.info("Resposta recebida");

        // `.text` junta os blocos de texto quando `content` vem como lista (ex.: Claude no Bedrock).
        return { answer: response.text, sources: toSources(chunks), searchQuery };
    }

    return { answerQuestion };
}

export type RagService = ReturnType<typeof createRagService>;

/** Conversa com memória: busca o histórico da sessão, responde e grava a nova troca. */
export function createChatService({ rag, history }: { rag: RagService; history: HistoryStore }) {
    async function ask(sessionId: string, question: string): Promise<RagAnswer> {
        const result = await rag.answerQuestion(question, history.get(sessionId));
        // Só grava depois de responder: uma pergunta que falhou não entra no histórico.
        history.append(sessionId, { question, answer: result.answer });
        return result;
    }

    function reset(sessionId: string): void {
        history.clear(sessionId);
    }

    return { ask, reset };
}

export type ChatService = ReturnType<typeof createChatService>;
