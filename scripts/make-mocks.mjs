// Generates deterministic SAMPLE mock data in /data for every shape in shared/schema.js.
//   node scripts/make-mocks.mjs        (then: node scripts/check-data.mjs)
// These mocks are what the UI reads until the real endpoints land, and what the endpoint stubs return.
import { writeFile, mkdir, readFile } from "node:fs/promises";
import { addDays, dueOn } from "../shared/schema.js";

const OUT = new URL("../data/", import.meta.url);
const TODAY = "2026-12-12";
const NOW = "2026-12-12T15:00:00-05:00";
const SCRAPED = "2026-12-12T13:42:00-05:00";

// tiny seeded RNG so the mocks never churn in diffs
let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const round2 = (n) => Math.round(n * 100) / 100;
const pick = (a) => a[Math.floor(rnd() * a.length)];

// ---------------- suppliers (NY distributors; prices are SAMPLE, not scraped) ----------------
const suppliers = [
  { supplier: "Southern Glazer's (NY)", min_order_usd: 1500, cutoff_time: "16:00", delivery_days: 1, url: "https://www.southernglazers.com" },
  { supplier: "Empire Merchants", min_order_usd: 1200, cutoff_time: "16:00", delivery_days: 1, url: "https://www.empiremerchants.com" },
  { supplier: "Republic National (RNDC)", min_order_usd: 1000, cutoff_time: "15:00", delivery_days: 1, url: "https://www.rndc-usa.com" },
  { supplier: "Breakthru Beverage NY", min_order_usd: 1000, cutoff_time: "16:00", delivery_days: 2, url: "https://www.breakthrubev.com" },
  { supplier: "Skurnik Wines & Spirits", min_order_usd: 600, cutoff_time: "16:00", delivery_days: 1, url: "https://www.skurnik.com" },
  { supplier: "Polaner Selections", min_order_usd: 500, cutoff_time: "14:00", delivery_days: 2, url: "https://www.polanerselections.com" },
  { supplier: "T. Edward Wines", min_order_usd: 400, cutoff_time: "16:00", delivery_days: 1, url: "https://www.tedwardwines.com" },
  { supplier: "Winebow", min_order_usd: 750, cutoff_time: "16:00", delivery_days: 2, url: "https://www.winebow.com" },
  { supplier: "Lauber Imports", min_order_usd: 500, cutoff_time: "13:00", delivery_days: 1, url: "https://www.lauberimports.com" },
  { supplier: "Opici Wines & Spirits", min_order_usd: 800, cutoff_time: "16:00", delivery_days: 1, url: "https://www.opici.com" },
];

