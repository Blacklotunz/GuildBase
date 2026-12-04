import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { handle } from "./worker.mjs";
import { localDB } from "./local-db.mjs";
const dir = path.resolve("state/shared");
fs.mkdirSync(dir, { recursive: true });
if (!process.env.GUILDBASE_ORGANIZER_KEY || process.env.GUILDBASE_ORGANIZER_KEY.length < 32)
  throw Error("Set GUILDBASE_ORGANIZER_KEY to a private random value of at least 32 characters.");
const env = {
  DB: localDB(path.join(dir, "shared.sqlite")),
  ORGANIZER_KEY: process.env.GUILDBASE_ORGANIZER_KEY,
  ALLOWED_ORIGINS: process.env.GUILDBASE_ALLOWED_ORIGINS || "http://127.0.0.1:8080,http://localhost:8080",
  ROSTER_URL: process.env.GUILDBASE_ROSTER_URL || "http://127.0.0.1:8080/data/site.json",
  CATALOG_URL: process.env.GUILDBASE_CATALOG_URL || "http://127.0.0.1:8080/data/dungeons.json",
};
const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request(`http://127.0.0.1:8787${req.url}`, {
      method: req.method,
      headers: req.headers,
      ...(!["GET", "HEAD"].includes(req.method) ? { body: Buffer.concat(chunks) } : {}),
    });
    const response = await handle(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (_) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end('{"error":"Servizio temporaneamente non disponibile."}');
  }
});
server.listen(8787, "127.0.0.1", () =>
  console.log("Shared local API: http://127.0.0.1:8787 (SQLite in ignored state/shared)"),
);
