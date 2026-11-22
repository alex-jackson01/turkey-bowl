// Node HTTP wrapper around the core: serves the built site, the JSON API, and saves data to disk.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCore, HttpError } from "./core.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, "..", "public");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".map": "application/json",
};

export function createApp(opts = {}) {
  const dataDir = opts.dataDir || process.env.DATA_DIR || path.join(HERE, "..", "data");
  const feedEnabled = opts.feedEnabled ?? (process.env.FEED_ENABLED !== "false");

  fs.mkdirSync(dataDir, { recursive: true });
  const dbFile = path.join(dataDir, "db.json");
  let db = null;
  try { db = JSON.parse(fs.readFileSync(dbFile, "utf8")); } catch (e) { /* first run */ }

  const persist = (data) => {
    const tmp = dbFile + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, dbFile);
  };
  const core = createCore({ db, persist: opts.noSave ? undefined : persist, now: opts.now, espn: opts.espn, feedEnabled });

  const sendJson = (res, status, body) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > 1e6) { reject(new HttpError(400, "Request too large.")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch (e) { reject(new HttpError(400, "Invalid JSON.")); } });
    req.on("error", reject);
  });

  function serveStatic(res, pathname) {
    let rel = decodeURIComponent(pathname);
    if (rel === "/" || !path.extname(rel)) rel = "/index.html";
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end("Forbidden"); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": rel === "/index.html" ? "no-cache" : "public, max-age=300" });
      res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      if (!url.pathname.startsWith("/api/")) return serveStatic(res, url.pathname);
      const body = req.method === "POST" ? await readBody(req) : {};
      const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      const r = await core.handle({ method: req.method, path: url.pathname, search: url.searchParams, token, body });
      sendJson(res, r.status, r.body);
    } catch (e) {
      if (res.headersSent) return res.end();
      sendJson(res, e.status || 500, { ok: false, error: e.status ? e.message : "Something went wrong on the server." });
    }
  });

  let timers = [];
  function start(port) {
    timers = core.startTimers();
    return new Promise((resolve) => server.listen(port, () => resolve(server.address().port)));
  }
  function stop() {
    timers.forEach(clearInterval);
    timers = [];
    core.saveNow();
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, start, stop, db: core.db, tickDrafts: core.tickDrafts, pollFeed: core.pollFeed, effectiveStats: core.effectiveStats, saveNow: core.saveNow };
}