// ---------------- products (30) ----------------
// [sku, name, category, case_size, cost, price, stock]
const P = [
  ["RED-001", "Domaine Faiveley Bourgogne Pinot Noir 2022", "wine_red", 12, 19.5, 34.99, 22],
  ["RED-002", "Château de Pez Saint-Estèphe 2019", "wine_red", 12, 41.0, 69.99, 9],
  ["RED-003", "Ridge Three Valleys Zinfandel 2022", "wine_red", 12, 20.0, 34.99, 31],
  ["RED-004", "Marcarini Barolo La Serra 2019", "wine_red", 6, 48.0, 84.99, 6],
  ["RED-005", "Felsina Chianti Classico 2021", "wine_red", 12, 16.5, 27.99, 40],
  ["RED-006", "Catena Malbec 2022", "wine_red", 12, 13.0, 22.99, 54],
  ["RED-007", "Domaine Tempier Bandol Rouge 2020", "wine_red", 12, 39.0, 64.99, 4],
  ["WHT-001", "William Fèvre Chablis 2023", "wine_white", 12, 21.0, 36.99, 18],
  ["WHT-002", "Cloudy Bay Sauvignon Blanc 2024", "wine_white", 12, 18.0, 31.99, 35],
  ["WHT-003", "Dr. Loosen Erdener Treppchen Riesling Kabinett 2022", "wine_white", 12, 15.5, 26.99, 20],
  ["WHT-004", "Domaine Leflaive Mâcon-Verzé 2022", "wine_white", 12, 34.0, 56.99, 8],
  ["WHT-005", "Txomin Etxaniz Getariako Txakolina 2023", "wine_white", 12, 14.0, 24.99, 15],
  ["ROS-001", "Château d'Esclans Whispering Angel 2024", "rose", 12, 15.0, 24.99, 26],
  ["ROS-002", "Domaine Tempier Bandol Rosé 2024", "rose", 12, 32.0, 54.99, 5],
  ["ROS-003", "Château Minuty M Rosé 2024", "rose", 12, 13.0, 22.99, 12],
  ["SPK-001", "Veuve Clicquot Yellow Label Brut NV", "sparkling", 12, 42.0, 69.99, 30],
  ["SPK-002", "Pierre Péters Cuvée de Réserve Blanc de Blancs NV", "sparkling", 12, 48.0, 79.99, 10],
  ["SPK-003", "Bisol Crede Prosecco Superiore 2023", "sparkling", 12, 13.5, 23.99, 44],
  ["SPK-004", "Billecart-Salmon Brut Rosé NV", "sparkling", 6, 68.0, 109.99, 7],
  ["SPK-005", "Raventós i Blanc de Nit 2021", "sparkling", 12, 16.0, 27.99, 16],
  ["SPR-001", "Buffalo Trace Bourbon 750ml", "spirits", 12, 22.0, 34.99, 28],
  ["SPR-002", "Hendrick's Gin 750ml", "spirits", 12, 26.0, 39.99, 19],
  ["SPR-003", "Casamigos Blanco Tequila 750ml", "spirits", 6, 38.0, 57.99, 14],
  ["SPR-004", "Lagavulin 16 Year 750ml", "spirits", 6, 72.0, 109.99, 6],
  ["SPR-005", "Del Maguey Vida Mezcal 750ml", "spirits", 12, 27.0, 41.99, 11],
  ["APR-001", "Aperol 750ml", "aperitif", 6, 17.0, 27.99, 9],
  ["APR-002", "Campari 750ml", "aperitif", 6, 22.0, 34.99, 12],
  ["APR-003", "Cocchi Americano 750ml", "aperitif", 12, 15.0, 23.99, 8],
  ["BER-001", "Other Half Green Diamonds IPA 4pk", "beer", 6, 13.0, 21.99, 24],
  ["OTH-001", "Gift Box, 2-bottle (kraft)", "other", 25, 2.1, 6.0, 60],
];
const products = P.map(([sku, name, category, case_size, cost, price, stock]) => ({ sku, name, category, case_size, cost, price, stock }));

// ---------------- supplier prices: each SKU carried by 2-3 suppliers ----------------
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const supplier_prices = [];
for (const p of products) {
  const n = 2 + Math.floor(rnd() * 2);
  const used = new Set();
  while (used.size < n) used.add(pick(suppliers));
  for (const s of used) {
    supplier_prices.push({
      sku: p.sku,
      supplier: s.supplier,
      price_per_btl: round2(p.cost * (0.9 + rnd() * 0.2)),
      case_size: p.case_size,
      min_order_usd: s.min_order_usd,
      cutoff_time: s.cutoff_time,
      delivery_days: s.delivery_days,
      source_url: `${s.url}/catalog/${slug(p.name)}`,
      scraped_at: SCRAPED,
    });
  }
}

