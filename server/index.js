// Servidor local do app: guarda os dados em data/db.json e as fotos em data/uploads.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { ENTITIES, runOp } from "../src/lib/dbops.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 4173;
const HOST = "127.0.0.1";
const DEV = process.argv.includes("--dev");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ---------- Banco (um arquivo JSON, gravado de forma atômica) ---------- */
let db = { entities: Object.fromEntries(ENTITIES.map((e) => [e, []])), profile: { id: "local", role: "admin", display_name: "" } };

if (fs.existsSync(DB_FILE)) {
  try {
    const saved = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    db.entities = { ...db.entities, ...(saved.entities || {}) };
    db.profile = { ...db.profile, ...(saved.profile || {}) };
  } catch (e) {
    const bak = `${DB_FILE}.corrompido-${Date.now()}`;
    fs.copyFileSync(DB_FILE, bak);
    console.error(`db.json ilegível; cópia guardada em ${bak}. Começando vazio.`);
  }
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 50);
}
function flush() {
  clearTimeout(saveTimer);
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
process.on("SIGINT", () => { flush(); process.exit(0); });
process.on("SIGTERM", () => { flush(); process.exit(0); });

const now = () => new Date().toISOString();
const table = (name) => {
  if (!ENTITIES.includes(name)) throw Object.assign(new Error(`Entidade desconhecida: ${name}`), { status: 404 });
  return db.entities[name];
};
function applyOp(op, name, params) {
  const rows = table(name);
  const { result, put, remove } = runOp(op, name, rows, params);
  if (put.length || remove.length) {
    const byId = new Map(rows.map((r) => [r.id, r]));
    remove.forEach((id) => byId.delete(id));
    put.forEach((r) => byId.set(r.id, r));
    db.entities[name] = [...byId.values()];
    persist();
  }
  return result;
}

/* ---------- HTTP ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2", ".map": "application/json",
};
const readBody = (req, limit = 25 * 1024 * 1024) =>
  new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error("Arquivo grande demais"), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
const json = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

async function handleApi(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean).slice(1); // remove "api"
  if (parts[0] === "entities" && req.method === "POST" && parts.length === 3) {
    const [, name, op] = parts;
    const body = JSON.parse((await readBody(req)).toString() || "{}");
    return json(res, 200, applyOp(op, name, body));
  }
  if (parts[0] === "profile") {
    if (req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString() || "{}");
      if (typeof body.display_name === "string") db.profile.display_name = body.display_name.slice(0, 40);
      persist();
    }
    return json(res, 200, db.profile);
  }
  if (parts[0] === "upload" && req.method === "POST") {
    const type = req.headers["content-type"] || "application/octet-stream";
    if (!type.startsWith("image/")) return json(res, 400, { error: "Envie uma imagem" });
    const ext = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" }[type] || ".img";
    const id = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, id), await readBody(req));
    return json(res, 200, { file_uri: id });
  }
  if (parts[0] === "files" && req.method === "GET" && parts[1]) {
    const name = path.basename(decodeURIComponent(parts[1]));
    const file = path.join(UPLOAD_DIR, name);
    if (!fs.existsSync(file)) return json(res, 404, { error: "Arquivo não encontrado" });
    res.writeHead(200, { "Content-Type": MIME[path.extname(name)] || "application/octet-stream", "Cache-Control": "private, max-age=86400" });
    return fs.createReadStream(file).pipe(res);
  }
  if (parts[0] === "import" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString() || "{}");
    if (!body.entities || typeof body.entities !== "object") return json(res, 400, { error: "Arquivo de backup inválido" });
    flush();
    fs.copyFileSync(DB_FILE, `${DB_FILE}.antes-da-importacao`);
    ENTITIES.forEach((e) => (db.entities[e] = Array.isArray(body.entities[e]) ? body.entities[e] : []));
    if (body.profile?.display_name) db.profile.display_name = String(body.profile.display_name).slice(0, 40);
    flush();
    return json(res, 200, { ok: true });
  }
  if (parts[0] === "backup" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="backup-${now().slice(0, 10)}.json"` });
    return res.end(JSON.stringify(db, null, 2));
  }
  return json(res, 404, { error: "Rota não encontrada" });
}

function serveStatic(req, res, url) {
  let file = path.join(DIST, decodeURIComponent(url.pathname));
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, "index.html"); // SPA
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}

let vite = null;
if (DEV) {
  const { createServer } = await import("vite");
  vite = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: "spa" });
} else if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("Pasta dist/ não encontrada. Rode primeiro: npm run build");
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    if (vite) return vite.middlewares(req, res);
    return serveStatic(req, res, url);
  } catch (e) {
    json(res, e.status || 500, { error: e.message });
  }
});
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `A porta ${PORT} já está em uso. Use outra: PORT=4200 npm start` : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`\n  App rodando em http://localhost:${PORT}\n  Dados em: ${DATA_DIR}\n  (Ctrl+C para encerrar)\n`);
});
