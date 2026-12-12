// GET /.netlify/functions/string-progress?since=<seq>
//   -> { sample, running, mode, run, events:[{seq,ts,site,item,price?,status,via?,note?}] }   (poll ~1s with since=<last seq>)
// GET /.netlify/functions/string-progress?live=1
//   -> text/event-stream. With STRING_API_KEY: runs a short live String price check (search) and streams each event.
//      Without a key: replays the cached scrape with realistic timing. Each SSE message is one event JSON.
// The full scrape (stealth browser + fetch) runs from scripts/string/*.mjs and writes data/string_progress.json.
import cached from "../../data/string_progress.json" with { type: "json" };
import products from "../../data/products.json" with { type: "json" };
import { json } from "../../shared/http.js";
import { search, hasKey, hostOf } from "../../shared/string-client.js";
import { offersFromSearch } from "../../scripts/string/parse.mjs";

async function latest() {
  // local dev: read the file fresh so a running scrape shows up live; deployed: bundled snapshot
  try {
    const { readFile } = await import("node:fs/promises");
    return JSON.parse(await readFile(new URL("../../data/string_progress.json", import.meta.url), "utf8"));
  } catch {
    return cached;
  }
}

function sse(run) {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let seq = 0;
      const send = (e) => controller.enqueue(enc.encode(`data: ${JSON.stringify({ seq: ++seq, ts: new Date().toISOString(), ...e })}\n\n`));
      try { await run(send); } catch (e) { send({ status: "error", site: "string", item: "live run", note: String(e.message).slice(0, 120) }); }
      send({ status: "done", site: "", item: "live run" });
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "access-control-allow-origin": "*" } });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("live")) {
    if (!hasKey()) {
      return sse(async (send) => {
        send({ status: "start", site: "string", item: "replaying cached scrape", note: "demo mode (no STRING_API_KEY)" });
        for (const { seq, ts, ...e } of cached.events.filter((e) => e.status !== "done").slice(0, 40)) { await sleep(350); send({ ...e, replay: true }); }
      });
    }
    // live: 3 SKUs, String search in parallel, ~5-10s total (fits a serverless timeout)
    const picks = products.filter((p) => ["sparkling", "aperitif", "wine_red"].includes(p.category)).sort(() => Math.random() - 0.5).slice(0, 3);
    return sse(async (send) => {
      send({ status: "start", site: "string", item: `${picks.length} SKUs`, note: "live String search" });
      // hard cap ~9s so it fits a serverless function timeout; slow searches report as timed out
      await Promise.all(picks.map(async (p) => {
        send({ status: "visiting", site: "google (via String search)", item: p.name, via: "string_search" });
        try {
          const offers = offersFromSearch(p.name, await search(`${p.name} price New York`, {}, { timeoutMs: 9000 }));
          for (const o of offers.slice(0, 3)) send({ status: "found", site: hostOf(o.source_url) || o.seller, item: p.name, price: o.price_per_btl, via: o.via, note: o.location });
          if (!offers.length) send({ status: "blocked", site: "google (via String search)", item: p.name, note: "no prices in results" });
        } catch (e) {
          send({ status: "error", site: "google (via String search)", item: p.name, note: e.name === "TimeoutError" ? "timed out (9s cap)" : String(e.message).slice(0, 100) });
        }
      }));
    });
  }
  const data = await latest();
  const since = Number(url.searchParams.get("since") || 0);
  return json({ ...data, events: data.events.filter((e) => e.seq > since) });
};
