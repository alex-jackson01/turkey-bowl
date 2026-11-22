import "./flag.js";
import { createCore } from "../server/core.mjs";
import { mount, initToken } from "../client/app.jsx";

// Runs the real server logic inside the page and answers the app's /api calls from memory.
// Data is saved with Claude's artifact storage when it's available.
const DB_KEY = "tb-demo-db";
const TOKEN_KEY = "tb-demo-token";
const hasStorage = () => typeof window.storage?.get === "function";

async function readKey(key) {
  if (!hasStorage()) return null;
  try { const r = await window.storage.get(key); return r ? r.value : null; } catch (e) { return null; }
}
function writeKey(key, value) {
  if (!hasStorage()) return;
  try { Promise.resolve(window.storage.set(key, value)).catch(() => {}); } catch (e) { /* ignore */ }
}

async function boot() {
  let db = null;
  try { const raw = await readKey(DB_KEY); db = raw ? JSON.parse(raw) : null; } catch (e) { db = null; }
  const core = createCore({ db, demo: true, feedEnabled: false, persist: (d) => writeKey(DB_KEY, JSON.stringify(d)) });

  const realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = async (url, init = {}) => {
    const u = new URL(String(url), "http://demo.local");
    if (!u.pathname.startsWith("/api/")) { if (realFetch) return realFetch(url, init); throw new Error("fetch unavailable"); }
    const h = init.headers || {};
    const token = String(h.Authorization || h.authorization || "").replace(/^Bearer\s+/i, "");
    const body = init.body ? JSON.parse(init.body) : {};
    const r = await core.handle({ method: String(init.method || "GET").toUpperCase(), path: u.pathname, search: u.searchParams, token, body });
    const payload = JSON.stringify(r.body);
    return { ok: r.status < 400, status: r.status, json: async () => JSON.parse(payload) };
  };

  window.__TB_SAVE_TOKEN__ = (t) => writeKey(TOKEN_KEY, t);
  initToken(await readKey(TOKEN_KEY));
  core.startTimers();
  mount();
}
boot();