// ---------------- trend signals ----------------
const trend_signals = [
  { category: "sparkling", score: 0.85, reason: "Grower Champagne on 6 of 9 NYC wine-bar lists near NYU this week; NYE in 19 days", source_url: "https://www.reddit.com/r/wine/", scraped_at: SCRAPED },
  { category: "sparkling", sku: "SPK-002", score: 0.6, reason: "Pierre Péters featured in 'Best Champagne gifts 2026' roundups", source_url: "https://www.wine-searcher.com", scraped_at: SCRAPED },
  { category: "aperitif", sku: "APR-001", score: 0.35, reason: "Spritz menus staying on at Greenwich Village bars through winter", source_url: "https://www.timeout.com/newyork/bars", scraped_at: SCRAPED },
  { category: "rose", score: -0.6, reason: "Rosé searches down 70% vs summer; seasonal low", source_url: "https://trends.google.com", scraped_at: SCRAPED },
  { category: "wine_red", score: 0.4, reason: "Holiday dinner pairings: Burgundy and Barolo trending on retailer gift pages", source_url: "https://www.astorwines.com", scraped_at: SCRAPED },
  { category: "spirits", sku: "SPR-005", score: 0.3, reason: "Mezcal cocktail kits trending as holiday gifts", source_url: "https://www.reddit.com/r/cocktails/", scraped_at: SCRAPED },
  { category: "other", score: 0.5, reason: "NYU finals end Dec 22; dorm move-out and faculty gifting week", source_url: "https://www.nyu.edu/calendars", scraped_at: SCRAPED },
  { category: "beer", score: -0.2, reason: "NYU students leave for winter break after Dec 22", source_url: "https://www.nyu.edu/calendars", scraped_at: SCRAPED },
];

// ---------------- forecast: 28 days from tomorrow ----------------
const DOW_BASE = [5200, 3400, 3300, 4100, 5600, 8200, 7600]; // Sun..Sat walk-in $
const forecast = [];
for (let i = 1; i <= 28; i++) {
  const date = addDays(TODAY, i);
  const d = new Date(date + "T12:00:00Z");
  const dow = d.getUTCDay();
  const md = date.slice(5);
  let mult = 1, why = [];
  if (md >= "12-13" && md <= "12-23") { mult = 1.45 + (Number(md.slice(3)) - 13) * 0.04; why.push("holiday gifting ramp (same weeks 2021-2025: +45-85%)"); }
  if (md === "12-24") { mult = 1.6; why.push("Christmas Eve, closes 6pm"); }
  if (md === "12-31") { mult = 2.6; why.push("New Year's Eve, sparkling peak"); }
  if (md === "12-26" || md === "12-30") { mult = 1.25; why.push("post-Christmas / pre-NYE"); }
  if (md.startsWith("01-") && md >= "01-02") { mult = 0.72; why.push("January slowdown + Dry January (prior years -28%)"); }
  if (md === "01-01") { mult = 0.35; why.push("New Year's Day, short hours"); }
  const closed = md === "12-25";
  const precip_prob = Math.round(rnd() < 0.25 ? 60 + rnd() * 35 : rnd() * 30);
  const temp = Math.round((md >= "12-01" && md < "12-20" ? 42 : 36) + rnd() * 10 - 5);
  const rain = precip_prob >= 60;
  if (rain) why.push(`rain likely (${precip_prob}%): walk-ins -50%`);
  if (dow === 1 || dow === 2) why.push("weak Mon/Tue");
  let walkin = closed ? 0 : DOW_BASE[dow] * mult * (rain ? 0.5 : 1) * (0.95 + rnd() * 0.1);
  let online = closed ? 0 : DOW_BASE[dow] * 0.22 * mult * (rain ? 1.25 : 1) * (0.9 + rnd() * 0.2);
  if (closed) why = ["Closed: NY liquor stores may not sell on Christmas Day"];
  walkin = Math.round(walkin); online = Math.round(online);
  forecast.push({ date, revenue: walkin + online, walkin, online, weather: { precip_prob, temp }, why: why.join("; ") || "typical week, same weeks prior years" });
}

