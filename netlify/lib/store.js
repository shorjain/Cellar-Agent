// Tiny key-value layer. Uses Netlify Blobs when deployed (or under `netlify dev`),
// and falls back to process memory so the functions still run anywhere else.
import { getStore } from "@netlify/blobs";

const mem = new Map();

function memStore(name) {
  if (!mem.has(name)) mem.set(name, new Map());
  const m = mem.get(name);
  return {
    async get(key) { return m.has(key) ? structuredClone(m.get(key)) : null; },
    async set(key, val) { m.set(key, structuredClone(val)); },
    async del(key) { m.delete(key); },
    async keys() { return [...m.keys()]; },
  };
}

function blobStore(name) {
  const s = getStore({ name, consistency: "strong" });
  return {
    async get(key) { return s.get(key, { type: "json" }); },
    async set(key, val) { await s.setJSON(key, val); },
    async del(key) { await s.delete(key); },
    async keys() { const { blobs } = await s.list(); return blobs.map((b) => b.key); },
  };
}

let useMemory = null;
export function store(name) {
  if (useMemory === null) {
    try { getStore({ name: "probe" }); useMemory = false; }
    catch { useMemory = true; console.warn("[store] Netlify Blobs not available, using in-memory store"); }
  }
  return useMemory ? memStore(name) : blobStore(name);
}

export async function all(name) {
  const s = store(name);
  const keys = await s.keys();
  return (await Promise.all(keys.map((k) => s.get(k)))).filter(Boolean);
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

export const env = (k, d) => (globalThis.Netlify?.env?.get(k) ?? process.env[k] ?? d);

// Sample events are laid out relative to an anchor time that stays fixed for
// 3 hours, so countdowns tick down instead of resetting on every refresh.
export async function sampleAnchor() {
  const s = store("scan");
  const a = await s.get("sampleAnchor");
  if (a && Date.now() - a < 3 * 3_600_000) return a;
  const now = Date.now();
  await s.set("sampleAnchor", now);
  return now;
}
