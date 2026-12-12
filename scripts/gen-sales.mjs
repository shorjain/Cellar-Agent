// Generates SAMPLE sales history for a high-end NYC wine & liquor store near NYU, as a POS-style CSV export,
// plus the 300-SKU catalog. Deterministic (seeded). Real NYC rain history from data/weather_history.json.
//   node scripts/gen-sales.mjs            -> data/raw/sales_history_sample.csv (gitignored, ~15 MB) + data/catalog.json
//   node scripts/import-sales.mjs data/raw/sales_history_sample.csv   -> summaries the brain reads
//
// Patterns built in (all multiplicative on expected bottles):
//   year:     2020 peak (lockdown: online x3 Mar-Jun, walk-in down), 2021 elevated, plateau from 2022
//   weekday:  weak Mon/Tue, strong Fri/Sat
//   calendar: Dec gifting ramp to Christmas Eve, closed Dec 25 (NY law), NYE spike, Dry January,
//             Thanksgiving eve spike, Valentine's / July 4 bumps, NYU semester vs summer/winter break
//   weather:  heavy rain (>=4 mm) walk-ins -50%, light rain -20%; online up a bit
//   category: rosé ~40 SKUs on shelf in summer vs ~10 in winter; sparkling Dec; spritz (aperitif) summer
//   cases:    Aperol & most spirits 6-btl cases; private-event orders often buy by the case
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createWriteStream } from "node:fs";

const START = process.env.SALES_START || "2020-01-01";
const END = process.env.SALES_END || "2026-12-11"; // last full day before "today" in the demo
const DATA = new URL("../data/", import.meta.url);

let seed = 20201;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const poisson = (l) => {
  if (l <= 0) return 0;
  if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * gauss()));
  let L = Math.exp(-l), k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
};
const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
const pick = (a) => a[Math.floor(rnd() * a.length)];

// ---------------- catalog: 300 SKUs ----------------
const base = JSON.parse(await readFile(new URL("products.json", DATA), "utf8")); // the 30 SKUs used by the mocks
const GEN = {
  wine_red: { n: 85, case: 12, price: [16, 140], names: [
    "Bourgogne Rouge", "Gevrey-Chambertin", "Chambolle-Musigny", "Morgon", "Fleurie", "Côtes du Rhône", "Châteauneuf-du-Pape", "Gigondas",
    "Crozes-Hermitage", "Cornas", "Saint-Émilion Grand Cru", "Pauillac", "Margaux", "Haut-Médoc", "Rioja Reserva", "Ribera del Duero",
    "Priorat", "Barbaresco", "Barolo", "Langhe Nebbiolo", "Brunello di Montalcino", "Rosso di Montalcino", "Chianti Classico Riserva",
    "Etna Rosso", "Aglianico del Vulture", "Napa Cabernet Sauvignon", "Sonoma Coast Pinot Noir", "Willamette Valley Pinot Noir",
    "Paso Robles Syrah", "Mendoza Malbec", "Barossa Shiraz", "Douro Tinto", "Blaufränkisch", "Cru Beaujolais", "Bandol Rouge", "Cahors Malbec"] },
  wine_white: { n: 60, case: 12, price: [15, 120], names: [
    "Chablis Premier Cru", "Puligny-Montrachet", "Meursault", "Bourgogne Blanc", "Mâcon-Villages", "Sancerre", "Pouilly-Fumé", "Vouvray Sec",
    "Muscadet Sèvre et Maine", "Alsace Riesling", "Mosel Riesling Kabinett", "Grüner Veltliner", "Albariño Rías Baixas", "Txakolina",
    "Assyrtiko Santorini", "Soave Classico", "Etna Bianco", "Vermentino", "Sonoma Chardonnay", "Marlborough Sauvignon Blanc", "Chenin Blanc Swartland",
    "Orange Wine Skin-Contact", "Vinho Verde", "Gewürztraminer"] },
  rose: { n: 50, case: 12, price: [15, 60], names: [
    "Provence Rosé", "Bandol Rosé", "Tavel Rosé", "Sancerre Rosé", "Côtes de Provence Rosé", "Rosé of Pinot Noir", "Txakoli Rosé",
    "Cerasuolo d'Abruzzo Rosato", "Navarra Rosado", "Rosé Magnum", "Long Island Rosé", "Grenache Rosé"] },
  sparkling: { n: 35, case: 12, price: [16, 260], names: [
    "Champagne Brut NV", "Champagne Blanc de Blancs", "Champagne Rosé", "Grower Champagne Extra Brut", "Vintage Champagne",
    "Crémant de Bourgogne", "Crémant de Loire", "Prosecco Superiore", "Cava Brut Nature", "Franciacorta", "Pét-Nat", "Lambrusco"] },
  spirits: { n: 40, case: 6, price: [28, 180], names: [
    "Kentucky Straight Bourbon", "Rye Whiskey", "Islay Single Malt", "Speyside Single Malt 12yr", "Japanese Whisky", "Irish Whiskey",
    "London Dry Gin", "New York Gin", "Blanco Tequila", "Reposado Tequila", "Añejo Tequila", "Mezcal Espadín", "Cognac VSOP",
    "Armagnac", "Calvados", "Aged Rum", "Vodka"] },
  aperitif: { n: 12, case: 6, price: [18, 45], names: ["Vermouth di Torino", "Dry Vermouth", "Amaro", "Lillet Blanc", "Suze", "Cynar", "Fernet", "Bitter Aperitivo"] },
  beer: { n: 10, case: 6, price: [12, 26], names: ["Brooklyn Lager 6pk", "Hazy IPA 4pk", "Pilsner 6pk", "Belgian Tripel", "Dry Cider 4pk", "Stout 4pk"] },
  other: { n: 8, case: 25, price: [4, 30], names: ["Gift Bag", "Wooden Gift Box", "Waiter's Corkscrew", "Tonic Water 4pk", "Wine Tote", "Chocolate Bar", "Ice Bag", "Gift Card Sleeve"] },
};
const PRODUCERS = ["Domaine Roulot", "Maison Joseph", "Clos Ste. Anne", "Bodega Alta", "Tenuta Rossa", "Weingut Kessler", "Hacienda Vieja", "Ferme de la Mer",
  "Cellier des Vignes", "Château Belair", "Quinta do Monte", "Azienda Bruno", "Mas de Lune", "Kelley Family", "Oak & Hollow", "Domaine Marchand",
  "Bellweather", "Ridgeline", "Casa Dorada", "Old Bowery", "Washington Square", "Bleecker Street", "Houston & Co."];
