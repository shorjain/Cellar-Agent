// Sales CSV import: parse any POS export, auto-map its columns to SaleRow, and summarize.
// Pure functions (no fs) so the importer script, tests and Netlify functions can all use them.
import { CATEGORIES, CHANNELS, validate } from "./schema.js";

// ---------- CSV ----------
/** RFC-4180-ish parser: quotes, escaped quotes, commas/newlines inside quotes, CRLF, BOM. Auto-detects , ; or tab. */
export function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const firstLine = text.slice(0, text.indexOf("\n") >>> 0 || text.length);
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// ---------- column auto-mapping ----------
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); // "Rosé" -> "rose"
const norm = (s) => fold(s).replace(/[^a-z0-9]+/g, " ").trim();
// ordered by preference; first exact match wins, then "contains" match
export const SYNONYMS = {
  date: ["date", "sale date", "transaction date", "order date", "business date", "sold on", "day", "created at", "timestamp", "datetime", "time"],
  sku: ["sku", "item number", "item no", "item id", "product id", "upc", "barcode", "plu", "code", "item code", "product code", "variant id"],
  name: ["name", "item name", "product name", "description", "item description", "item", "product", "title"],
  category: ["category", "department", "dept", "type", "product type", "class", "item type", "subcategory"],
  qty: ["qty", "quantity", "qty sold", "units", "units sold", "quantity sold", "count", "sold", "bottles"],
  unit_price: ["unit price", "price", "retail", "retail price", "item price", "sell price", "selling price", "price each"],
  total: ["total", "net sales", "gross sales", "amount", "line total", "extended price", "ext price", "sales", "subtotal", "revenue"],
  channel: ["channel", "sales channel", "order type", "source", "order source", "register", "location type", "fulfillment"],
};

/** @returns {{map: Record<string, number>, missing: string[], headers: string[]}} field -> column index */
export function autoMapColumns(headers, overrides = {}) {
  const h = headers.map(norm);
  const map = {};
  const used = new Set();
  const take = (field, idx) => { if (idx >= 0 && !used.has(idx)) { map[field] = idx; used.add(idx); return true; } return false; };
  for (const [field, col] of Object.entries(overrides)) take(field, typeof col === "number" ? col : h.indexOf(norm(col)));
  for (const field of Object.keys(SYNONYMS)) {
    if (field in map) continue;
    for (const syn of SYNONYMS[field]) if (take(field, h.findIndex((x, i) => x === syn && !used.has(i)))) break;
  }
  for (const field of Object.keys(SYNONYMS)) {
    if (field in map) continue;
    for (const syn of SYNONYMS[field]) if (syn.length > 3 && take(field, h.findIndex((x, i) => x.includes(syn) && !used.has(i)))) break;
  }
  const missing = ["date", "name", "qty"].filter((f) => !(f in map));
  if (!("unit_price" in map) && !("total" in map)) missing.push("unit_price|total");
  return { map, missing, headers };
}

