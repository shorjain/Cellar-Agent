// Run the built site + functions locally without the Netlify CLI:
//   npm run build && npm run serve   → http://localhost:8888
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const routes = {};
// Cellar Agent endpoints (no config.path -> served at the Netlify default URL)
for (const f of ["forecast", "suggest-order", "cash", "data", "today", "shop", "string-progress", "string-competitors"]) {
  const m = await import(join(root, "netlify/functions", f + ".js"));
  routes["/.netlify/functions/" + f] = m.default;
}
// Netlify Server (/api/pay, /api/chat, /api/onboard): chat answers offline (canned) without a model key
const server = (await import(join(root, "netlify/server/index.mjs"))).default;
const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost:8888");
  const fn = routes[url.pathname] || (url.pathname.startsWith("/api/") ? server : null);
  if (fn) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await fn(new Request(url, { method: req.method, headers: req.headers, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    if (!r.body) return res.end();
    for await (const chunk of r.body) res.write(chunk); // streams (SSE) pass through as they arrive
    return res.end();
  }
  let file = join(root, "dist", url.pathname);
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(await readFile(join(root, "dist/index.html")));
  }
}).listen(process.env.PORT || 8888, () => console.log("http://localhost:" + (process.env.PORT || 8888)));