const PREFIX = { wine_red: "RED", wine_white: "WHT", rose: "ROS", sparkling: "SPK", spirits: "SPR", aperitif: "APR", beer: "BER", other: "OTH" };
const r2 = (n) => Math.round(n * 100) / 100;
const retail = (p) => Math.floor(p) + 0.99;

const catalog = base.map((p) => ({ ...p }));
for (const [cat, g] of Object.entries(GEN)) {
  let have = catalog.filter((p) => p.category === cat).length;
  let i = have;
  const usedNames = new Set(catalog.map((p) => p.name));
  while (have < g.n) {
    i++;
    const vintage = ["spirits", "aperitif", "beer", "other"].includes(cat) || rnd() < 0.15 ? "" : ` ${2014 + Math.floor(rnd() * 6)}`;
    const name = cat === "other" || cat === "beer" ? `${pick(g.names)}${cat === "other" ? "" : " (" + pick(PRODUCERS.slice(-4)) + ")"}` : `${pick(PRODUCERS)} ${pick(g.names)}${vintage}`;
    if (usedNames.has(name)) continue;
    usedNames.add(name);
    // skew prices low: most bottles $20-45, a long tail of trophies
    const u = rnd() ** 2.2;
    const price = retail(g.price[0] + u * (g.price[1] - g.price[0]));
    const case_size = name.includes("Aperol") ? 6 : cat === "wine_red" && price > 70 ? 6 : g.case;
    catalog.push({ sku: `${PREFIX[cat]}-${String(i).padStart(3, "0")}`, name, category: cat, case_size, cost: r2(price * (0.58 + rnd() * 0.06)), price, stock: 0 });
    have++;
  }
}
// popularity: the 30 mock SKUs are the store's best sellers; the rest follow a long tail
const pop = new Map(catalog.map((p, i) => [p.sku, i < 30 ? 2.2 + rnd() * 2 : 0.15 + rnd() ** 3 * 2.4]));
// rosé shelf: ~40 SKUs in summer vs ~10 in winter. Top 10 all year, next 15 Apr-Oct, next 15 May-Sep;
// the last 10 are past-vintage SKUs the store rotated out after summer 2022 (SKU churn the forecast must handle).
const roses = catalog.filter((p) => p.category === "rose");
const roseTier = new Map(roses.map((p, i) => [p.sku, i < 10 ? 0 : i < 25 ? 1 : i < 40 ? 2 : 3]));
const roseOnShelf = (sku, m, y = 2026) => { const t = roseTier.get(sku); return t === 0 || (t === 1 && m >= 3 && m <= 9) || (t === 2 && m >= 4 && m <= 8) || (t === 3 && y <= 2022 && m >= 4 && m <= 8); };

