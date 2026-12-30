import type { Turn } from "../services/history.js";

export const SYSTEM_PROMPT =
    "Você é um assistente de RAG sobre teoria musical. Responda apenas com base no contexto recuperado. " +
    "Os trechos podem vir de materiais diferentes; cada um indica o arquivo e a página de origem. " +
    "Cite a fonte ao usar uma informação, no formato (arquivo, p. N). " +
    "Se os materiais divergirem (nomenclatura, notação), mencione a diferença em vez de escolher um em silêncio. " +
    "Use o histórico da conversa só para entender a que a pergunta se refere; os fatos devem vir do contexto. " +
    "Se não houver informação suficiente, diga que não encontrou na base de conhecimento.";

/** Prompt que reescreve uma pergunta de seguimento ("e no modo menor?") como pergunta independente, para a busca. */
export const CONDENSE_SYSTEM_PROMPT =
    "Reescreva a última pergunta do usuário como uma pergunta independente, que faça sentido sem o histórico, " +
    "trocando pronomes e referências implícitas pelos termos de teoria musical a que se referem. " +
    "Se ela já for independente, devolva-a sem mudanças. " +
    "Responda apenas com a pergunta reescrita, sem explicações e sem responder a pergunta.";

export function formatContext(chunks: { text: string; source: string; page: number }[]): string {
    return chunks
        .map((chunk, i) => `Contexto ${i + 1} (${chunk.source}, p. ${chunk.page}):\n${chunk.text}\n`)
        .join("\n");
}

export function buildUserMessage(question: string, context: string): string {
    return `Pergunta: ${question}\n\nContexto recuperado da base de conhecimento: ${context}`;
}

export function buildCondenseMessage(history: Turn[], question: string): string {
    const transcript = history
        .map((turn) => `Usuário: ${turn.question}\nAssistente: ${turn.answer}`)
        .join("\n\n");
    return `Histórico:\n${transcript}\n\nÚltima pergunta: ${question}`;
}
