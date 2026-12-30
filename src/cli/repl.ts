import { createInterface } from "node:readline/promises";
import type { ChatService } from "../services/rag.js";
import { logger } from "../lib/logger.js";

const EXIT_COMMANDS = new Set(["sair", "exit"]);
const RESET_COMMANDS = new Set(["limpar", "nova"]);
const CLI_SESSION_ID = "cli";
const log = logger("erro");

/** Loop de perguntas no terminal. Resolve quando o usuário digita sair/exit ou fecha a entrada (Ctrl+D). */
export async function runRepl(chat: ChatService): Promise<void> {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log("Base indexada. Digite sua pergunta, \"limpar\" para começar outra conversa ou \"sair\" para encerrar: ");

    try {
        while (true) {
            let question: string;
            try {
                question = (await rl.question("Pergunta> ")).trim();
            } catch {
                break; // entrada fechada
            }

            if (!question) continue;
            const command = question.toLowerCase();
            if (EXIT_COMMANDS.has(command)) break;
            if (RESET_COMMANDS.has(command)) {
                chat.reset(CLI_SESSION_ID);
                console.log("[historico] Conversa reiniciada\n");
                continue;
            }

            // Erro numa pergunta não derruba a sessão.
            try {
                const { answer, sources } = await chat.ask(CLI_SESSION_ID, question);
                console.log(`Resposta> ${answer}`);
                if (sources.length) {
                    console.log(`Fontes> ${sources.map((s) => `${s.source} p. ${s.page}`).join("; ")}`);
                }
            } catch (error) {
                log.error("Falha ao responder a pergunta", error);
            }
            console.log("-".repeat(50) + "\n");
        }
    } finally {
        rl.close();
    }
}
