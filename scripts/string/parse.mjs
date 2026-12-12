// Pure parsers for scraped text (unit-tested in scripts/tests/string-parse.test.mjs).
import { pricesIn } from "../../shared/string-client.js";

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export { median };

const STOP = new Set(["the", "de", "du", "la", "le", "di", "and", "&", "ml", "750ml", "nv", "brut", "wine", "wines"]);
export const tokens = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t) && !/^\d{4}$/.test(t));

/** Does a search-result title look like the same product (and a 750ml bottle)? */
export function sameProduct(productName, title) {
  if (/\b(375|187|200|500)\s?ml\b|\b1\.5\s?l\b|\b1\s?l(iter)?\b|\b1\.75\b|magnum|half bottle|gift set/i.test(title)) return false;
  const want = tokens(productName).filter((t) => t !== "750ml");
  const have = new Set(tokens(title));
  const hit = want.filter((t) => have.has(t)).length;
  return hit >= Math.min(2, want.length) && hit / want.length >= 0.4;
}

const NY = /\b(NY|New York|NYC|Brooklyn|Queens|Manhattan|Bronx|Staten Island|Long Island)\b/;
/**
 * Search results -> retail offers parsed from snippets.
 * @returns {Array<{seller, price_per_btl, location, source_url, via}>}
 */
