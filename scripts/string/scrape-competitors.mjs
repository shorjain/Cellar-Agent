// Competitor scraper (String fetch). Nearby high-end NYC shops publish their catalogs; we read:
//   - Chambers Street Wines (Tribeca, Shopify): products.json (price, in stock, NY distributor = vendor, created_at), collections.json
//   - Flatiron Wines NYC (Shopify): products.json incl. tag last_sold:YYYY-MM-DD (real sales recency) + best-selling sort order
//   - Union Square Wines: category / staff-picks / new-arrivals pages (price, sale price)
// Writes data/competitor_products.json (normalized rows) + data/competitor_insights.json, and merges
// competitor TrendSignals (source:"competitor") into data/trend_signals.json. Progress -> data/string_progress.json.
// These sites expose prices, stock, new arrivals and (Flatiron) last-sold dates, not unit sales.
//   node --env-file-if-exists=.env scripts/string/scrape-competitors.mjs [--max-pages 4]
import { readFile, writeFile } from "node:fs/promises";
import { fetchMarkdown, hasKey } from "../../shared/string-client.js";
import { validateAll, CATEGORIES } from "../../shared/schema.js";
import { parseShopifyProducts, parseUSW, parseShopifyGrid, matchCompetitor, median } from "./parse.mjs";
import { createProgress } from "./progress.mjs";

const DATA = new URL("../../data/", import.meta.url);
const load = async (f) => JSON.parse(await readFile(new URL(f, DATA), "utf8"));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MAX_PAGES = Number(arg("--max-pages", 12)); // 250 products per page; Flatiron NYC has ~2,500
const progress = createProgress({ run: "competitors" });
const now = new Date().toISOString();
const today = now.slice(0, 10);
const r2 = (n) => Math.round(n * 100) / 100;
const r2orNull = (n) => (n == null ? null : r2(n));

// String fetch of raw JSON (Shopify feeds). format:"raw" returns the body as-is.
async function fetchRaw(url) {
  const r = await fetch("https://request.usestring.ai/v1/fetch", {
    method: "POST",
    headers: { "content-type": "application/json", ...(hasKey() ? { authorization: `Bearer ${process.env.STRING_API_KEY}` } : {}) },
    body: JSON.stringify({ url, format: "raw" }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new Error(`String ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return r.text();
}

const STORES = {
  chambers: { name: "Chambers Street Wines", short: "Chambers St", base: "https://chambersstwines.com", area: "Tribeca" },
  flatiron: { name: "Flatiron Wines & Spirits", short: "Flatiron", base: "https://nyc.flatiron-wines.com", area: "Flatiron" },
  usw: { name: "Union Square Wines", short: "Union Sq Wines", base: "https://www.unionsquarewines.com", area: "Union Square" },
};
// note: websearch_results.html?desc2=<type> ignores desc2 and returns the same A-Z list, so we use the item_type pages
const USW_PAGES = [
  ...["red", "white", "rose", "sparkling", "orange", "dessert"].map((t) => `/wines/?item_type=${t}`),
  "/new-arrivals/", "/staff-picks/", "/items-on-sale/",
];

async function shopify(key) {
  const s = STORES[key];
  const rows = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const url = `${s.base}/products.json?limit=250&page=${page}`;
    progress.emit({ status: "visiting", site: new URL(s.base).hostname, item: `catalog page ${page}`, via: "string_fetch" });
    try {
      const got = parseShopifyProducts(JSON.parse(await fetchRaw(url)), { store: s.name, base: s.base, asOf: now });
      rows.push(...got);
      const sold = got.filter((p) => p.last_sold && p.last_sold >= addDays(today, -3)).length;
      progress.emit({ status: "found", site: new URL(s.base).hostname, item: `${got.length} products`, via: "string_fetch", note: sold ? `${sold} sold in last 3 days` : `${got.filter((p) => !p.available).length} sold out` });
      if (got.length < 200) break;
    } catch (e) { progress.emit({ status: "error", site: new URL(s.base).hostname, item: `catalog page ${page}`, note: e.message.slice(0, 120) }); break; }
  }
  return rows;
}
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

const [chambers, flatiron, usw, extras] = await Promise.all([
  shopify("chambers"),
  shopify("flatiron"),
  (async () => {
    const rows = [];
    for (const path of USW_PAGES) {
      progress.emit({ status: "visiting", site: "unionsquarewines.com", item: path, via: "string_fetch" });
      try {
        const { text } = await fetchMarkdown(STORES.usw.base + path);
        const got = parseUSW(text, { page: path });
        rows.push(...got);
        for (const p of got.slice(0, 2)) progress.emit({ status: "found", site: "unionsquarewines.com", item: p.name, price: p.price, via: "string_fetch", note: p.on_sale ? `on sale, was $${p.on_sale.was}` : path });
      } catch (e) { progress.emit({ status: "error", site: "unionsquarewines.com", item: path, note: e.message.slice(0, 120) }); }
    }
    return rows;
  })(),
  (async () => {
    const out = { flatiron_best: [], chambers_collections: [] };
    try {
      progress.emit({ status: "visiting", site: "nyc.flatiron-wines.com", item: "best sellers", via: "string_fetch" });
      const { text } = await fetchMarkdown(`${STORES.flatiron.base}/collections/all-wines?sort_by=best-selling`);
      out.flatiron_best = parseShopifyGrid(text, "nyc.flatiron-wines.com");
      for (const b of out.flatiron_best.slice(0, 5)) progress.emit({ status: "found", site: "nyc.flatiron-wines.com", item: `#${b.rank} best seller: ${b.name}`, price: b.price, via: "string_fetch", note: b.left ? `only ${b.left} left` : undefined });
    } catch (e) { progress.emit({ status: "error", site: "nyc.flatiron-wines.com", item: "best sellers", note: e.message.slice(0, 120) }); }
    try {
      progress.emit({ status: "visiting", site: "chambersstwines.com", item: "collections", via: "string_fetch" });
      const c = JSON.parse(await fetchRaw(`${STORES.chambers.base}/collections.json?limit=250&page=1`));
      out.chambers_collections = (c.collections || []).map((x) => ({ title: x.title, handle: x.handle, products_count: x.products_count ?? null }));
      progress.emit({ status: "found", site: "chambersstwines.com", item: `${out.chambers_collections.length} collections`, via: "string_fetch" });
    } catch (e) { progress.emit({ status: "error", site: "chambersstwines.com", item: "collections", note: e.message.slice(0, 120) }); }
    return out;
  })(),
]);