// ---------------- demand multipliers ----------------
const DOW = [1.0, 0.62, 0.6, 0.76, 0.96, 1.42, 1.56]; // Sun..Sat
const YEAR = { 2020: 1.42, 2021: 1.2, 2022: 1.02, 2023: 1.0, 2024: 0.99, 2025: 0.99, 2026: 0.98 };
const CAT_SHARE = { wine_red: 0.33, wine_white: 0.2, rose: 0.07, sparkling: 0.12, spirits: 0.17, aperitif: 0.04, beer: 0.04, other: 0.03 };
// month seasonality by category (index 0 = Jan)
const CAT_MONTH = {
  wine_red:   [1.05, 1.1, 1.0, 0.9, 0.8, 0.7, 0.65, 0.7, 0.9, 1.05, 1.25, 1.35],
  wine_white: [0.85, 0.85, 0.95, 1.05, 1.15, 1.25, 1.25, 1.2, 1.0, 0.9, 1.05, 1.1],
  rose:       [0.25, 0.3, 0.6, 1.3, 2.4, 3.0, 3.1, 2.8, 1.6, 0.7, 0.35, 0.35],
  sparkling:  [0.8, 1.15, 0.85, 0.85, 0.95, 1.0, 0.9, 0.85, 0.85, 0.9, 1.15, 2.3],
  spirits:    [0.9, 0.9, 0.9, 0.9, 0.95, 0.95, 0.95, 0.9, 0.95, 1.0, 1.2, 1.6],
  aperitif:   [0.6, 0.6, 0.8, 1.1, 1.6, 1.9, 2.0, 1.8, 1.2, 0.8, 0.7, 0.9],
  beer:       [0.8, 1.2, 0.9, 1.0, 1.2, 1.35, 1.4, 1.3, 1.1, 1.0, 0.9, 0.9],
  other:      [0.5, 0.8, 0.6, 0.6, 0.8, 0.8, 0.6, 0.6, 0.7, 0.9, 1.6, 4.0],
};
const BASE_BOTTLES = 125; // average day, 2022 level

