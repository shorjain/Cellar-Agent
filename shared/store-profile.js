// Onboarding: read a store's website with String and work out what it carries (its "profile").
// 1. Homepage: name, tagline, specialty sections (e.g. "Orange Wines", "Natural Wines").
// 2. Shop listing: filter counts by country / region / grape / style (City Hive, and any site that renders
//    facets as "[Label  123](...?country=France)"), plus a sample of products with prices.
// 3. Sites without facets: String's JSON-Schema extraction on the shop page.
// The profile is mapped onto the app's region names (shared/regions.js) so trends and picks can be scored by fit.
import { fetchMarkdown, fetchExtract, hostOf } from "./string-client.js";
import { regionOf } from "./regions.js";
import { imageFromMarkdown } from "./shop-identity.js";

const FACET_RE = /\[\s*\n?\s*([^\]\n]+?)\s*\n\s*(\d[\d,]*)\s*\n\s*\]\((https?:\/\/[^)\s]+)\)/g;
const PRODUCT_RE = /#{2,4}\s*\[([^\]]+)\]\(([^)\s]*)\)[\s\S]{0,160}?\$(\d+(?:\.\d{2})?)/g;
const MAX_PAGES = 10;
const MAX_PRODUCTS = 400;

// Site labels the region patterns don't catch by name
const ALIAS = {
  piedmont: ["Barolo & Barbaresco"], sicily: ["Etna & Sicily"], rhone: ["Northern Rhône", "Southern Rhône"],
  "rhône": ["Northern Rhône", "Southern Rhône"], galicia: ["Galicia"], rioja: ["Rioja & Ribera"], germany: ["German Riesling"],
  austria: ["Austria"], "napa valley": ["Napa & Sonoma"], sonoma: ["Napa & Sonoma"], oregon: ["Oregon"], orange: ["Orange & skin-contact"],
  natural: ["Pét-nat & natural"], champagne: ["Champagne"], port: ["Port & Madeira"], madeira: ["Port & Madeira"], sake: ["Japanese whisky & sake"],
  "white burgundy": ["Burgundy"], "red burgundy": ["Burgundy"], loire: ["Loire"], jura: ["Jura"], beaujolais: ["Beaujolais"],
};
// Specialty words in a tagline or section name -> app regions (island wine has no single region, so it's a flag)
const SPECIALTY = [
  [/orange|skin[- ]contact|amber/i, "Orange & skin-contact"],
  [/natural|low[- ]intervention|p[ée]t[- ]?nat/i, "Pét-nat & natural"],
  [/sicil|etna/i, "Etna & Sicily"],
  [/champagne|grower/i, "Champagne"],
  [/burgund/i, "Burgundy"],
  [/jura/i, "Jura"],
  [/sake/i, "Japanese whisky & sake"],
];
export const ISLAND_RE = /\b(island|etna|sicil|sardini|corsic|canary|canarias|tenerife|lanzarote|santorini|crete|madeira|mallorca|majorca|pantelleria|aeolian|lipari)/i;

export const toAppRegions = (label) => {
  const key = label.toLowerCase().trim();
  if (ALIAS[key]) return ALIAS[key];
  const r = regionOf(label);
  return r ? [r] : [];
};
const num = (s) => Number(String(s).replace(/,/g, ""));

export function normalizeUrl(input) {
  let u = String(input || "").trim();
  if (!u) throw new Error("Enter your store's website");
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  const parsed = new URL(u);
  return `${parsed.protocol}//${parsed.host}`;
}

export function parseFacets(md) {
  const groups = {};
  for (const m of md.matchAll(FACET_RE)) {
    const [, label, count, href] = m;
    let key = "other";
    try {
      const params = [...new URL(href).searchParams.keys()].filter((k) => !["type", "page", "order", "sort"].includes(k));
      key = params.at(-1) || (new URL(href).searchParams.has("type") ? "type" : "other");
    } catch { /* keep "other" */ }
    (groups[key] ||= []).push({ name: label.trim(), count: num(count) });
  }
  return groups;
}

export function parseProducts(md) {
  const out = [];
  for (const m of md.matchAll(PRODUCT_RE)) out.push({ name: m[1].trim(), url: m[2], price: Number(m[3]) });
  return out.filter((p) => p.price >= 5 && !/ticket|tasting|pour|gift card/i.test(p.name));
}

/** "Next" page link in a listing (City Hive: ?limit=30&skip=30; most shops render a [Next](...) link). */
const nextLink = (md) => md.match(/\[(?:Next|Next page|›|»)\]\((https?:\/\/[^)\s]+)\)/i)?.[1] || null;

/** Follow the shop's pages to collect real products (name, price, link), deduped, up to MAX_PRODUCTS. */
async function crawlProducts(firstUrl, firstText, step) {
  const seen = new Map();
  const add = (list) => { for (const p of list) if (p.url && !seen.has(p.url)) seen.set(p.url, p); };
  add(parseProducts(firstText));
  let next = nextLink(firstText);
  for (let page = 2; next && page <= MAX_PAGES && seen.size < MAX_PRODUCTS; page++) {
    try {
      const r = await fetchMarkdown(next);
      const before = seen.size;
      add(parseProducts(r.text));
      if (seen.size === before) break; // the site ignored paging
      step(`Reading your shelf: ${seen.size} wines so far`);
      next = nextLink(r.text);
    } catch { break; }
  }
  return [...seen.values()].slice(0, MAX_PRODUCTS);
}

