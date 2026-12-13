// Fetch every page the app cites (trend sources, Reddit posts, the pages behind each suggested bottle) once with
// String and keep a small preview: title, image, an excerpt, and for Reddit the sub / author / votes.
// The app shows these as cards instead of bare links, and never calls the sites live.
//   npm run scrape:previews   -> data/source_previews.json   (keeps earlier previews; only fetches new URLs)
import { readFile, writeFile } from "node:fs/promises";
import { fetchMarkdown } from "../../shared/string-client.js";

const root = new URL("../../", import.meta.url).pathname;
const OUT = root + "data/source_previews.json";
const read = async (f) => JSON.parse(await readFile(root + f, "utf8").catch(() => "null"));

const market = await read("data/market_trends.json");
const order = await read("data/suggest_order.json");
const urls = new Set();
for (const t of market?.items || []) for (const s of t.sources || []) if (s.url) urls.add(s.url);
for (const l of order?.lines || []) for (const t of l.why?.trend || []) if (t.source_url) urls.add(t.source_url);

const prev = (await read("data/source_previews.json")) || { previews: {} };
const FORCE = process.argv.includes("--force"); // re-fetch everything (e.g. after changing the extraction)
const todo = [...urls].filter((u) => (FORCE || !prev.previews[u]) && /^https?:/.test(u));
console.log(`${urls.size} cited pages, ${todo.length} to fetch`);

const JUNK_IMG = /logo|icon|avatar|sprite|badge|pixel|1x1|spacer|emoji|favicon|\.svg|\.gif|gravatar|placeholder|banner-ad|tracking|crossword|games-assets|authors?\/|category|transparent|decal|silo|width=\d{1,2}&|w=\d{1,2}\b|BANG\.png/i;
const clean = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\]\([^)]*\)/g, "").replace(/<[^>]+>/g, "").replace(/[*_`#>\[\]]/g, "").replace(/\s+/g, " ").trim();
const BOILER = /cookie|subscribe|sign up|sign in|log in|newsletter|advertis|all rights reserved|free local delivery|we ship to|nothing to see here|ask me anything|paid program|share on|var |function\s*\(|=>|\{|\}|https?:\/\//i;
const words = (s) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) || []);

export function preview(url, md) {
  const lines = md.split("\n");
  const isReddit = /reddit\.com\/r\//.test(url);
  const heads = lines.filter((l) => /^#\s+/.test(l)).map((l) => clean(l));
  const title = (isReddit ? heads.find((h) => !/^reddit\b/i.test(h)) : heads[0]) || "";
  const imgs = [...md.matchAll(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g)].map((m) => ({ alt: m[1], src: m[2] })).filter((i) => !JUNK_IMG.test(i.src) && !JUNK_IMG.test(i.alt));
  const tw = words(title);
  const image = (imgs.find((i) => [...words(i.alt)].some((w) => tw.has(w))) || (isReddit ? imgs[0] : imgs.find((i) => /\.(jpe?g|png|webp)|format=|width=|w=\d{3}/i.test(i.src))))?.src || null;

  // excerpt: the first real paragraphs after the title (not menus, not link lists)
  const start = Math.max(0, lines.findIndex((l) => title && clean(l) === title));
  const paras = [];
  for (const l of lines.slice(start + 1)) {
    const t = clean(l);
    const linky = (l.match(/\]\(/g) || []).length;
    if (t.length < 60 || linky > 1 || /\]\(/.test(l) && t.length < 120 || /^[-*]\s/.test(l.trim()) || BOILER.test(t) || t === title || t.startsWith(title)) continue;
    paras.push(t);
    if (paras.join(" ").length > 320) break;
  }
  let excerpt = paras.join(" ");
  if (excerpt.length > 360) excerpt = excerpt.slice(0, 357).replace(/\s+\S*$/, "") + "…";

  const out = { url, title, image, excerpt, host: new URL(url).hostname.replace(/^www\./, ""), fetched_at: new Date().toISOString() };
  if (isReddit) {
    const i = lines.findIndex((l) => /^#\s+/.test(l) && clean(l) === title);
    const head = lines.slice(Math.max(0, i - 12), i).map(clean).filter(Boolean);
    out.reddit = {
      sub: url.match(/reddit\.com\/(r\/[^/]+)/)?.[1] || null,
      author: head.find((h) => /^u\//.test(h)) || null,
      age: head.find((h) => /\bago$/.test(h)) || null,
    };
    // body: text between the title and "Read more"/"Share"
    const body = [];
    for (const l of lines.slice(i + 1)) { if (/^(Read more|Share|Public)$/.test(l.trim())) break; const t = clean(l).replace(/^[-\s]+/, ""); if (t && !t.includes(title) && !/^r\/\w+$/.test(t)) body.push(t); }
    out.excerpt = body.join(" ").slice(0, 360) || excerpt;
  }
  return out;
}

let done = 0, failed = 0;
const queue = [...todo];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let u; (u = queue.shift()); ) {
    try {
      const { text } = await fetchMarkdown(u);
      if (process.env.PREVIEW_CACHE) await writeFile(`${process.env.PREVIEW_CACHE}/${encodeURIComponent(u).slice(0, 200)}.md`, text);
      prev.previews[u] = preview(u, text);
      done++;
    } catch (e) {
      failed++;
      console.warn("  skip", u.slice(0, 80), e.message.slice(0, 80));
    }
  }
}));
// A sentence that shows up on 3+ pages of the same site is the site's banner, not the page
const seen = {};
for (const p of Object.values(prev.previews)) if (p.excerpt) { const k = p.host + "|" + p.excerpt.slice(0, 50); seen[k] = (seen[k] || 0) + 1; }
for (const p of Object.values(prev.previews)) if (p.excerpt && seen[p.host + "|" + p.excerpt.slice(0, 50)] >= 3) p.excerpt = "";
prev.scraped_at = new Date().toISOString();
await writeFile(OUT, JSON.stringify(prev, null, 1) + "\n");
console.log(`saved ${done} new previews (${failed} failed) -> data/source_previews.json`);
