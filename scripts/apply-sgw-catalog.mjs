// Put Some Good Wine's real bottles on the sample shelf. Each sample SKU keeps its id, category, case size,
// stock and sales pattern, and takes the name, shelf price and photo of a real somegoodwine.com bottle from the
// same category at the nearest price (cost keeps the SKU's margin). Run after scrape-sgw-catalog.mjs:
//   node scripts/apply-sgw-catalog.mjs   -> data/sgw_catalog_map.json, data/products.json (30 best sellers),
//                                           data/bottle-images.json, public/images/bottles/<sku>.webp
// then regenerate the sample:  npm run data:sample && node scripts/make-examples.mjs
// (gen-sales.mjs reads sgw_catalog_map.json, so a re-run keeps the real names.)
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const DATA = new URL("data/", ROOT);
const IMG = new URL("public/images/bottles/", ROOT);
const load = async (f) => JSON.parse(await readFile(new URL(f, DATA), "utf8"));
const r2 = (n) => Math.round(n * 100) / 100;
const WINE = new Set(["wine_red", "wine_white", "rose", "sparkling"]);
const ORANGE_SLOTS = 20;

/** "2024 Chateau Pradeaux Bandol Rose" -> "Chateau Pradeaux Bandol Rose 2024"; "(375ml ) X" -> "X 375ml". */
export function shelfName(raw) {
  let n = raw.replace(/\s+/g, " ").trim();
  let size = "";
  n = n.replace(/^\(?\s*(\d{2,4})\s?ml\s*\)?\s*/i, (_, ml) => { size = ml === "750" ? "" : `${ml}ml`; return ""; });
  let vintage = "";
  n = n.replace(/^((?:19|20)\d{2}|NV)\s+/i, (_, v) => { vintage = v.toUpperCase() === "NV" ? "NV" : v; return ""; });
  if (vintage && new RegExp(`\\b${vintage}\\b`).test(n)) vintage = "";
  return [n, vintage, size].filter(Boolean).join(" ");
}

/** Nearest-price assignment within a category; each real bottle is used once. */
export function assign(slots, candidates) {
  const free = [...candidates];
  const out = new Map();
  for (const s of [...slots].sort((a, b) => b.price - a.price)) { // priciest first: the long tail is thinnest
    let best = -1, gap = Infinity;
    free.forEach((c, i) => { const g = Math.abs(Math.log(c.price / s.price)); if (g < gap) { gap = g; best = i; } });
    if (best < 0) break;
    out.set(s.sku, free.splice(best, 1)[0]);
  }
  return out;
}

async function main() {
  const catalog = await load("catalog.json");
  const products = await load("products.json");
  const { products: pool, source } = await load("sgw_products.json");
  const previous = await load("sgw_catalog_map.json").catch(() => ({ map: {} }));
  // the catalog as gen-sales first made it (names/prices before any earlier mapping), so re-runs are stable
  const orig = (p) => previous.map[p.sku]?.orig || { name: p.name, price: p.price, cost: p.cost };

  const map = {};
  for (const cat of new Set(catalog.map((p) => p.category))) {
    const slots = catalog.filter((p) => p.category === cat).map((p) => ({ sku: p.sku, ...orig(p) }));
    let cands = pool.filter((r) => r.category === cat);
    if (WINE.has(cat)) { const std = cands.filter((r) => /^750/.test(r.size)); if (std.length >= slots.length) cands = std; }
    // whites: 20 slots (spread across prices) go to orange / skin-contact wines, the rest to classic whites
    let pairs;
    if (cat === "wine_white") {
      const byPrice = [...slots].sort((a, b) => a.price - b.price);
      const orangeSlots = byPrice.filter((_, i) => i % 4 === 1).slice(0, ORANGE_SLOTS);
      const rest = slots.filter((x) => !orangeSlots.includes(x));
      pairs = [...assign(orangeSlots, cands.filter((r) => r.style === "orange")), ...assign(rest, cands.filter((r) => r.style !== "orange"))];
    } else pairs = [...assign(slots, cands)];
    for (const [sku, r] of pairs) {
      const o = slots.find((s) => s.sku === sku);
      map[sku] = {
        name: shelfName(r.name), price: r.price, cost: r2(r.price * (o.cost / o.price)),
        size: r.size, style: r.style || null, url: r.url, image_src: r.image, image: `/images/bottles/${sku.toLowerCase()}.webp`, orig: { name: o.name, price: o.price, cost: o.cost },
      };
    }
  }

  // photos: the shop's own product shots (small transparent webp), saved next to the app
  await mkdir(IMG, { recursive: true });
  const want = new Set(Object.keys(map).map((s) => `${s.toLowerCase()}.webp`));
  for (const f of await readdir(IMG)) if (!want.has(f)) await unlink(new URL(f, IMG)); // drop photos of bottles no longer on the shelf
  const skus = Object.keys(map);
  let saved = 0, failed = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (skus.length) {
      const sku = skus.shift(), m = map[sku];
      try {
        const r = await fetch(m.image_src, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(r.status);
        await writeFile(new URL(`${sku.toLowerCase()}.webp`, IMG), Buffer.from(await r.arrayBuffer()));
        saved++;
      } catch (e) {
        failed++;
        console.warn(`  photo ${sku}: ${e.message}`);
        delete m.image;
      }
    }
  }));

  await writeFile(new URL("sgw_catalog_map.json", DATA), JSON.stringify({ source, applied_at: new Date().toISOString(), map }, null, 1) + "\n");
  // the 30 best sellers (products.json) feed gen-sales, the order and the price scrape: the first 30 wines of the
  // shelf (gen-sales gives them the best-seller boost), with real names
  const fix = (p) => (map[p.sku] ? { ...p, name: map[p.sku].name, price: map[p.sku].price, cost: map[p.sku].cost } : p);
  const best = catalog.filter((p) => WINE.has(p.category)).slice(0, 30).map(fix);
  await writeFile(new URL("products.json", DATA), JSON.stringify(best, null, 2) + "\n");
  await tidy(best, map, new Set(catalog.map((p) => p.sku)));
  const photos = Object.entries(map).filter(([, m]) => m.image).map(([sku, m]) => ({ sku, name: m.name, aliases: [], image: m.image, source: m.url }));
  await writeFile(new URL("bottle-images.json", DATA), JSON.stringify(photos, null, 2) + "\n");

  const n = catalog.length, mapped = Object.keys(map).length;
  console.log(`mapped ${mapped}/${n} SKUs to real Some Good Wine bottles; ${saved} photos saved (${failed} failed) -> ${Math.round((saved / n) * 100)}% with photos`);
  for (const cat of new Set(catalog.map((p) => p.category))) {
    const all = catalog.filter((p) => p.category === cat);
    console.log(`  ${cat}: ${all.filter((p) => map[p.sku]).length}/${all.length}`);
  }
}

