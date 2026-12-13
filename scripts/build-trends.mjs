// Compile every scraped source into data/market_trends.json: one list of trend items, each with citations.
//   nearby  : what Flatiron is selling through fastest (by region) and what Chambers St. just brought in
//   press   : industry trends backed by trade/news articles (data/industry_trends.json)
//   social  : bottles enthusiasts are posting about on Reddit (data/social_buzz.json)
// The owner's own numbers (their sales by region, what they carry) are added at request time by shared/brain/trends.js.
//   node scripts/build-trends.mjs        (runs after the String scrapes; no network)
import { readFile, writeFile } from "node:fs/promises";
import { regionOf, regionsIn } from "../shared/regions.js";

const DATA = new URL("../data/", import.meta.url);
const load = async (f, d = null) => { try { return JSON.parse(await readFile(new URL(f, DATA), "utf8")); } catch { return d; } };
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const items = [];

// ---- nearby shops ----
const cp = await load("competitor_products.json", []);
const products = Array.isArray(cp) ? cp : cp.products || [];
const asOf = products.reduce((m, p) => (p.updated_at && p.updated_at.slice(0, 10) > m ? p.updated_at.slice(0, 10) : m), "");
const daysAgo = (n) => new Date(Date.parse(asOf) - n * 864e5).toISOString().slice(0, 10);
const reg = (p) => regionOf(`${p.name} ${p.product_type || ""}`);
const group = (list) => { const m = new Map(); for (const p of list) { const r = reg(p); if (r) m.set(r, [...(m.get(r) || []), p]); } return m; };
const cite = (p) => ({ title: `${p.name}${p.price ? ` · ${usd(p.price)}` : ""}`, publisher: p.store, url: p.url, quote: p.last_sold ? `Last sold ${p.last_sold}${p.available ? "" : " · now sold out"}` : p.new_arrival ? `New arrival${p.available ? "" : " · already sold out"}` : undefined });

const flat = products.filter((p) => /^Flatiron/.test(p.store));
if (flat.length) {
  const since = daysAgo(3);
  const shelf = group(flat.filter((p) => p.available || p.last_sold >= since));
  const sold = group(flat.filter((p) => p.last_sold >= since));
  const all = [...shelf.values()].flat().length, allSold = [...sold.values()].flat().length;
  const base = allSold / all;
  for (const [region, list] of sold) {
    const n = shelf.get(region)?.length || list.length, rate = list.length / n;
    if (list.length < 6 || rate < base * 1.3) continue;
    items.push({
      id: `flatiron-${region}`, kind: "nearby", region, direction: "up", weight: rate / base,
      stat: `${Math.round(rate * 100)}% sold`, title: `Selling fast at Flatiron`,
      detail: `${list.length} of their ${n} ${region} bottles sold in 3 days (store average ${Math.round(base * 100)}%).`,
      sources: [...list].sort((a, b) => (b.price || 0) - (a.price || 0)).slice(0, 4).map(cite),
    });
  }
}
const ch = products.filter((p) => /^Chambers/.test(p.store) && p.new_arrival && (p.created_at || "") >= daysAgo(14));
for (const [region, list] of [...group(ch)].sort((a, b) => b[1].length - a[1].length).slice(0, 3)) {
  if (list.length < 10) continue;
  const gone = list.filter((p) => !p.available).length;
  items.push({
    id: `chambers-${region}`, kind: "nearby", region, direction: "up", weight: 1 + list.length / 50,
    stat: `${list.length} new`, title: `Just landed at Chambers St.`,
    detail: `Chambers Street Wines added ${list.length} ${region} bottles in 2 weeks${gone ? `; ${gone} already sold out` : ""}.`,
    sources: [...list].sort((a, b) => (a.available - b.available) || (b.price || 0) - (a.price || 0)).slice(0, 4).map(cite),
  });
}

// ---- trade press ----
const ind = await load("industry_trends.json", { trends: [] });
const junk = (q) => /\\n|\bGetty\b|![a-z]|originally published|Take \d+% off|Read more/i.test(q);
for (const t0 of ind.trends) {
  const t = { ...t0, sources: t0.sources.filter((s) => !junk(s.quote)) };
  if (t.sources.length < 3) continue; // a press trend needs 3+ outlets
  // a number only when a verb says which way it moved ("rose 18.5%", "fell by 4%")
  let pct = null;
  for (const s of t.sources.filter((s) => s.direction === t.direction)) {
    const m = s.quote.match(/\b(rose|rising|risen|increased|increasing|grew|growing|(?<!makes? |made |making )up|gained|jumped|climbed|surged|fell|falling|dropped|declined|declining|down|slid|slipped)\s+(by\s+)?(?:just\s+)?(\d+(?:\.\d+)?)\s?(%|percent)/i);
    if (m) { pct = (/fell|falling|dropped|declin|down|slid|slipped/i.test(m[1]) ? "−" : "+") + m[3] + "%"; break; }
  }
  items.push({
    id: `press-${t.id}`, kind: "press", theme: t.title, category: t.category, direction: t.direction, weight: 1 + Math.abs(t.score) * t.sources.length / 3,
    // news themes (tariffs, the vintage, social) have no "up/down": show how many outlets cover it
    ...(["tariffs", "vintage", "social"].includes(t.id) ? { direction: "news" } : {}),
    stat: ["tariffs", "vintage", "social"].includes(t.id) ? `${t.sources.length} outlets` : pct || (t.direction === "up" ? "Rising" : t.direction === "down" ? "Falling" : "Shifting"),
    title: "In the trade press", detail: `${t.sources.length} outlets`,
    sources: t.sources.map(({ title, publisher, url, quote }) => ({ title, publisher, url, quote })),
  });
}

// ---- social ----
const soc = await load("social_buzz.json", { posts: [] });
const bottles = soc.posts.filter((p) => !/megathread|announcement|rules|guide|votes|intro to|recommendation|should i|^read this/i.test(p.title) && (/\b(19|20)\d\d\b/.test(p.title) || p.regions.length || /[A-Z][a-z]+ [A-Z][a-z]+/.test(p.title)) && p.title.length > 15);
if (bottles.length >= 3) {
  items.push({
    id: "social-reddit", kind: "social", theme: "What collectors are opening", direction: "mixed", weight: 1.2,
    stat: `${bottles.length} posts`, title: "On Reddit this week", detail: "Top posts on r/wine, r/naturalwine, r/Champagne and r/whiskey that name a bottle.",
    sources: bottles.slice(0, 6).map((p) => ({ title: p.title, publisher: p.sub, url: p.url })),
  });
}
for (const p of bottles) for (const region of p.regions) {
  items.push({ id: `social-${region}-${p.url.slice(-12)}`, kind: "social", region, direction: "mixed", weight: 0.3, stat: "", title: "Talked about", detail: "", sources: [{ title: p.title, publisher: p.sub, url: p.url }] });
}

const out = { built_at: new Date().toISOString(), as_of: { competitors: asOf, press: ind.scraped_at || null, social: soc.scraped_at || null }, items };
await writeFile(new URL("market_trends.json", DATA), JSON.stringify(out, null, 1) + "\n");
console.log(`market_trends.json: ${items.length} items`);
for (const i of items.filter((i) => i.weight >= 1)) console.log(` ${i.kind.padEnd(6)} ${(i.region || i.theme).padEnd(26)} ${i.stat.padEnd(10)} ${i.detail.slice(0, 90)}`);
