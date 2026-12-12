// Run the built site + functions locally without the Netlify CLI:
//   npm run build && npm run serve   → http://localhost:8888
// Data lives in memory (resets on restart). Use `netlify dev` for real Blobs storage.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const routes = {};
for (const f of ["events", "scan", "clubs", "checkout", "whop-webhook", "import"]) {
  const m = await import(join(root, "netlify/functions", f + ".js"));
  routes[m.config.path] = m.default;
}
routes["/.netlify/functions/scan-background"] = (await import(join(root, "netlify/functions/scan-background.js"))).default;
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost:8888");
  const fn = routes[url.pathname];
  if (fn) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
    const r = await fn(new Request(url, { method: req.method, headers: req.headers, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  let file = join(root, "dist", url.pathname);
  try {
    if (url.pathname === "/") throw 0;
    const data = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(await readFile(join(root, "dist/index.html")));
  }
}).listen(8888, () => console.log("http://localhost:8888"));
