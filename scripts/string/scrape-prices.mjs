// Supplier price scraper (String). For each SKU:
//   1. String search: NYC retail prices from result snippets
//   2. String stealth browser: wine-searcher New York offers + average (bot-protected; needs STRING_API_KEY)
//   3. (--verify) String fetch + JSON Schema: confirm the price on the cheapest NY seller's own page
// Writes data/market_prices.json (raw market data) and data/supplier_prices.json (SupplierPrice[] per distributor,
// estimated from the NYC market where scraped, else kept as sample). Progress -> data/string_progress.json.
//   node --env-file-if-exists=.env scripts/string/scrape-prices.mjs [--limit 30] [--skus SPK-001,APR-001] [--no-browser] [--verify]
import { readFile, writeFile } from "node:fs/promises";
import { search, withBrowser, gotoPastChallenge, fetchExtract, hasKey, hostOf } from "../../shared/string-client.js";
import { validateAll } from "../../shared/schema.js";
import { offersFromSearch, parseWineSearcher, wineSearcherUrl, median, WHOLESALE_RATIO } from "./parse.mjs";
import { createProgress } from "./progress.mjs";

const DATA = new URL("../../data/", import.meta.url);
const load = async (f) => JSON.parse(await readFile(new URL(f, DATA), "utf8"));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes(k);
const r2 = (n) => Math.round(n * 100) / 100;

const products = await load("products.json");
const only = arg("--skus") ? new Set(arg("--skus").split(",")) : null;
const targets = products.filter((p) => p.category !== "other" && (!only || only.has(p.sku))).slice(0, Number(arg("--limit", 30)));
const useBrowser = hasKey() && !flag("--no-browser");
const progress = createProgress({ run: "supplier_prices" });
progress.emit({ status: "start", site: "string", item: `${targets.length} SKUs`, note: hasKey() ? (useBrowser ? "search + stealth browser" : "search only") : "keyless search" });

const market = new Map(targets.map((p) => [p.sku, { sku: p.sku, name: p.name, our_price: p.price, offers: [], wine_searcher_avg: null, wine_searcher_url: null }]));

// 1. search snippets
for (const p of targets) {
  const m = market.get(p.sku);
  progress.emit({ status: "visiting", site: "google (via String search)", item: p.name, via: "string_search" });
  try {
    const results = await search(`${p.name} price New York`);
    const offers = offersFromSearch(p.name, results);
    m.offers.push(...offers);
    for (const o of offers.slice(0, 3)) progress.emit({ status: "found", site: hostOf(o.source_url) || o.seller, item: p.name, price: o.price_per_btl, via: o.via, note: o.location });
  } catch (e) {
    progress.emit({ status: "error", site: "string search", item: p.name, note: e.message.slice(0, 120) });
    if (e.code === "keyless_quota_exhausted") break;
  }
}

// 2. stealth browser on wine-searcher (one session, reused so the anti-bot cookie carries over)
if (useBrowser) {
  try {
    await withBrowser(async (page) => {
      for (const p of targets) {
        const m = market.get(p.sku);
        const url = wineSearcherUrl(p.name);
        progress.emit({ status: "visiting", site: "wine-searcher.com", item: p.name, via: "string_browser" });
        try {
          const text = await gotoPastChallenge(page, url);
          const ws = parseWineSearcher(text);
          if (!ws.avg_price && !ws.offers.length) { progress.emit({ status: "blocked", site: "wine-searcher.com", item: p.name, note: "no prices on page" }); continue; }
          m.wine_searcher_avg = ws.avg_price;
          m.wine_searcher_url = page.url();
          const ny = ws.offers.filter((o) => o.location === "NY");
          m.offers.push(...ny.map((o) => ({ ...o, source_url: page.url() })));
          progress.emit({ status: "found", site: "wine-searcher.com", item: p.name, price: ws.avg_price, via: "string_browser", note: `avg ex-tax; ${ny.length} NY offers` });
        } catch (e) {
          progress.emit({ status: "error", site: "wine-searcher.com", item: p.name, note: e.message.slice(0, 120) });
        }
      }
    }, { timeout: "30m" });
  } catch (e) {
    progress.emit({ status: "error", site: "String browser", item: "session", note: e.message.slice(0, 160) });
  }
}