// ---------------- invoices (8), due = delivered + 30d ----------------
const inv = [
  ["INV-24811", "Southern Glazer's (NY)", 8420.5, "2026-11-14", "approved"],
  ["INV-24822", "Skurnik Wines & Spirits", 3960.0, "2026-11-19", "scheduled"],
  ["INV-24830", "Empire Merchants", 6215.25, "2026-11-24", "scheduled"],
  ["INV-24837", "Polaner Selections", 2280.0, "2026-11-28", "scheduled"],
  ["INV-24845", "Republic National (RNDC)", 11840.0, "2026-12-03", "scheduled"],
  ["INV-24851", "T. Edward Wines", 1875.6, "2026-12-05", "scheduled"],
  ["INV-24859", "Southern Glazer's (NY)", 14320.0, "2026-12-08", "scheduled"],
  ["INV-24790", "Lauber Imports", 2140.0, "2026-11-06", "paid"],
];
const invoices = inv.map(([id, supplier, amount, delivered_on, status]) => ({ id, supplier, amount, delivered_on, due_on: dueOn(delivered_on), status }));

// ---------------- suggested order (feeds the order card) ----------------
const line = (sku, supplier, cases, reason) => {
  const p = products.find((x) => x.sku === sku);
  const sp = supplier_prices.find((x) => x.sku === sku && x.supplier === supplier) || supplier_prices.find((x) => x.sku === sku);
  return { sku, name: p.name, supplier: sp.supplier, cases, case_size: p.case_size, unit_price: sp.price_per_btl, total: round2(cases * p.case_size * sp.price_per_btl), reason };
};
const cheapest = (sku) => supplier_prices.filter((x) => x.sku === sku).sort((a, b) => a.price_per_btl - b.price_per_btl)[0].supplier;
const lines = [
  line("SPK-001", cheapest("SPK-001"), 4, "NYE forecast 2.6x normal; 30 on hand vs ~70 needed through Dec 31"),
  line("SPK-002", cheapest("SPK-002"), 2, "Trending grower Champagne; 10 on hand"),
  line("SPK-003", cheapest("SPK-003"), 3, "Prosecco for NYE parties; cheapest supplier, meets 4pm cutoff"),
  line("APR-001", cheapest("APR-001"), 2, "Aperol (6-btl cases): 9 on hand, spritz trend holding"),
  line("RED-004", cheapest("RED-004"), 1, "Barolo for holiday dinners; 6 on hand"),
];
const orderTotal = round2(lines.reduce((s, l) => s + l.total, 0));
const bySupplier = Object.values(lines.reduce((m, l) => {
  const s = suppliers.find((x) => x.supplier === l.supplier);
  m[l.supplier] ??= { supplier: l.supplier, total: 0, min_order_usd: s.min_order_usd };
  m[l.supplier].total = round2(m[l.supplier].total + l.total);
  return m;
}, {})).map((s) => ({ ...s, meets_min: s.total >= s.min_order_usd }));

// ---------------- cash projection: daily balance vs invoices due ----------------
const STARTING = 32800;
const MARGIN_CASH_IN = 0.92; // net of sales tax collected + card fees
const DAILY_OPEX = 2900; // payroll + utilities + other distributors' small COD drops, averaged
// big fixed outflows the owner already knows about
const FIXED = [
  { date: "2026-12-21", label: "NYS sales tax, Sep-Nov quarter", amount: 38900 },
  { date: "2027-01-01", label: "January rent", amount: 26500 },
];
const orderDelivered = addDays(TODAY, 2);
const pendingOrderInvoice = { id: "PENDING-ORDER", supplier: "Suggested order (if approved)", amount: orderTotal, delivered_on: orderDelivered, due_on: dueOn(orderDelivered), status: "scheduled" };
let bal = STARTING;
const cashDays = [];
for (let i = 0; i <= 28; i++) {
  const date = addDays(TODAY, i);
  const f = forecast.find((x) => x.date === date);
  const inflow = f ? Math.round(f.revenue * MARGIN_CASH_IN) : 0;
  const due = [...invoices, pendingOrderInvoice].filter((x) => x.status !== "paid" && x.due_on === date);
  const fixed = FIXED.filter((x) => x.date === date);
  const outflow = round2(DAILY_OPEX + due.reduce((s, x) => s + x.amount, 0) + fixed.reduce((s, x) => s + x.amount, 0));
  bal = round2(bal + inflow - outflow);
  cashDays.push({ date, inflow, outflow, balance: bal, invoices_due: due.map((x) => x.id), fixed: fixed.map((x) => x.label) });
}
const low = cashDays.reduce((a, b) => (b.balance < a.balance ? b : a));

