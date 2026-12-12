// String (usestring.ai) Web Access API: Instagram actions + page fetch.
// Docs: https://docs.usestring.ai  Auth: Authorization: Bearer $STRING_API_KEY
import { env } from "./store.js";

const BASE = "https://request.usestring.ai/v1";

async function call(path, body) {
  const key = env("STRING_API_KEY");
  if (!key && path.startsWith("/integrations")) throw new Error("STRING_API_KEY not set");
  const r = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!r.ok) throw new Error(`String ${path} ${r.status}: ${r.headers.get("x-string-refusal") || String(text).slice(0, 200)}`);
  return data?.data ?? data;
}

// Find the first array of objects that look like posts, whatever the envelope.
function rows(data) {
  if (Array.isArray(data)) return data;
  for (const k of ["posts", "items", "results", "rows", "data"]) if (Array.isArray(data?.[k])) return data[k];
  return [];
}

export async function instagramPosts(handle, pages = 1) {
  const data = await call("/integrations/instagram/posts", { handle, pages });
  return rows(data).map((p) => ({
    code: p.code || p.shortcode || p.id,
    url: p.url || (p.code ? `https://www.instagram.com/p/${p.code}/` : null),
    caption: p.caption || "",
    imageUrl: p.imageUrl || p.image_url || p.displayUrl || null,
    alt: p.alt || "",
    takenAt: p.takenAt ? new Date(typeof p.takenAt === "number" && p.takenAt < 1e12 ? p.takenAt * 1000 : p.takenAt).toISOString() : null,
    username: p.username || handle,
  }));
}

export async function instagramProfile(handle) {
  return call("/integrations/instagram/profile", { handle });
}

// Any page as markdown (campus event portals, etc.). Works keyless within a daily allowance.
export async function fetchPage(url, { js = false } = {}) {
  const data = await call("/fetch", { url, format: "markdown", ...(js ? { executeJS: true } : {}) });
  return typeof data === "string" ? data : JSON.stringify(data);
}