/** Reference data keyed by SKU that described the old sample bottles: distributor prices for the 30 best sellers
 *  (sample: 2-3 NY distributors each, around cost), and no claims left about bottles that aren't on the shelf. */
async function tidy(best, map, onShelf) {
  const suppliers = await load("suppliers.json");
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const slug = (x) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const now = new Date().toISOString();
  const prices = [];
  for (const p of best) {
    const picks = new Set();
    const n = 2 + Math.floor(rnd() * 2);
    while (picks.size < n) picks.add(suppliers[Math.floor(rnd() * suppliers.length)]);
    for (const s of picks) prices.push({ sku: p.sku, supplier: s.supplier, price_per_btl: r2(p.cost * (0.92 + rnd() * 0.16)), case_size: p.case_size, min_order_usd: s.min_order_usd, cutoff_time: s.cutoff_time, delivery_days: s.delivery_days, source_url: `${s.url}/catalog/${slug(p.name)}`, scraped_at: now, price_basis: "sample" });
  }
  await writeFile(new URL("supplier_prices.json", DATA), JSON.stringify(prices, null, 2) + "\n");
  const renamed = new Set(Object.keys(map));
  const stale = (sku) => sku && (!onShelf.has(sku) || renamed.has(sku)); // gone from the shelf, or now a different bottle
  const signals = (await load("trend_signals.json")).filter((t) => !stale(t.sku));
  await writeFile(new URL("trend_signals.json", DATA), JSON.stringify(signals, null, 2) + "\n");
  const ci = await load("competitor_insights.json");
  const old = Object.values(map).map((m) => m.orig.name);
  ci.price_matches = (ci.price_matches || []).filter((m) => !stale(m.sku));
  ci.headlines = (ci.headlines || []).filter((h) => !old.some((n) => h.includes(n)));
  ci.signals = (ci.signals || []).filter((t) => !stale(t.sku));
  await writeFile(new URL("competitor_insights.json", DATA), JSON.stringify(ci, null, 1) + "\n");
  const mp = await load("market_prices.json");
  mp.skus = (mp.skus || []).filter((x) => !stale(x.sku));
  await writeFile(new URL("market_prices.json", DATA), JSON.stringify(mp, null, 1) + "\n");
  const ss = (await load("sales_sample.json")).filter((r) => map[r.sku]).map((r) => ({ ...r, name: map[r.sku].name, unit_price: map[r.sku].price }));
  await writeFile(new URL("sales_sample.json", DATA), JSON.stringify(ss, null, 2) + "\n");
  console.log(`supplier_prices: ${prices.length} rows for ${best.length} best sellers; trend signals ${signals.length}; competitor matches ${ci.price_matches.length}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