// ---------------- agent cards (6, incl. one cash_warning) ----------------
const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
const sgInv = invoices.find((x) => x.id === "INV-24859");
const rndcInv = invoices.find((x) => x.id === "INV-24845");
const lineSup = lines.map((l) => suppliers.find((s) => s.supplier === l.supplier));
const earliestCutoff = lineSup.map((s) => s.cutoff_time).sort()[0];
const latestDelivery = addDays(TODAY, Math.max(...lineSup.map((s) => s.delivery_days)));
const rainDay = forecast.find((f) => f.weather.precip_prob >= 60 && f.revenue > 0);
const dayName = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const agent_cards = [
  {
    id: "card-cash-01", type: "cash_warning",
    title: `Cash gets tight on ${low.date}`,
    body: `Projected balance bottoms at ${fmt(low.balance)} on ${low.date}: January rent, RNDC (${fmt(rndcInv.amount)}) and Southern Glazer's (${fmt(sgInv.amount)}) all land in the first week of the January slowdown. Missing a 30-day due date puts the store on the NY SLA delinquent list (COD only). Approve and I'll pay every invoice on its due date (not early) and hold non-essential reorders until ${addDays(low.date, 2)}.`,
    amount: low.balance, actions: ["approve", "edit", "skip"],
    payload: { low_point: { date: low.date, balance: low.balance }, invoices_due: [rndcInv.id, sgInv.id], suggestion: "Pay on due dates, not early; hold non-essential reorders until the low point passes" },
    created_at: NOW, status: "pending",
  },
  {
    id: "card-order-01", type: "order",
    title: `NYE order ready: ${lines.length} items, ${fmt(orderTotal)}`,
    body: `Cheapest supplier for each item. Approve before ${earliestCutoff} for delivery by ${latestDelivery}. ${bySupplier.map((s) => `${s.supplier} ${fmt(s.total)}${s.meets_min ? "" : " (below min)"}`).join(", ")}.`,
    amount: orderTotal, actions: ["approve", "edit", "skip"],
    payload: { lines, by_supplier: bySupplier, cutoff_time: "16:00" },
    created_at: NOW, status: "pending",
  },
  {
    id: "card-pay-01", type: "payment",
    title: `Pay Southern Glazer's ${fmt(8420.5)} on ${dueOn("2026-11-14")}`,
    body: "Invoice INV-24811, delivered Nov 14. Due in 2 days under the NY 30-day rule. Payment is mocked in this demo.",
    amount: 8420.5, actions: ["approve", "edit", "skip"],
    payload: { invoice: invoices[0] },
    created_at: NOW, status: "pending",
  },
  {
    id: "card-pay-02", type: "payment",
    title: `Schedule Skurnik ${fmt(3960)} for ${dueOn("2026-11-19")}`,
    body: "Invoice INV-24822. I'll pay it the day it's due so cash stays in the account longest. Payment is mocked in this demo.",
    amount: 3960, actions: ["approve", "skip"],
    payload: { invoice: invoices[1] },
    created_at: NOW, status: "pending",
  },
  {
    id: "card-trend-01", type: "trend",
    title: "Grower Champagne is hot near NYU",
    body: "6 of 9 wine-bar lists within a mile added grower Champagne this week. Pierre Péters is in 3 gift roundups. I added 2 cases to the order.",
    actions: ["approve", "skip"],
    payload: { signal: trend_signals[1] },
    created_at: NOW, status: "pending",
  },
  {
    id: "card-info-01", type: "info",
    title: `Rain ${dayName(rainDay.date)}: walk-ins down about half`,
    body: `Open-Meteo shows a ${rainDay.weather.precip_prob}% chance of rain. I cut that day's walk-in forecast 50% (to ${fmt(rainDay.walkin)}) and nudged online up; the order is unchanged.`,
    actions: ["approve"],
    payload: { source: "open-meteo", forecast_day: rainDay },
    created_at: NOW, status: "pending",
  },
];

