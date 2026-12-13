// Price checks for the store's OWN bottles: every wine read off its website is matched against what the
// nearby shops list (String scrape), using the strict matcher (same wine, same vintage, 750ml). A check is
// raised only when a nearby shop sells the same bottle for less.
import competitorFile from "../../data/competitor_products.json" with { type: "json" };
import { matchCompetitor } from "../../scripts/string/parse.mjs";

const competitorProducts = Array.isArray(competitorFile) ? competitorFile : competitorFile.products || [];
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(19|20)\d{2}$/.test(w));
const MIN_DIFF = 1.5; // dollars
// Words that don't identify a wine (producer prefixes, colors, styles)
const GENERIC = new Set(["domaine", "domaines", "chateau", "bodega", "bodegas", "maison", "weingut", "tenuta", "azienda", "agricola", "cantina",
  "cantine", "vineyards", "vineyard", "winery", "estate", "cellars", "rouge", "blanc", "rosso", "bianco", "tinto", "blanco", "wine", "wines", "brut", "with"]);
const distinct = (s) => [...new Set(words(s).filter((w) => !GENERIC.has(w)))];
const vintage = (s) => (String(s).match(/\b(19|20)\d{2}\b/) || [])[0];

/** Stricter than matchCompetitor: every distinctive word of OUR name must be in theirs (one miss on 6+ words). */
function sameWine(ours, theirs) {
  if (!matchCompetitor({ name: ours.name }, { name: theirs.name, size: theirs.size })) return false;
  const a = distinct(ours.name), b = new Set(words(theirs.name));
  if (a.length < 2) return false;
  const miss = a.filter((w) => !b.has(w)).length;
  if (miss > (a.length >= 6 ? 1 : 0)) return false;
  const v1 = vintage(ours.name), v2 = vintage(theirs.name);
  return !(v1 && v2 && v1 !== v2);
}

let index = null;
function byWord() {
  if (index) return index;
  index = new Map();
  for (const p of competitorProducts) {
    if (!(p.price > 0) || p.available === false) continue;
    for (const w of new Set(words(p.name))) index.set(w, [...(index.get(w) || []), p]);
  }
  return index;
}

let cache = { key: null, v: null };
/** @returns {{checked:number, matched:number, cheaper_elsewhere:Array, cheaper_here:number}} */
export function storePriceChecks(profile) {
  const products = profile?.products || [];
  const key = `${profile?.scraped_at}|${products.length}`;
  if (cache.key === key) return cache.v;
  const idx = byWord();
  const found = [];
  for (const ours of products) {
    if (!(ours.price > 0)) continue;
    // candidates share the rarest of our distinguishing words, then must pass the strict matcher
    const ws = words(ours.name).sort((a, b) => (idx.get(a)?.length || 1e9) - (idx.get(b)?.length || 1e9));
    const pool = ws.length ? idx.get(ws[0]) || [] : [];
    const hits = pool.filter((t) => sameWine(ours, t));
    if (!hits.length) continue;
    const best = hits.reduce((a, b) => (b.price < a.price ? b : a));
    found.push({
      sku: `STORE-${fold(ours.name).replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`,
      name: ours.name, our_price: ours.price, our_url: ours.url,
      store: best.store, their_name: best.name, their_price: best.price, url: best.url,
      diff: Math.round((ours.price - best.price) * 100) / 100, available: best.available !== false, on_sale: !!best.on_sale,
    });
  }
  const cheaper = found.filter((m) => m.diff >= MIN_DIFF).sort((a, b) => b.diff / b.our_price - a.diff / a.our_price);
  const v = { checked: products.length, matched: found.length, cheaper_elsewhere: cheaper, cheaper_here: found.filter((m) => m.diff <= -MIN_DIFF).length };
  cache = { key, v };
  return v;
}

/** Feed cards for the top undercuts (same shape as the brain's competitor price card). */
export function priceCheckCards(profile, { now, max = 3 }) {
  return storePriceChecks(profile).cheaper_elsewhere.slice(0, max).map((m) => ({
    id: `comp-store-${m.sku}-${m.their_price}`,
    type: "trend",
    title: `${m.name}: $${m.diff.toFixed(2)} cheaper at ${m.store.split(" ")[0]}`,
    body: `$${m.their_price.toFixed(2)} there vs $${m.our_price.toFixed(2)} on your shelf.`,
    actions: ["approve", "skip"],
    payload: { match: m, signal: { category: "other", score: 0, reason: "competitor price for your bottle", source_url: m.url } },
    created_at: now,
    status: "pending",
  }));
}