// dedupe USW rows (same product on several pages), keeping flags
const uswBy = new Map();
for (const p of usw) {
  const prev = uswBy.get(p.url);
  uswBy.set(p.url, prev ? { ...prev, new_arrival: prev.new_arrival || p.new_arrival, staff_pick: prev.staff_pick || p.staff_pick, on_sale: prev.on_sale || p.on_sale } : p);
}
const all = [...chambers, ...flatiron, ...uswBy.values()];

// ---------------- insights ----------------
const cats = CATEGORIES.filter((c) => c !== "other");
const byStore = {};
for (const [key, s] of Object.entries(STORES)) {
  const rows = all.filter((p) => p.store === s.name);
  byStore[key] = {
    store: s.name, area: s.area, products: rows.length,
    sold_out_pct: rows.length ? Math.round((100 * rows.filter((p) => !p.available).length) / rows.length) : null,
    on_sale: rows.filter((p) => p.on_sale).length,
    new_arrivals: rows.filter((p) => p.new_arrival).length,
    categories: Object.fromEntries(cats.map((c) => {
      const r = rows.filter((p) => p.category === c);
      return [c, { n: r.length, median_price: median(r.map((p) => p.price)), sold_out: r.filter((p) => !p.available).length, new: r.filter((p) => p.new_arrival).length, sold_last_3d: r.filter((p) => p.last_sold && p.last_sold >= addDays(today, -3)).length }];
    })),
  };
}

// our products vs theirs
const products = await load("products.json");
const price_matches = [];
for (const o of products) {
  for (const t of all) {
    if (o.category !== t.category && !(o.category === "aperitif" && t.category === "spirits")) continue;
    if (!matchCompetitor(o, t)) continue;
    price_matches.push({ sku: o.sku, name: o.name, our_price: o.price, store: t.store, their_name: t.name, their_price: t.price, diff: r2(o.price - t.price), on_sale: !!t.on_sale, available: t.available, last_sold: t.last_sold || null, url: t.url });
  }
}

// price positioning per category: our shelf vs theirs (median $/btl, 750ml only)
const catalog = await load("catalog.json").catch(() => products);
const price_positioning = cats.map((c) => {
  const row = { category: c, ours: median(catalog.filter((p) => p.category === c).map((p) => p.price)) };
  for (const [key, st] of Object.entries(STORES)) row[key] = r2orNull(median(all.filter((p) => p.store === st.name && p.category === c && (!p.size || /750/.test(p.size))).map((p) => p.price)));
  return row;
});

// who distributes what in NYC (from Shopify vendor fields)
const dist = {};
const distName = (d) => d.replace(/\s*\[[A-Z0-9]+\]\s*$/, "").replace(/\s+(Selections|Wines?|Imports?|Inc\.?|LLC)$/i, "").trim();
for (const p of all.filter((p) => p.distributor && !/^private\b/i.test(p.distributor))) {
  const k = distName(p.distributor);
  dist[k] ??= { distributor: k, products: 0, stores: new Set(), categories: {} };
  dist[k].products++; dist[k].stores.add(p.store); dist[k].categories[p.category] = (dist[k].categories[p.category] || 0) + 1;
}
const distributors = Object.values(dist).map((d) => ({ ...d, stores: [...d.stores] })).sort((a, b) => b.products - a.products);