const nthWeekday = (y, m, dow, n) => { const d = new Date(Date.UTC(y, m, 1)); while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() + 1); d.setUTCDate(d.getUTCDate() + 7 * (n - 1)); return d.toISOString().slice(0, 10); };
const addDays = (day, n) => { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** calendar multiplier + per-category overrides for one day */
function calendar(date) {
  const y = +date.slice(0, 4), m = +date.slice(5, 7) - 1, d = +date.slice(8, 10);
  const md = date.slice(5);
  let mult = 1, closed = false;
  const cat = {};
  if (md === "12-25") closed = true; // NY ABC law: no retail liquor sales on Christmas Day
  if (m === 11 && d <= 24) mult *= 1.0 + (d / 24) * 0.55; // gifting ramp: 1.0x -> 1.55x (on top of Dec category mix)
  if (md === "12-24") mult = 1.7;
  if (md === "12-26") mult *= 1.15;
  if (md === "12-30") mult = 1.9;
  if (md === "12-31") { mult = 3.0; cat.sparkling = 3.2; }
  if (md === "01-01") mult = 0.35;
  if (m === 0 && d >= 2) mult *= 0.74; // Dry January
  const tg = nthWeekday(y, 10, 4, 4); // Thanksgiving
  if (date === tg) mult = 0.3;
  if (date === addDays(tg, -1)) { mult = 2.4; cat.wine_red = 1.5; }
  if (date === addDays(tg, -2)) mult = 1.6;
  if (md === "02-13" || md === "02-14") { mult *= 1.35; cat.sparkling = 2.2; cat.rose = 1.6; }
  if (md === "07-03") mult *= 1.4;
  if (md === "07-04") mult *= 0.6;
  if (date === addDays(nthWeekday(y, 1, 0, 2), 0)) cat.beer = 3; // Super Bowl Sunday (approx: 2nd Sun of Feb)
  // NYU: semester in session vs breaks (students + faculty within a few blocks)
  const nyu = (m === 4 && d > 20) || m === 5 || m === 6 || (m === 7 && d < 25) ? 0.88 : (m === 11 && d > 22) || (m === 0 && d < 20) ? 0.92 : 1.0;
  mult *= nyu;
  if ((m === 4 && d >= 15 && d <= 21)) mult *= 1.2; // commencement week
  return { mult, closed, cat };
}

// ---------------- weather ----------------
const wx = new Map();
try {
  const w = JSON.parse(await readFile(new URL("weather_history.json", DATA), "utf8"));
  for (const d of w.days) wx.set(d.date, d);
} catch { console.warn("no data/weather_history.json; using synthetic rain (run scripts/fetch-weather-history.mjs)"); }
const rainOf = (date) => {
  const d = wx.get(date) || { precip_mm: rnd() < 0.12 ? 6 : rnd() < 0.15 ? 2 : 0 };
  return d.precip_mm >= 4 ? "heavy" : d.precip_mm >= 1 ? "light" : "dry";
};

// ---------------- simulate ----------------
await mkdir(new URL("raw/", DATA), { recursive: true });
const csvPath = new URL("raw/sales_history_sample.csv", DATA);
const out = createWriteStream(csvPath);
const q = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const DEPT = { wine_red: "Wine - Red", wine_white: "Wine - White", rose: "Wine - Rosé", sparkling: "Sparkling & Champagne", spirits: "Spirits", aperitif: "Aperitif & Liqueur", beer: "Beer & Cider", other: "Accessories & Gifts" };
const ORDER_TYPE = { walkin: "In-Store", online: "Online - Delivery", private: "Private Client" };
out.write("Business Date,Item Number,Description,Department,Qty Sold,Unit Price,Net Sales,Order Type\n");

let rows = 0, days = 0, revenue = 0;
const skusByCat = Object.fromEntries(Object.keys(GEN).map((c) => [c, catalog.filter((p) => p.category === c)]));
for (let date = START; date <= END; date = addDays(date, 1)) {
  days++;
  const y = +date.slice(0, 4), m = +date.slice(5, 7) - 1;
  const dow = new Date(date + "T12:00:00Z").getUTCDay();
  const cal = calendar(date);
  if (cal.closed) continue;
  const rain = rainOf(date);
  const lockdown = y === 2020 && m >= 2 && m <= 5;
  const dayNoise = Math.exp(gauss() * 0.12);
  const bottles = BASE_BOTTLES * (YEAR[y] ?? 1.03) * DOW[dow] * cal.mult * dayNoise;
  // channel shares
  let walk = 0.79, online = 0.16, priv = 0.05;
  if (lockdown) { walk = 0.45; online = 0.5; priv = 0.05; }
  else if (y === 2020 || y === 2021) { walk = 0.7; online = 0.25; }
  if (rain === "heavy") { walk *= 0.5; online *= 1.25; }
  else if (rain === "light") { walk *= 0.8; online *= 1.08; }
  if (lockdown) priv = 0.01;
  const chan = { walkin: walk, online, private: priv };
  // inflation: prices drift up ~3%/yr into 2026 levels
  const priceAdj = 1 - 0.015 * (2026 - y);
  for (const [cat, skus] of Object.entries(skusByCat)) {
    const catBottles = bottles * CAT_SHARE[cat] * CAT_MONTH[cat][m] * (cal.cat[cat] || 1);
    const live = cat === "rose" ? skus.filter((p) => roseOnShelf(p.sku, m, y)) : skus;
    const wSum = live.reduce((s, p) => s + pop.get(p.sku), 0);
    for (const p of live) {
      const lam = (catBottles * pop.get(p.sku)) / wSum;
      for (const [ch, share] of Object.entries(chan)) {
        let qty = poisson(lam * share);
        if (!qty) continue;
        if (ch === "private" && rnd() < 0.35) qty = p.case_size * (1 + Math.floor(rnd() * 2)); // event orders by the case
        const unit = Math.floor(p.price * priceAdj) + 0.99;
        out.write(`${date},${p.sku},${q(p.name)},${q(DEPT[cat])},${qty},${unit.toFixed(2)},${(qty * unit).toFixed(2)},${ORDER_TYPE[ch]}\n`);
        rows++; revenue += qty * unit;
      }
    }
  }
}
await new Promise((res) => out.end(res));

// stock on hand today: ~1-4 weeks of recent demand, a few running low
for (const p of catalog) {
  const weeks = rnd() < 0.15 ? 0.3 : 1 + rnd() * 3;
  const perDay = (BASE_BOTTLES * CAT_SHARE[p.category] * CAT_MONTH[p.category][11] * pop.get(p.sku)) / skusByCat[p.category].reduce((s, x) => s + pop.get(x.sku), 0);
  p.stock = Math.max(0, Math.round(perDay * 7 * weeks));
  if (p.category === "rose" && !roseOnShelf(p.sku, 11)) p.stock = 0;
}
const base30 = new Map(base.map((p) => [p.sku, p]));
for (const p of catalog) if (base30.has(p.sku)) p.stock = base30.get(p.sku).stock; // keep mock stock in sync
await writeFile(new URL("catalog.json", DATA), JSON.stringify(catalog, null, 1) + "\n");
console.log(`catalog.json: ${catalog.length} SKUs (${Object.entries(skusByCat).map(([c, s]) => `${c} ${s.length}`).join(", ")})`);
console.log(`sales_history_sample.csv: ${rows.toLocaleString()} rows, ${days} days ${START}..${END}, $${Math.round(revenue).toLocaleString()} revenue (${Math.round(revenue / days).toLocaleString()}/day)`);