function sectionNames(md) {
  const names = new Set();
  for (const m of md.matchAll(/\[([^\]\n]{3,40})\]\(https?:\/\/[^)]*(product-groups|collections|pages)\/[^)]*\)/g)) names.add(m[1].trim());
  return [...names];
}

/** The store's own one-liner: the top heading that describes it ("Name: what we sell"), else the longest one. */
function taglineOf(md) {
  const heads = [...md.matchAll(/^#\s+(.+)$/gm)].map((m) => m[1].replace(/\s+/g, " ").trim());
  const best = heads.find((h) => h.includes(":")) || heads.sort((a, b) => b.length - a.length)[0] || "";
  return best.slice(0, 200);
}

const EXTRACT_SCHEMA = {
  type: "object",
  properties: {
    store_name: { type: "string" },
    tagline: { type: "string" },
    specialties: { type: "array", items: { type: "string" }, description: "What the shop says it specializes in (styles, regions)." },
    countries: { type: "array", items: { type: "object", properties: { name: { type: "string" }, count: { type: "number" } } } },
    regions: { type: "array", items: { type: "object", properties: { name: { type: "string" }, count: { type: "number" } } } },
    styles: { type: "array", items: { type: "object", properties: { name: { type: "string" }, count: { type: "number" } } } },
    total_wines: { type: "number" },
  },
};

/**
 * Read a store website and build its profile.
 * @param {string} input store URL
 * @param {(text:string)=>void} step progress callback (shown live during onboarding)
 */
export async function readStore(input, step = () => {}) {
  const base = normalizeUrl(input);
  const host = hostOf(base);
  const sources = [];
  step(`Visiting ${host}`);
  const home = await fetchMarkdown(base);
  sources.push(base);
  const tagline = taglineOf(home.text);
  const sections = sectionNames(home.text);
  if (tagline) step(`Found “${tagline}”`);

  let facets = {}, products = [], shopUrl = null, listing = "";
  for (const path of ["/shop?type=wine&limit=30", "/shop", "/collections/all", "/wine", ""]) {
    const url = base + path;
    try {
      step(`Reading the shop: ${url.replace(/^https?:\/\//, "")}`);
      const r = path ? await fetchMarkdown(url) : home;
      const f = parseFacets(r.text);
      const groupsWithData = Object.values(f).filter((g) => g.length >= 2).length;
      if (groupsWithData >= 2 || parseProducts(r.text).length >= 6) { facets = f; products = parseProducts(r.text); shopUrl = url; listing = r.text; break; }
    } catch { /* try the next path */ }
  }
  if (shopUrl) sources.push(shopUrl);
  const shelf = shopUrl ? await crawlProducts(shopUrl, listing, step) : products;

  let extracted = null;
  if (Object.keys(facets).length < 2) {
    step("Asking String to read the catalog");
    try { extracted = (await fetchExtract(shopUrl || base, EXTRACT_SCHEMA))?.data || null; } catch { extracted = null; }
  }

  const countries = facets.country || extracted?.countries || [];
  const regions = facets.region || extracted?.regions || [];
  const styles = facets.subtype || facets.style || extracted?.styles || [];
  const grapes = facets.varietal || facets.grape || [];
  const totalMatch = listing.match(/(\d[\d,]*)\s*\n?\s*results/i)?.[1] || listing.match(/\/\s*(\d[\d,]*)\s*\n?\s*results/i)?.[1];
  const total = num((facets.type || []).find((t) => /wine/i.test(t.name))?.count || totalMatch || extracted?.total_wines || 0) || null;
  // What the store SAYS it specializes in: its tagline (or extracted specialties), not every menu section
  const specialtiesText = [tagline, ...(extracted?.specialties || [])].join(" · ") || sections.slice(0, 4).join(" · ");

  // Map everything onto the app's regions: region facets count fully, grapes half (they overlap regions)
  const counts = {};
  const add = (label, n, w = 1) => { for (const r of toAppRegions(label)) counts[r] = (counts[r] || 0) + n * w; };
  for (const r of regions) add(r.name, r.count);
  for (const g of grapes) add(g.name, g.count, 0.5);
  for (const s of styles) add(s.name, s.count);
  const specialties = [...new Set(SPECIALTY.filter(([re]) => re.test(specialtiesText)).map(([, r]) => r))];
  const island = ISLAND_RE.test(specialtiesText);
  const sum = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  const app_regions = Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round((v / sum) * 1000) / 1000]));
  const app_region_counts = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Math.round(v)]));
  const prices = shelf.map((p) => p.price).sort((a, b) => a - b);

  step(`${total ? `${total.toLocaleString("en-US")} wines` : "Catalog read"}${countries.length ? ` across ${countries.length} countries` : ""}`);
  return {
    url: base, host,
    name: extracted?.store_name || (tagline.includes(":") ? tagline.split(":")[0].trim() : "") || host,
    tagline: tagline || extracted?.tagline || "",
    image: imageFromMarkdown(home.text, home.finalUrl || base),
    total_wines: total,
    specialties, island, sections: sections.slice(0, 20),
    countries: countries.slice(0, 12), regions: regions.slice(0, 15), styles: styles.slice(0, 12), grapes: grapes.slice(0, 12),
    app_regions, app_region_counts,
    price: prices.length ? { min: prices[0], median: prices[prices.length >> 1], max: prices.at(-1), sample: prices.length } : null,
    sample_products: shelf.slice(0, 12),
    products: shelf.map((p) => ({ name: p.name, price: p.price, url: p.url, region: regionOf(p.name) })),
    method: Object.keys(facets).length >= 2 ? "facets" : extracted ? "extract" : "partial",
    sources, scraped_at: new Date().toISOString(),
  };
}
