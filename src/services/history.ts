/** Uma troca da conversa: pergunta do usuário e resposta do assistente. */
export type Turn = { question: string; answer: string };

export type HistoryStoreOptions = {
    /** Quantas trocas guardar por sessão; as mais antigas são descartadas. */
    maxTurns: number;
    /** Sessões sem uso por mais tempo que isso são apagadas. */
    ttlMs: number;
    /** Relógio injetável (para testes). */
    now?: () => number;
};

type Session = { turns: Turn[]; updatedAt: number };

/** Histórico em memória, por sessão. Some quando o processo reinicia. */
export function createHistoryStore({ maxTurns, ttlMs, now = Date.now }: HistoryStoreOptions) {
    const sessions = new Map<string, Session>();

    function pruneExpired(): void {
        const cutoff = now() - ttlMs;
        for (const [id, session] of sessions) {
            if (session.updatedAt < cutoff) sessions.delete(id);
        }
    }

    function get(sessionId: string): Turn[] {
        pruneExpired();
        return [...(sessions.get(sessionId)?.turns ?? [])];
    }

    function append(sessionId: string, turn: Turn): void {
        pruneExpired();
        const session = sessions.get(sessionId) ?? { turns: [], updatedAt: now() };
        session.turns.push(turn);
        if (session.turns.length > maxTurns) session.turns.splice(0, session.turns.length - maxTurns);
        session.updatedAt = now();
        sessions.set(sessionId, session);
    }

    function clear(sessionId: string): void {
        sessions.delete(sessionId);
    }

    return { get, append, clear, size: () => sessions.size };
}

export type HistoryStore = ReturnType<typeof createHistoryStore>;
