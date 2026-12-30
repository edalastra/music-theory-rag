import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { PDFParse } from "pdf-parse";

export type PdfPage = { num: number; text: string };
export type PdfDocument = { pages: PdfPage[]; hash: string };

/** SHA-256 do conteúdo do arquivo; muda sempre que o PDF muda. */
export function hashBuffer(buffer: Buffer): string {
    return createHash("sha256").update(buffer).digest("hex");
}

export async function hashFile(filePath: string): Promise<string> {
    return hashBuffer(await fs.readFile(filePath));
}

/** Lê o PDF página por página (num começa em 1). */
export async function loadPdf(filePath: string): Promise<PdfDocument> {
    const pdfBuffer = await fs.readFile(filePath);
    const hash = hashBuffer(pdfBuffer);
    const parser = new PDFParse({ data: pdfBuffer });
    try {
        const result = await parser.getText();
        const pages = result.pages.map((page) => ({ num: page.num, text: page.text ?? "" }));
        return { pages, hash };
    } finally {
        await parser.destroy();
    }
}