// 3. optional: verify the cheapest NY seller's own page with structured extraction
if (flag("--verify") && hasKey()) {
  const schema = { type: "object", properties: { product_name: { type: "string" }, price: { type: ["number", "null"] }, size: { type: ["string", "null"] }, in_stock: { type: ["boolean", "null"] } }, required: ["product_name", "price"] };
  for (const m of market.values()) {
    const best = m.offers.filter((o) => o.via === "string_search" && o.location === "NY").sort((a, b) => a.price_per_btl - b.price_per_btl)[0];
    if (!best) continue;
    progress.emit({ status: "visiting", site: hostOf(best.source_url), item: m.name, via: "string_fetch_schema" });
    try {
      const r = await fetchExtract(best.source_url, schema);
      if (r?.data?.price) { best.verified_price = r.data.price; progress.emit({ status: "found", site: hostOf(best.source_url), item: m.name, price: r.data.price, via: "string_fetch_schema", note: "verified on seller page" }); }
    } catch (e) { progress.emit({ status: "error", site: hostOf(best.source_url), item: m.name, note: e.message.slice(0, 120) }); }
  }
}

// summarize market + derive distributor prices
const now = new Date().toISOString();
const marketOut = [...market.values()].map((m) => {
  // drop auctions and outliers (large formats, cases, typos): keep 0.5x-2x of a reference price
  const ref = m.wine_searcher_avg ?? m.our_price;
  m.offers = m.offers.filter((o) => !/auction/i.test(o.seller) && o.price_per_btl >= ref * 0.5 && o.price_per_btl <= ref * 2);
  const ny = m.offers.filter((o) => o.location === "NY").map((o) => o.price_per_btl);
  const all = ny.length ? ny : m.offers.map((o) => o.price_per_btl);
  if (m.wine_searcher_avg) all.push(m.wine_searcher_avg);
  const med = median(all);
  return { ...m, nyc_low: all.length ? Math.min(...all) : null, nyc_median: med != null ? r2(med) : null, n_offers: m.offers.length, scraped_at: now };
});
const prev = await load("supplier_prices.json");
const bySku = new Map(marketOut.map((m) => [m.sku, m]));
const supplier_prices = [];
for (const sku of new Set(prev.map((x) => x.sku))) {
  const rows = prev.filter((x) => x.sku === sku);
  const m = bySku.get(sku);
  if (!m?.nyc_median) { supplier_prices.push(...rows); continue; } // not scraped this run: keep what we had
  // keep each distributor's relative position, re-centred on the scraped NYC market
  const prevMean = rows.reduce((s, x) => s + x.price_per_btl, 0) / rows.length;
  const est = m.nyc_median * WHOLESALE_RATIO;
  for (const x of rows) {
    supplier_prices.push({
      ...x,
      price_per_btl: r2(est * (x.price_per_btl / prevMean)),
      source_url: m.wine_searcher_url || m.offers[0]?.source_url || x.source_url,
      scraped_at: now,
      price_basis: "est_from_nyc_retail",
      market_median_retail: m.nyc_median,
      market_low_retail: m.nyc_low,
    });
  }
}
const errs = validateAll("SupplierPrice", supplier_prices);
if (errs.length) throw new Error("SupplierPrice validation failed:\n" + errs.slice(0, 5).join("\n"));
await writeFile(new URL("market_prices.json", DATA), JSON.stringify({ sample: false, scraped_at: now, wholesale_ratio: WHOLESALE_RATIO, skus: marketOut }, null, 1) + "\n");
await writeFile(new URL("supplier_prices.json", DATA), JSON.stringify(supplier_prices, null, 2) + "\n");
const got = marketOut.filter((m) => m.nyc_median).length;
await progress.done(`${got}/${targets.length} SKUs priced from the NYC market`);
