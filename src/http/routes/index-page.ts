import fs from "node:fs/promises";
import type { RouteHandler } from "../server.js";

export function indexPageRoute(indexHtmlPath: string): RouteHandler {
    return async (_req, res) => {
        const html = await fs.readFile(indexHtmlPath);
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
    };
}