// ---------- value parsing ----------
const pad = (n) => String(n).padStart(2, "0");
/** ISO, M/D/YYYY, M/D/YY, D.M.YYYY, "Dec 5, 2024", with or without time -> YYYY-MM-DD (null if unparseable) */
export function parseDate(v) {
  const s = String(v ?? "").trim();
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${pad(m[1])}-${pad(m[2])}`; // US order: M/D
  }
  if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/))) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  const t = Date.parse(s);
  if (!Number.isNaN(t)) { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  return null;
}
/** "$1,234.50", "(12.00)", "12" -> number (NaN if empty/garbage) */
export function parseMoney(v) {
  let s = String(v ?? "").trim();
  if (!s) return NaN;
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[^0-9.]/g, "");
  const n = parseFloat(s);
  return neg ? -n : n;
}

const CAT_RULES = [
  ["rose", /\bros[eé](?![a-z])|rosado|rosato|whispering angel|\bminuty\b/],
  ["sparkling", /champagne|prosecco|\bcava\b|cr[eé]mant|sparkling|sekt|franciacorta|lambrusco|p[eé]t[- ]?nat|brut\b|blanc de blancs|spumante/],
  ["aperitif", /aperol|campari|vermouth|amaro|aperitivo|aperitif|lillet|cocchi|cynar|fernet|suze|chartreuse|bitter\b|liqueur|cordial/],
  ["spirits", /whisk|bourbon|scotch|\brye\b|\bgin\b|vodka|tequila|mezcal|\brum\b|cognac|brandy|armagnac|calvados|grappa|pisco|spirit|liquor\b|single malt|\bsake\b|soju/],
  ["beer", /\bbeer\b|\bipa\b|\bale\b|lager|stout|porter|pilsner|cider|seltzer|\b(4|6|12)\s?pk\b|pack\b/],
  ["wine_white", /white|blanc\b|chardonnay|sauvignon blanc|riesling|pinot gri|pinot grigio|chablis|sancerre|albari[nñ]o|gr[uü]ner|chenin|viognier|vermentino|soave|txakoli|muscadet|meursault|m[aâ]con|gew[uü]rz|assyrtiko|orange wine|vinho verde|torront/],
  ["wine_red", /\bred\b|rouge|tinto|rosso|cabernet|merlot|pinot noir|syrah|shiraz|malbec|zinfandel|tempranillo|sangiovese|nebbiolo|barolo|barbaresco|chianti|rioja|bordeaux|burgund|bourgogne|beaujolais|grenache|garnacha|c[oô]tes du rh[oô]ne|ch[aâ]teauneuf|bandol|brunello|montepulciano|primitivo|gamay|carm[eé]n[eè]re|saint-[eé]milion|st-[eé]stephe|saint-est[eè]phe|pauillac|margaux|amarone|aglianico|nero d'?avola|ribera|priorat|mourv[eè]dre|blaufr|zweigelt|cru\b/],
  ["other", /gift|box|bag|accessor|opener|glass|ice|mixer|tonic|soda|water|snack|chocolate|candle|card/],
];
/** Map a POS category/department (and/or product name) to a schema Category. */
export function inferCategory(category, name = "") {
  const c = norm(category);
  if (CATEGORIES.includes(c.replace(/ /g, "_"))) return c.replace(/ /g, "_");
  const hay = `${c} ${fold(name)}`;
  // the department wins over the name when it is decisive (e.g. "Spirits" dept + "Rosé Gin")
  for (const [cat, re] of CAT_RULES) if (re.test(c)) return cat;
  for (const [cat, re] of CAT_RULES) if (re.test(hay)) return cat;
  if (/wine|vin\b|vino/.test(hay)) return "wine_red";
  return "other";
}
/** Map a POS order type/source/register to a schema Channel. */
export function inferChannel(v) {
  const s = norm(v);
  if (CHANNELS.includes(s)) return s;
  if (/online|web|ecom|e commerce|shopify|delivery|drizly|uber|doordash|instacart|pickup|bopis|app|phone/.test(s)) return "online";
  if (/private|event|corporate|wholesale|trade|b2b|catering|client|account|house/.test(s)) return "private";
  return "walkin";
}
const slugSku = (name) => "AUTO-" + norm(name).replace(/ /g, "-").slice(0, 40).toUpperCase();

/**
 * CSV text -> SaleRow[].  Returns rejected rows with reasons instead of throwing.
 * @param {string} text
 * @param {{overrides?: Record<string,string|number>}} [opts]
 */
export function importSalesCSV(text, opts = {}) {
  const rows = parseCSV(text);
  if (!rows.length) return { rows: [], rejected: [], mapping: null, error: "empty file" };
  const mapping = autoMapColumns(rows[0], opts.overrides);
  if (mapping.missing.length) return { rows: [], rejected: [], mapping, error: `could not find column(s): ${mapping.missing.join(", ")}` };
  const { map } = mapping;
  const get = (r, f) => (f in map ? r[map[f]] : undefined);
  const out = [], rejected = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const name = String(get(r, "name") ?? "").trim();
    const qty = parseMoney(get(r, "qty"));
    let unit = parseMoney(get(r, "unit_price"));
    if (!Number.isFinite(unit)) unit = parseMoney(get(r, "total")) / qty;
    const row = {
      date: parseDate(get(r, "date")),
      sku: String(get(r, "sku") ?? "").trim() || slugSku(name),
      name,
      category: inferCategory(get(r, "category") ?? "", name),
      qty,
      unit_price: Math.round(unit * 100) / 100,
      channel: inferChannel(get(r, "channel") ?? ""),
    };
    const errs = validate("SaleRow", row);
    if (errs.length) rejected.push({ line: i + 1, errors: errs });
    else out.push(row);
  }
  return { rows: out, rejected, mapping };
}

// ---------- summaries (what the forecast/order brain reads) ----------
/**
 * SaleRow[] -> per-day totals. Returns compact rows sorted by date:
 * {date, revenue, walkin, online, private, bottles, cat: {category: revenue}}
 */
export function summarizeDaily(rows) {
  const days = new Map();
  for (const r of rows) {
    let d = days.get(r.date);
    if (!d) days.set(r.date, (d = { date: r.date, revenue: 0, walkin: 0, online: 0, private: 0, bottles: 0, cat: {} }));
    const amt = r.qty * r.unit_price;
    d.revenue += amt; d[r.channel] += amt; d.bottles += r.qty;
    d.cat[r.category] = (d.cat[r.category] || 0) + amt;
  }
  const r2 = (n) => Math.round(n);
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => ({
    ...d, revenue: r2(d.revenue), walkin: r2(d.walkin), online: r2(d.online), private: r2(d.private),
    cat: Object.fromEntries(Object.entries(d.cat).map(([k, v]) => [k, r2(v)])),
  }));
}

/**
 * SaleRow[] -> per-SKU velocity: bottles/day overall in the last 8 weeks, the same 4-week window
 * last year, and a 12-month seasonality profile (bottles/day by calendar month, all years).
 * @param {string} asOf YYYY-MM-DD (last day of history)
 */
export function summarizeSkus(rows, asOf) {
  const asOfT = Date.parse(asOf + "T00:00:00Z");
  const DAY = 86400000;
  let first = asOf;
  for (const r of rows) if (r.date < first) first = r.date;
  const firstT = Date.parse(first + "T00:00:00Z");
  // days observed per calendar month, for per-day rates
  const monthDays = Array(12).fill(0);
  for (let t = firstT; t <= asOfT; t += DAY) monthDays[new Date(t).getUTCMonth()]++;
  const ly0 = asOfT - 365 * DAY + DAY, ly1 = asOfT - 365 * DAY + 28 * DAY;
  const skus = new Map();
  for (const r of rows) {
    let s = skus.get(r.sku);
    if (!s) skus.set(r.sku, (s = { sku: r.sku, name: r.name, category: r.category, price: r.unit_price, last_8w: 0, last_4w: 0, ly_4w: 0, next_4w_ly: 0, total: 0, by_month: Array(12).fill(0), last_sold: r.date }));
    const t = Date.parse(r.date + "T00:00:00Z");
    s.total += r.qty;
    s.by_month[new Date(t).getUTCMonth()] += r.qty;
    if (t > asOfT - 56 * DAY && t <= asOfT) s.last_8w += r.qty;
    if (t >= ly0 && t <= ly1) s.next_4w_ly += r.qty;
    if (t > asOfT - 28 * DAY && t <= asOfT) s.last_4w += r.qty;
    if (t > asOfT - 364 * DAY - 28 * DAY && t <= asOfT - 364 * DAY) s.ly_4w += r.qty; // same 4 weeks a year earlier
    if (r.date >= s.last_sold) { s.last_sold = r.date; s.price = r.unit_price; s.name = r.name; }
  }
  const r3 = (n) => Math.round(n * 1000) / 1000;
  return [...skus.values()].map((s) => ({
    sku: s.sku, name: s.name, category: s.category, price: s.price, last_sold: s.last_sold, total_bottles: s.total,
    per_day_last_8w: r3(s.last_8w / 56),
    per_day_next_4w_last_year: r3(s.next_4w_ly / 28),
    per_day_last_4w: r3(s.last_4w / 28),
    per_day_same_4w_last_year: firstT <= asOfT - 364 * DAY - 28 * DAY ? r3(s.ly_4w / 28) : null,
    per_day_by_month: s.by_month.map((q, m) => r3(monthDays[m] ? q / monthDays[m] : 0)),
  })).sort((a, b) => b.total_bottles - a.total_bottles);
}
