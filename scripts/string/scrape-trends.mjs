// Trend scraper (String). Reads what NYC is drinking right now and turns it into TrendSignal[]:
//   - wine-bar lists / menus near NYU (String search -> String fetch as markdown)
//   - r/wine top posts this week (String fetch; Reddit blocks most scrapers)
//   - retailer "trending" / gift-guide pages
//   - NYU calendar (finals, break, commencement) from search snippets
// Score per category = how over/under-represented it is in the scraped text vs its share of the store's sales.
//   node --env-file-if-exists=.env scripts/string/scrape-trends.mjs [--pages 12]
import { readFile, writeFile } from "node:fs/promises";
import { search, fetchMarkdown, hostOf } from "../../shared/string-client.js";
import { validateAll, CATEGORIES } from "../../shared/schema.js";
import { countCategories, scoreCategories, brandMentions } from "./parse.mjs";
import { createProgress } from "./progress.mjs";

const DATA = new URL("../../data/", import.meta.url);
const load = async (f) => JSON.parse(await readFile(new URL(f, DATA), "utf8"));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MAX_PAGES = Number(arg("--pages", 12));
const progress = createProgress({ run: "trend_signals" });

const QUERIES = [
  { q: "best wine bars near NYU Greenwich Village", kind: "wine_bar" },
  { q: "new wine bars New York December", kind: "wine_bar" },
  { q: "what New Yorkers are drinking this winter bars", kind: "bar" },
  { q: "NYC wine shop holiday staff picks", kind: "retailer" },
  { q: "best bottles to bring to a holiday party New York", kind: "retailer" },
];
const FIXED = [{ url: "https://www.reddit.com/r/wine/top/?t=week", kind: "reddit", title: "r/wine top this week" }];

// 1. discover pages
const pages = [...FIXED];
for (const { q, kind } of QUERIES) {
  progress.emit({ status: "visiting", site: "google (via String search)", item: q, via: "string_search" });
  try {
    const res = await search(q);
    for (const r of res.filter((r) => r.url && !/youtube|instagram|tiktok|facebook|yelp\.com\/biz/i.test(`${r.displayUrl} ${r.source} ${r.title}`)).slice(0, 3)) {
      pages.push({ url: r.url, kind, title: r.title, host: (r.displayUrl || "").split(" ")[0] });
    }
  } catch (e) { progress.emit({ status: "error", site: "string search", item: q, note: e.message.slice(0, 120) }); }
}

// 2. fetch + count
const docs = [];
for (const p of pages.slice(0, MAX_PAGES)) {
  const site = hostOf(p.host || p.url) || p.title;
  progress.emit({ status: "visiting", site, item: p.title, via: "string_fetch" });
  try {
    const r = await fetchMarkdown(p.url);
    const text = r.text;
    // Google results come as String redirect links; record the real page
    const finalUrl = /usestring\.ai/.test(r.finalUrl) ? (p.host ? (/^https?:/.test(p.host) ? p.host : "https://" + p.host) : r.finalUrl) : r.finalUrl;
    const counts = countCategories(text);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    docs.push({ ...p, url: finalUrl, text, counts });
    progress.emit({ status: "found", site: hostOf(finalUrl) || site, item: p.title, note: `${total} drink mentions` });
  } catch (e) { progress.emit({ status: "error", site, item: p.title, note: e.message.slice(0, 120) }); }
}

// 3. NYU calendar signal from snippets
const nyu = [];
try {
  progress.emit({ status: "visiting", site: "google (via String search)", item: "NYU academic calendar", via: "string_search" });
  const res = await search("NYU academic calendar final exams winter break dates");
  const hit = res.find((r) => /nyu\.edu/.test(r.displayUrl || r.url) && /final|break|exam|recess/i.test(r.snippet || ""));
  if (hit) nyu.push({ snippet: hit.snippet.replace(/\s+/g, " ").slice(0, 160), url: "https://" + (hit.displayUrl || "").split(" ")[0].replace(/^https?:\/\//, "") });
} catch (e) { progress.emit({ status: "error", site: "string search", item: "NYU calendar", note: e.message.slice(0, 120) }); }

// 4. score vs the store's own category mix (last 365 days of sales)
const daily = await load("sales_daily.json");
const recent = daily.days.slice(-365);
const baseline = Object.fromEntries(CATEGORIES.map((c) => [c, recent.reduce((s, d) => s + (d.cat[c] || 0), 0)]));
const now = new Date().toISOString();
const signals = scoreCategories(docs, baseline).map((s) => ({ ...s, scraped_at: now }));

const products = await load("products.json");
for (const b of brandMentions(docs, products).slice(0, 6)) signals.push({ ...b, scraped_at: now });
for (const n of nyu) {
  const fin = n.snippet.match(/([A-Z][a-z]{2} \d{1,2}, \d{4})\s*Final Exam/);
  const rec = n.snippet.match(/([A-Z][a-z]{2} \d{1,2}, \d{4})\s*Winter Recess/);
  if (fin || rec) {
    const when = rec ? `winter recess starts ${rec[1]}` : `finals end ${fin[1]}`;
    signals.push({ category: "beer", score: -0.3, reason: `NYU ${when}: students leave the neighborhood, fewer beer/budget walk-ins`, source_url: n.url, scraped_at: now });
    signals.push({ category: "other", score: 0.4, reason: `NYU ${when}: faculty and parent gifting peaks the week before`, source_url: n.url, scraped_at: now });
  } else signals.push({ category: "other", score: 0.2, reason: `NYU calendar: ${n.snippet}`, source_url: n.url, scraped_at: now });
}

const errs = validateAll("TrendSignal", signals);
if (errs.length) throw new Error("TrendSignal validation failed:\n" + errs.slice(0, 5).join("\n"));
if (!signals.length) {
  await progress.done("no pages fetched; kept previous trend_signals.json");
} else {
  // keep competitor signals (scrape-competitors.mjs owns those), replace the web-trend ones
  let prev = [];
  try { prev = (await load("trend_signals.json")).filter((t) => t.source === "competitor"); } catch {}
  await writeFile(new URL("trend_signals.json", DATA), JSON.stringify([...signals.map((s) => ({ ...s, source: "web" })), ...prev], null, 2) + "\n");
  await writeFile(new URL("trend_sources.json", DATA), JSON.stringify({ scraped_at: now, pages: docs.map(({ text, ...d }) => ({ ...d, chars: text.length })) }, null, 1) + "\n");
  await progress.done(`${signals.length} trend signals from ${docs.length} pages`);
}
for (const s of signals) console.log(s.score.toFixed(2).padStart(5), s.category.padEnd(10), s.sku || "", "|", s.reason);
