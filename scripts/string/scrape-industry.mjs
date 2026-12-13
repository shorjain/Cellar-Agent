// Wine-industry trend scraper (String). For each trend theme: search the trade press, fetch each article,
// and keep the sentences that back the theme (quotes with numbers first). A theme is kept only when at
// least 2 different publishers back it; its direction (up/down) comes from those sentences, not from us.
//   node --env-file-if-exists=.env scripts/string/scrape-industry.mjs
// -> data/industry_trends.json { scraped_at, trends: [{id, title, category, direction, score, sources:[{title, publisher, url, quote, direction}]}] }
import { readFile, writeFile } from "node:fs/promises";
import { search, fetchMarkdown, hostOf } from "../../shared/string-client.js";
import { createProgress } from "./progress.mjs";

const OUT = new URL("../../data/industry_trends.json", import.meta.url);
const progress = createProgress({ run: "industry_trends" });

export const THEMES = [
  { id: "no_low", title: "Non-alcoholic wine", category: "other", queries: ["non-alcoholic wine sales growth 2026", "no and low alcohol wine trend 2026 retailers"], kw: /non-alcoholic|alcohol-free|no\/low|no- and low|low-alcohol|zero-proof|dealcoholi[sz]ed|\bN\/A\b/i },
  { id: "sparkling", title: "Sparkling & Champagne", category: "sparkling", queries: ["sparkling wine sales 2026 US", "Champagne sales 2026 holiday season"], kw: /sparkling|champagne|prosecco|\bcava\b|cr[ée]mant/i },
  { id: "light_red", title: "Chilled & light reds", category: "wine_red", queries: ["chilled red wine trend 2026", "light red wine Gamay Beaujolais trend 2026"], kw: /chill(ed|able)? reds?|light(er)?[- ]bodied reds?|\bgamay\b|beaujolais|lighter reds?|light reds?/i },
  { id: "red", title: "Red wine", category: "wine_red", queries: ["red wine sales decline 2026", "US wine sales 2026 red wine"], kw: /\bred wines?\b|\breds\b/i },
  { id: "white", title: "White wine", category: "wine_white", queries: ["white wine sales growth 2026", "sauvignon blanc sales 2026 US"], kw: /white wines?|\bwhites\b|sauvignon blanc|chardonnay|pinot grigio/i },
  { id: "rose", title: "Rosé", category: "rose", queries: ["rosé wine sales 2026"], kw: /ros[ée] wines?|\bros[ée]s?\b(?! (to|by|from|\d))/i },
  { id: "tariffs", title: "Tariffs on European wine", category: "other", queries: ["wine tariffs 2026 European imports retailers", "EU wine tariff 2026 importers prices wine-searcher"], kw: /tariff[^.]{0,120}\bwines?\b|\bwines?\b[^.]{0,120}tariff/i },
  { id: "vintage", title: "2025 harvest & vintage", category: "other", queries: ["2025 vintage report Burgundy harvest yields", "2025 harvest Europe wine production smallest", "Champagne 2025 harvest yields"], kw: /(2025|this year'?s?) (vintage|harvest|crop)|(vintage|harvest|crop|yields?) (in |of )?2025/i },
  { id: "social", title: "Wine on social media", category: "other", queries: ["viral wine trend TikTok 2026", "wine trend Gen Z social media 2026"], kw: /tiktok|instagram|viral|social media|influencer/i },
  { id: "agave", title: "Tequila & mezcal", category: "spirits", queries: ["tequila sales 2026 trend", "mezcal agave spirits growth 2026"], kw: /tequila|mezcal|agave/i },
  { id: "aperitivo", title: "Spritz & aperitivo", category: "aperitif", queries: ["aperitivo spritz trend 2026", "amaro aperitif sales growth 2026"], kw: /spritz|aperitivo|aperitif|amaro|aperol|campari/i },
];
const UP = /\b(leapt|leap|boom|grow|grew|growth|growing|rise|rising|risen|surg|increas|gain|boom|jump|soar|climb|popular|demand|up \d|up by|higher|outpac|expand)/i;
const DOWN = /\b(declin|fall|fell|falling|drop|slump|decreas|shrink|lost|losing|weak|slow|down \d|down by|lower|plunge|slid|struggl|hit by|hurt)/i;
const TRUSTED = /vinepair|sevenfifty|winespectator|wine-searcher|decanter|wineenthusiast|punchdrink|nytimes|thedrinksbusiness|drinks-intel|thespiritsbusiness|theiwsr|iwsr|forbes|bevnet|winebusiness|robbreport|reuters|bloomberg|apnews|\bap\.org|eater|theguardian|winemag|jancisrobinson|wsj|ft\.com|cnbc|nielsen|bevindustry|shanken|wineindustryadvisor|vinetur|liv-ex|food ?& ?wine|foodandwine|grubstreet|timeout/i;
const SKIP = /marketreportsworld|dataintelo|persistencemarketresearch|deere\.com|wisevoter|smokesignals|sommandsomm|trip-my-france|marketresearch|researchnester|businessresearchinsights|cognitivemarketresearch|futuremarketinsights|imarcgroup|expertmarketresearch|statista\.com\/outlook|accio|databridge|buywinesonline|financewire|tienda\.com|fiorawines|michaelpour|researchandmarkets|marketsandmarkets|alliedmarket|grandviewresearch|mordorintelligence|fortunebusinessinsights|globenewswire|prnewswire|openpr|linkedin|youtube|instagram|tiktok|facebook|pinterest|reddit|amazon\./i;

const clean = (s) => s.replace(/\s*\.{3,}|\s*…/g, ".").replace(/Read m(ore)?\.?$/i, "").replace(/\.\.$/, ".").replace(/\s+/g, " ").trim();
const OLD = /\b(19\d\d|20(0\d|1\d|2[0-3]))\b/;
const sentences = (text) =>
  text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_>`|]/g, " ").replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z"“])/).map((s) => s.trim()).filter((s) => s.length >= 50 && s.length <= 320 && !/cookie|subscribe|newsletter|sign up|privacy/i.test(s));

/** Best supporting sentence for a theme: mentions it, says which way, prefers a number. */
export function bestQuote(text, kw) {
  let best = null;
  for (const s of sentences(text)) {
    if (!kw.test(s)) continue;
    if (OLD.test(s) && !/\b202[56]\b/.test(s)) continue; // stale numbers
    if (/@type|mainEntity|\\n|[{}]|"headline"/.test(s)) continue; // JSON-LD / markup
    if (/›|Share Share|Cover Photo|Hi there|Skip to|Add as preferred|Discover AI|Read Share|Favorites|cookies|\bmenu\b/i.test(s)) continue; // page chrome
    if ((s.match(/\b[A-Z][a-z]+\b/g) || []).length > s.split(" ").length * 0.6) continue; // nav-like run of Capitalized Words
    const up = UP.test(s), down = DOWN.test(s);
    const score = (/\d/.test(s) ? 2 : 0) + (/%/.test(s) ? 2 : 0) + (up !== down ? 3 : 0) - s.length / 400;
    if (!best || score > best.score) best = { quote: clean(s), direction: up && !down ? "up" : down && !up ? "down" : "mixed", score };
  }
  return best && best.score >= 3 ? best : null;
}

async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // 1. search
  const hits = [];
  await pool(THEMES.flatMap((t) => t.queries.map((q) => ({ t, q }))), 4, async ({ t, q }) => {
    progress.emit({ status: "visiting", site: "google (via String search)", item: q, via: "string_search" });
    try {
      const res = await search(q);
      for (const r of res.filter((r) => r.url && !SKIP.test(`${r.displayUrl} ${r.title}`)).slice(0, 5)) hits.push({ t, title: r.title, snippet: r.snippet || "", url: r.url, host: (r.displayUrl || "").split(" ")[0] });
    } catch (e) { progress.emit({ status: "error", site: "string search", item: q, note: e.message.slice(0, 100) }); }
  });
  // 2. fetch each article once
  const pages = new Map();
  for (const h of hits) if (!pages.has(h.url)) pages.set(h.url, h);
  const docs = new Map();
  await pool([...pages.values()], 6, async (h) => {
    try {
      const r = await fetchMarkdown(h.url);
      const finalUrl = /usestring\.ai/.test(r.finalUrl) ? null : r.finalUrl;
      if (!finalUrl || SKIP.test(finalUrl)) return;
      docs.set(h.url, { text: `${h.snippet}. ${r.text}`, url: finalUrl });
      progress.emit({ status: "found", site: hostOf(finalUrl), item: h.title });
    } catch (e) { progress.emit({ status: "error", site: h.host, item: h.title, note: e.message.slice(0, 100) }); }
  });
  // 3. themes with >= 2 publishers behind them
  const trends = [];
  for (const t of THEMES) {
    const seen = new Set(), sources = [];
    for (const h of hits.filter((x) => x.t === t)) {
      const d = docs.get(h.url);
      if (!d) continue;
      const publisher = hostOf(d.url).replace(/^www\./, "");
      if (seen.has(publisher)) continue;
      const q = bestQuote(d.text, t.kw);
      if (!q) continue;
      seen.add(publisher);
      q.trusted = TRUSTED.test(publisher);
      sources.push({ trusted: q.trusted, title: h.title.replace(/\s*[|–-]\s*[^|–-]*$/, "").trim() || h.title, publisher, url: d.url, quote: q.quote, direction: q.direction });
    }
    if (sources.length < 2 || !sources.some((s) => s.trusted)) continue; // at least one recognised trade/news outlet
    const up = sources.filter((s) => s.direction === "up").length, down = sources.filter((s) => s.direction === "down").length;
    const score = Math.round(((up - down) / sources.length) * 100) / 100;
    sources.sort((a, b) => b.trusted - a.trusted || (b.direction !== "mixed") - (a.direction !== "mixed") || /%/.test(b.quote) - /%/.test(a.quote));
    trends.push({ id: t.id, title: t.title, category: t.category, direction: score > 0.15 ? "up" : score < -0.15 ? "down" : "mixed", score, sources: sources.slice(0, 5) });
  }
  trends.sort((a, b) => Math.abs(b.score) * b.sources.length - Math.abs(a.score) * a.sources.length);
  const now = new Date().toISOString();
  // search results vary run to run: merge with what earlier runs found (per theme, one source per publisher)
  let prev = [];
  try { prev = JSON.parse(await readFile(OUT, "utf8")).trends || []; } catch {}
  for (const p of prev) {
    const cur = trends.find((t) => t.id === p.id);
    if (!cur) { trends.push(p); continue; }
    const have = new Set(cur.sources.map((s) => s.publisher));
    cur.sources.push(...p.sources.filter((s) => !have.has(s.publisher)));
    cur.sources.sort((a, b) => b.trusted - a.trusted || (b.direction !== "mixed") - (a.direction !== "mixed") || /%/.test(b.quote) - /%/.test(a.quote));
    cur.sources = cur.sources.slice(0, 6);
    const up = cur.sources.filter((s) => s.direction === "up").length, down = cur.sources.filter((s) => s.direction === "down").length;
    cur.score = Math.round(((up - down) / cur.sources.length) * 100) / 100;
    cur.direction = cur.score > 0.15 ? "up" : cur.score < -0.15 ? "down" : "mixed";
  }
  for (const t of trends) t.sources = t.sources.filter((s) => !/@type|mainEntity|[{}]/.test(s.quote));
  trends.sort((a, b) => Math.abs(b.score) * b.sources.length - Math.abs(a.score) * a.sources.length);
  if (trends.length) await writeFile(OUT, JSON.stringify({ scraped_at: now, trends }, null, 1) + "\n");
  await progress.done(`${trends.length} industry trends from ${docs.size} articles`);
  for (const t of trends) {
    console.log(`\n${t.direction.padEnd(5)} ${t.score.toFixed(2)} ${t.title} (${t.sources.length})`);
    for (const s of t.sources) console.log(`   [${s.direction}] ${s.publisher}: ${s.quote.slice(0, 150)}`);
  }
}