// ---------------- string progress replay (for the live scrape panel) ----------------
const string_progress = {
  sample: true, running: false, mode: "cache",
  events: supplier_prices.slice(0, 18).map((sp, i) => ({
    seq: i + 1, ts: new Date(Date.parse(SCRAPED) + i * 2300).toISOString(),
    site: new URL(sp.source_url).hostname, item: products.find((p) => p.sku === sp.sku).name,
    price: sp.price_per_btl, status: "found",
  })),
};

// ---------------- sales sample (a few days; full 5-year CSV arrives in eng1/data) ----------------
const sales_sample = [];
for (let i = 7; i >= 1; i--) {
  const date = addDays(TODAY, -i);
  for (let k = 0; k < 12; k++) {
    const p = pick(products);
    sales_sample.push({ date, sku: p.sku, name: p.name, category: p.category, qty: 1 + Math.floor(rnd() * 3), unit_price: p.price, channel: rnd() < 0.75 ? "walkin" : rnd() < 0.85 ? "online" : "private" });
  }
}

const files = {
  "products.json": products,
  "suppliers.json": suppliers,
  "supplier_prices.json": supplier_prices,
  "trend_signals.json": trend_signals,
  "invoices.json": invoices,
  "agent_cards.json": agent_cards,
  "sales_sample.json": sales_sample,
  // endpoint-shaped mocks (same JSON the functions return)
  "forecast.json": { sample: true, generated_at: NOW, days: forecast },
  "suggest_order.json": { sample: true, generated_at: NOW, lines, total: orderTotal, by_supplier: bySupplier, capped_by_cash: true, card: agent_cards[1] },
  "cash.json": { sample: true, generated_at: NOW, starting_balance: STARTING, daily_opex: DAILY_OPEX, fixed_outflows: FIXED, days: cashDays, low_point: { date: low.date, balance: low.balance }, invoices, cards: agent_cards },
  "string_progress.json": string_progress,
};
await mkdir(OUT, { recursive: true });
// never clobber real String scrape caches with sample data (use --force to reset them)
const isScraped = {
  "supplier_prices.json": (d) => d.some((x) => x.price_basis && x.price_basis !== "sample"),
  "trend_signals.json": (d) => d.some((x) => x.scraped_at !== SCRAPED),
  "string_progress.json": (d) => d.sample === false,
};
// invoices + endpoint mocks now come from the brain (npm run gen:invoices && npm run snapshot); keep them unless --force
const brainOwned = ["invoices.json", "agent_cards.json", "forecast.json", "suggest_order.json", "cash.json"];
let haveStore = false;
try { await readFile(new URL("settings.json", OUT)); haveStore = true; } catch {}
for (const [name, data] of Object.entries(files)) {
  if (haveStore && brainOwned.includes(name) && !process.argv.includes("--force")) { console.log(`kept brain-generated ${name}`); continue; }
  if (isScraped[name] && !process.argv.includes("--force")) {
    try {
      if (isScraped[name](JSON.parse(await readFile(new URL(name, OUT), "utf8")))) { console.log(`kept scraped ${name}`); continue; }
    } catch {}
  }
  await writeFile(new URL(name, OUT), JSON.stringify(data, null, 2) + "\n");
}
console.log(`wrote ${Object.keys(files).length} files to /data; cash low point ${low.date} ${fmt(low.balance)}; order ${fmt(orderTotal)}`);