// ---------------- competitor trend signals ----------------
const signals = [];
// Flatiron: which categories are actually selling (last_sold within 3 days) vs their share of the shelf
const fl = flatiron.filter((p) => p.last_sold);
const flRecent = fl.filter((p) => p.last_sold >= addDays(today, -3));
if (flRecent.length >= 10) {
  for (const c of cats) {
    const shelf = fl.filter((p) => p.category === c).length / fl.length;
    const sold = flRecent.filter((p) => p.category === c).length / flRecent.length;
    if (shelf < 0.02 && sold < 0.02) continue;
    const ratio = (sold + 0.01) / (shelf + 0.01);
    const score = Math.max(-0.9, Math.min(0.9, Math.round((Math.log2(ratio) / 2) * 100) / 100));
    if (Math.abs(score) < 0.1) continue;
    signals.push({ category: c, score, reason: `Flatiron Wines sold ${flRecent.filter((p) => p.category === c).length} different ${c.replace("_", " ")} bottles in the last 3 days: ${Math.round(sold * 100)}% of what sold vs ${Math.round(shelf * 100)}% of their shelf`, source_url: `${STORES.flatiron.base}/collections/all-wines?sort_by=best-selling`, source: "competitor" });
  }
}
// Chambers: of what arrived in the last 14 days, which categories already sold out (allocations that flew)
const chNew = chambers.filter((p) => p.created_at && p.created_at.slice(0, 10) >= addDays(today, -14));
if (chNew.length >= 20) {
  const base = chNew.filter((p) => !p.available).length / chNew.length;
  for (const c of cats) {
    const r = chNew.filter((p) => p.category === c);
    if (r.length < 8) continue;
    const rate = r.filter((p) => !p.available).length / r.length;
    const score = Math.max(-0.9, Math.min(0.9, Math.round((Math.log2((rate + 0.05) / (base + 0.05)) / 1.5) * 100) / 100));
    if (Math.abs(score) < 0.1) continue;
    signals.push({ category: c, score, reason: `Chambers Street Wines: ${Math.round(rate * 100)}% of the ${r.length} ${c.replace("_", " ")} bottles they received in the last 2 weeks are already sold out (vs ${Math.round(base * 100)}% across all new arrivals)`, source_url: STORES.chambers.base, source: "competitor" });
  }
}
// our SKUs selling out next door
for (const m of price_matches.filter((m) => !m.available || (m.last_sold && m.last_sold >= addDays(today, -2)))) {
  if (signals.some((s) => s.sku === m.sku)) continue;
  const p = products.find((x) => x.sku === m.sku);
  signals.push({ category: p.category, sku: m.sku, score: !m.available ? 0.5 : 0.3, reason: !m.available ? `${m.store} is sold out of ${p.name}: walk-ins may come to you` : `${m.store} sold ${p.name} on ${m.last_sold}`, source_url: m.url, source: "competitor" });
}
for (const s of signals) s.scraped_at = now;
const errs = validateAll("TrendSignal", signals);
if (errs.length) throw new Error("TrendSignal validation failed:\n" + errs.slice(0, 5).join("\n"));

// headline sentences for agent cards
const cheaper = price_matches.filter((m) => m.diff > 2).sort((a, b) => b.diff - a.diff);
const headlines = [
  ...cheaper.slice(0, 3).map((m) => `${m.store} sells ${m.name} for $${m.their_price}${m.on_sale ? " (on sale)" : ""}, $${m.diff} under your $${m.our_price}`),
  ...price_matches.filter((m) => m.diff < -2).slice(0, 2).map((m) => `You're $${-m.diff} cheaper than ${m.store} on ${m.name}`),
  ...signals.filter((s) => !s.sku).sort((a, b) => b.score - a.score).slice(0, 2).map((s) => s.reason),
  ...price_positioning.filter((r) => r.ours && r.flatiron && r.chambers).map((r) => ({ r, gap: r.ours / ((r.flatiron + r.chambers) / 2) })).filter((x) => x.gap < 0.75 || x.gap > 1.25).slice(0, 2)
    .map(({ r, gap }) => `Your typical ${r.category.replace("_", " ")} is $${Math.round(r.ours)} vs $${Math.round(r.flatiron)} at Flatiron and $${Math.round(r.chambers)} at Chambers St (${gap < 1 ? "you're the value option" : "you're priced above them"})`),
];

const insights = { sample: false, scraped_at: now, stores: byStore, price_positioning, price_matches, distributors: distributors.slice(0, 40), chambers_collections: extras.chambers_collections, flatiron_best_sellers: extras.flatiron_best.slice(0, 24), signals, headlines };
await writeFile(new URL("competitor_products.json", DATA), JSON.stringify({ sample: false, scraped_at: now, products: all }) + "\n");
await writeFile(new URL("competitor_insights.json", DATA), JSON.stringify(insights, null, 1) + "\n");
// merge into trend_signals.json: replace previous competitor signals, keep web-trend ones
let trends = [];
try { trends = await load("trend_signals.json"); } catch {}
await writeFile(new URL("trend_signals.json", DATA), JSON.stringify([...trends.filter((t) => t.source !== "competitor"), ...signals], null, 2) + "\n");
await progress.done(`${all.length} competitor products from 3 stores, ${price_matches.length} price matches, ${signals.length} signals`);
for (const h of headlines) console.log("•", h);