export function offersFromSearch(productName, results) {
  const out = [];
  for (const r of results) {
    if (!sameProduct(productName, r.title || "")) continue;
    const prices = pricesIn(`${r.snippet || ""}`).filter((p) => p >= 5 && p < 2000);
    if (!prices.length) continue;
    const host = (r.displayUrl || "").split(" ")[0].replace(/^https?:\/\//, "").replace(/^www\./, "");
    out.push({
      seller: (r.source || host || "unknown").split(",")[0].trim(),
      price_per_btl: prices[0],
      location: NY.test(`${r.title} ${r.snippet} ${r.source || ""}`) ? "NY" : "US",
      source_url: host ? `https://${host}` : r.url,
      via: "string_search",
    });
  }
  return out;
}

/**
 * wine-searcher "find" page innerText -> {avg_price, offers[]}. Skips auctions; normalizes to $/750ml.
 */
export function parseWineSearcher(text) {
  const avg = text.match(/Avg Price \(ex-tax\)\s*\$\s?([\d,]+(?:\.\d+)?)\s*\/\s*750ml/i);
  const blocks = text.split(/\n\s*Go to shop\s*\n/);
  const offers = [];
  for (const b of blocks.slice(0, -1)) {
    const all = b.split("\n").map((l) => l.trim()).filter(Boolean);
    // scope to this offer: from its price line (the last bare "$x" before the last size line) to the end
    let sizeIdx = -1;
    all.forEach((l, i) => { if (/^(Bottle|Case of|Half Bottle|Magnum)\b/i.test(l)) sizeIdx = i; });
    if (sizeIdx < 0) continue;
    let priceIdx = -1;
    for (let i = sizeIdx - 1; i >= 0; i--) if (/^\$\s?[\d,]+(\.\d{2})?$/.test(all[i])) { priceIdx = i; break; }
    if (priceIdx < 0) continue;
    const lines = all.slice(priceIdx);
    const block = lines.join("\n");
    if (/\bAuction\b|Buyer's premium/i.test(block)) continue;
    const per750 = block.match(/\$\s?([\d,]+(?:\.\d{2})?)\s*\/\s*750ml/);
    const isBottle = /^Bottle \(750ml\)/im.test(block);
    const price = per750 ? parseFloat(per750[1].replace(/,/g, "")) : isBottle ? parseFloat(lines[0].replace(/[$,\s]/g, "")) : null;
    if (!price) continue;
    const vIdx = lines.findIndex((l) => /^(Verified|Unverified)$/i.test(l));
    const seller = vIdx > 0 ? lines[vIdx - 1] : null;
    const loc = lines.find((l) => /^[A-Z]{2}: /.test(l));
    if (!seller) continue;
    offers.push({ seller, price_per_btl: price, location: loc ? loc.slice(0, 2) : "US", detail: loc || "", via: "string_browser" });
  }
  return { avg_price: avg ? parseFloat(avg[1].replace(/,/g, "")) : null, offers };
}

/** wine-searcher find URL for a product name ("Barolo 2019" -> /find/barolo/2019/usa-ny). */
export function wineSearcherUrl(name) {
  const vintage = (String(name).match(/\b(19|20)\d{2}\b/) || [])[0];
  const q = String(name).replace(/\b(19|20)\d{2}\b/, "").replace(/\b750\s?ml\b|\bNV\b/gi, "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim().split(/\s+/).join("+");
  return `https://www.wine-searcher.com/find/${q}/${vintage || 1}/usa-ny`;
}

/** Retail -> estimated NY wholesale (cost to the store). NY retail margins run ~30-35% of shelf price. */
export const WHOLESALE_RATIO = 0.67;

// ---------- trends ----------
// keywords counted per category (occurrences, accent-folded, case-insensitive)
export const CAT_KEYWORDS = {
  sparkling: ["champagne", "sparkling", "prosecco", "cava", "cremant", "pet nat", "petnat", "pet-nat", "franciacorta", "lambrusco", "bubbles", "blanc de blancs", "grower"],
  rose: ["rose", "rosado", "rosato", "provence"],
  wine_red: ["red wine", "pinot noir", "cabernet", "syrah", "nebbiolo", "barolo", "burgundy", "bourgogne", "beaujolais", "gamay", "rioja", "chianti", "sangiovese", "malbec", "grenache", "zinfandel", "bordeaux", "etna rosso", "chilled red"],
  wine_white: ["white wine", "chardonnay", "riesling", "chablis", "sancerre", "sauvignon blanc", "chenin", "albarino", "gruner", "muscadet", "orange wine", "skin contact", "skin-contact", "txakoli", "assyrtiko"],
  spirits: ["whiskey", "whisky", "bourbon", "rye", "scotch", "mezcal", "tequila", "gin", "vodka", "rum", "cognac", "armagnac", "agave", "martini", "negroni", "old fashioned", "margarita"],
  aperitif: ["aperol", "campari", "spritz", "vermouth", "amaro", "aperitivo", "lillet", "fernet", "suze"],
  beer: ["beer", "ipa", "lager", "pilsner", "cider", "stout"],
};
const fold = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const KW_RE = Object.fromEntries(Object.entries(CAT_KEYWORDS).map(([c, ws]) => [c, new RegExp(`\\b(${ws.map(esc).join("|")})\\b`, "g")]));

/** text -> {category: mentions} */
export function countCategories(text) {
  const t = fold(text);
  return Object.fromEntries(Object.entries(KW_RE).map(([c, re]) => [c, (t.match(re) || []).length]));
}

// typical share of drink mentions on NYC bar/retailer/forum pages (calibrated on Dec 2026 scrapes; bars talk cocktails and beer)
export const NORMAL_TALK = { wine_red: 0.17, wine_white: 0.13, sparkling: 0.1, rose: 0.04, spirits: 0.3, aperitif: 0.06, beer: 0.2 };
const LABEL = { sparkling: "Sparkling", rose: "Rosé", wine_red: "Red wine", wine_white: "White wine", spirits: "Spirits", aperitif: "Aperitifs / spritz", beer: "Beer" };
/**
 * docs [{url, kind, counts}] + baseline {category: sales $} -> category TrendSignals.
 * score = log2(share of mentions / share of sales) / 2, clamped to -1..1.
 */
export function scoreCategories(docs, baseline) {
  const cats = Object.keys(CAT_KEYWORDS);
  const mentions = Object.fromEntries(cats.map((c) => [c, docs.reduce((s, d) => s + (d.counts[c] || 0), 0)]));
  // each page votes equally (one cocktail-bar page with 300 mentions must not drown out the rest)
  const used = docs.filter((d) => cats.reduce((s, c) => s + (d.counts[c] || 0), 0) >= 5);
  const share = Object.fromEntries(cats.map((c) => [c, 0]));
  for (const d of used) {
    const t = cats.reduce((s, c) => s + (d.counts[c] || 0), 0);
    for (const c of cats) share[c] += (d.counts[c] || 0) / t / used.length;
  }
  const bTotal = cats.reduce((s, c) => s + (baseline[c] || 0), 0);
  if (!used.length || !bTotal) return [];
  const out = [];
  for (const c of cats) {
    const sales = (baseline[c] || 0) / bTotal;
    // expected share of drink talk = half "normal NYC drink talk", half this store's sales mix
    const bs = 0.5 * NORMAL_TALK[c] + 0.5 * sales;
    const ms = share[c];
    const ratio = (ms + 0.01) / (bs + 0.01);
    // damped: press/menus over-index on cocktails and under-index on "a nice red", so 4x ~ +0.67
    const score = Math.max(-0.9, Math.min(0.9, Math.round((Math.log2(ratio) / 3) * 100) / 100));
    if (Math.abs(score) < 0.1) continue;
    const top = [...docs].sort((a, b) => (b.counts[c] || 0) - (a.counts[c] || 0))[0];
    const pages = docs.filter((d) => d.counts[c] > 0).length;
    out.push({
      category: c, score,
      reason: `${LABEL[c]}: ${mentions[c]} mentions across ${pages} of ${docs.length} NYC bar/retailer/forum pages (${Math.round(ms * 100)}% of drink talk vs ${Math.round(bs * 100)}% expected from normal chatter + your sales mix)`,
      source_url: top.url,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Catalog products whose brand shows up in scraped pages -> SKU-level TrendSignals. */
export function brandMentions(docs, products) {
  const out = [];
  for (const p of products) {
    if (p.category === "other") continue;
    // brand = first two meaningful words, e.g. "Pierre Peters", "Whispering Angel", "Aperol"
    const words = tokens(p.name.replace(/^(Domaine|Chateau|Château|Maison)\s+/i, ""));
    const brand = words.slice(0, words[0]?.length > 6 ? 1 : 2).join(" ");
    if (brand.length < 5) continue;
    const re = new RegExp(`\\b${esc(brand)}\\b`, "g");
    let n = 0, best = null, bestN = 0;
    for (const d of docs) { const k = (fold(d.text).replace(/[^a-z0-9 ]+/g, " ").match(re) || []).length; n += k; if (k > bestN) { bestN = k; best = d; } }
    if (n >= 2) out.push({ category: p.category, sku: p.sku, score: Math.min(0.9, Math.round((0.2 + 0.1 * n) * 100) / 100), reason: `${p.name.split(" ").slice(0, 4).join(" ")} mentioned ${n}x on NYC pages this week`, source_url: best.url, n });
  }
  return out.sort((a, b) => b.n - a.n).map(({ n, ...s }) => s);
}
