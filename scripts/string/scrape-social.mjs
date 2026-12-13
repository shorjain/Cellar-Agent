// Social buzz (String): this week's top posts on wine subreddits. Each post is a citeable headline with a link.
// We tag posts that name a region/grape, so the feed can say "Etna is getting talked about" with the threads as proof.
//   node --env-file-if-exists=.env scripts/string/scrape-social.mjs
// -> data/social_buzz.json { scraped_at, posts:[{sub, title, url, regions[]}], regions:[{region, posts}] }
import { writeFile } from "node:fs/promises";
import { fetchMarkdown } from "../../shared/string-client.js";
import { regionsIn } from "../../shared/regions.js";

const SUBS = [
  ["wine", "https://www.reddit.com/r/wine/top/?t=week"],
  ["wine", "https://www.reddit.com/r/wine/hot/"],
  ["naturalwine", "https://www.reddit.com/r/naturalwine/top/?t=week"],
  ["Champagne", "https://www.reddit.com/r/Champagne/top/?t=week"],
  ["whiskey", "https://www.reddit.com/r/whiskey/top/?t=week"],
];
const posts = new Map();
for (const [sub, url] of SUBS) {
  try {
    const { text } = await fetchMarkdown(url);
    const re = new RegExp(`\\[([^\\]]{12,220})\\]\\((https://www\\.reddit\\.com/r/${sub}/comments/[^)\\s]+)\\)`, "gi");
    let n = 0;
    for (const m of text.matchAll(re)) {
      const title = m[1].replace(/\s+/g, " ").trim(), link = m[2].split("?")[0];
      if (posts.has(link) || /^(image|video|gallery|\d+ comments?)/i.test(title)) continue;
      posts.set(link, { sub: `r/${sub}`, title, url: link, regions: regionsIn(title) });
      n++;
    }
    console.log(`r/${sub} ${url.includes("hot") ? "hot" : "top"}: ${n} posts (${text.length} chars)`);
  } catch (e) { console.log(`r/${sub}: ${e.message.slice(0, 100)}`); }
}
const list = [...posts.values()];
const byRegion = new Map();
for (const p of list) for (const r of p.regions) byRegion.set(r, [...(byRegion.get(r) || []), p.url]);
const regions = [...byRegion].map(([region, urls]) => ({ region, posts: urls.length })).sort((a, b) => b.posts - a.posts);
if (list.length) await writeFile(new URL("../../data/social_buzz.json", import.meta.url), JSON.stringify({ scraped_at: new Date().toISOString(), posts: list, regions }, null, 1) + "\n");
console.log(list.length, "posts;", regions.slice(0, 10).map((r) => `${r.region}:${r.posts}`).join(" "));
for (const p of list.slice(0, 30)) console.log(" ", p.sub, "|", p.title, p.regions.length ? `[${p.regions}]` : "");
