export type Logger = {
    info: (message: string) => void;
    error: (message: string, error?: unknown) => void;
};

/** Logger com prefixo, ex.: logger("retriever").info("...") → "[retriever] ..." */
export function logger(scope: string): Logger {
    return {
        info: (message) => console.log(`[${scope}] ${message}`),
        error: (message, error) => (error === undefined
            ? console.error(`[${scope}] ${message}`)
            : console.error(`[${scope}] ${message}`, error)),
    };
}
