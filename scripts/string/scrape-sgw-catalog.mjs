// Real bottles from Some Good Wine (somegoodwine.com, CityHive), so the sample catalog can show the shop's own
// shelf: name, shelf price, size, category and product photo. Reads the shop's sitemap, samples product pages
// (seeded, so re-runs pick the same bottles) and stops once each category has enough candidates.
// Fetches go through String (raw HTML); pages are cached in data/cache/sgw/ so re-runs cost nothing.
//   node --env-file-if-exists=.env scripts/string/scrape-sgw-catalog.mjs [--max 900] [--concurrency 3]
// -> data/sgw_products.json  [{ url, name, price, size, vintage, category, crumbs, image }]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { hasKey } from "../../shared/string-client.js";
import { createProgress } from "./progress.mjs";

const DATA = new URL("../../data/", import.meta.url);
const CACHE = new URL("cache/sgw/", DATA);
const BASE = "https://somegoodwine.com";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MAX = Number(arg("--max", 900));
const CONC = Number(arg("--concurrency", 3));
// candidates per category: ~1.6x the sample catalog's slots so prices can be matched closely
const WANT = { wine_red: 130, wine_white: 130, rose: 55, sparkling: 50 }; // wine only (white includes ~25 orange)
const ORANGE_WANT = 25;
// CityHive's stock "NO IMAGE" bottles (same bytes behind different URLs): products showing one have no real photo
const PLACEHOLDERS = new Set(["12847c21c71c30f526b089d0e1030ef1", "16367c00529fe51429916e2d40cde33d", "3d145a99da82b1f897c86c9c4281e93f",
  "3e5cc36f955871e071293889bba2a1ef", "9fbf0c245bf5ce038a674593b7a7047f", "e0b2e20ec9ce942b7f100da98463981c"]);
const seenPhotos = new Map(); // md5 -> count, to catch placeholders not in the list

/** md5 of the product photo (fetched straight from the shop's image CDN, cached), or null if it can't be read. */
async function photoHash(url) {
  const file = new URL("img_" + createHash("md5").update(url).digest("hex") + ".bin", CACHE);
  let buf;
  try { buf = await readFile(file); } catch {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) return null;
    buf = Buffer.from(await r.arrayBuffer());
    await writeFile(file, buf);
  }
  return createHash("md5").update(buf).digest("hex");
}
const progress = createProgress({ run: "sgw-catalog" });

async function fetchHtml(url) {
  const key = url.replace(/[^a-z0-9]+/gi, "_").slice(-150) + ".html";
  try { return await readFile(new URL(key, CACHE), "utf8"); } catch { /* not cached */ }
  let html;
  if (hasKey()) {
    const r = await fetch("https://request.usestring.ai/v1/fetch", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.STRING_API_KEY}` },
      body: JSON.stringify({ url, format: "raw" }),
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok) throw new Error(`String ${r.status}: ${(await r.text()).slice(0, 120)}`);
    html = await r.text();
  } else {
    const r = await fetch(url, { headers: { "user-agent": "CellarAgent/0.1 (catalog sample)" }, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`${r.status}`);
    html = await r.text();
  }
  await writeFile(new URL(key, CACHE), html);
  return html;
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&eacute;/g, "é").replace(/\s+/g, " ").trim();

/** Category from the page's breadcrumb trail (Wine > Blend > Red, Spirits > Bourbon, ...). */
export function categoryOf(crumbs, name) {
  const c = crumbs.map((x) => x.toLowerCase());
  const has = (re) => c.some((x) => re.test(x));
  const n = name.toLowerCase();
  if (has(/^beer|^cider/) || /\bcider\b/.test(n)) return "beer";
  if (has(/aperitif|vermouth|amaro|bitter|digestif/) || /\b(vermouth|aperol|campari|amaro|lillet|suze|cynar|fernet|aperitivo)\b/.test(n)) return "aperitif";
  if (c[0] === "spirits" || has(/whiskey|whisky|bourbon|scotch|tequila|mezcal|gin|vodka|rum|cognac|brandy|armagnac|calvados/)) return "spirits";
  if (c[0] !== "wine") return null;
  if (has(/port|sherry|madeira|dessert|sake|bag|box/)) return null; // not in the sample's categories
  if (has(/orange|skin/)) return "wine_white"; // orange / skin-contact: a white wine style (style: "orange")
  if (has(/sparkling|champagne|cremant|prosecco|cava|pet/) || /\b(champagne|cremant|crémant|prosecco|cava|brut|pet[- ]nat)\b/.test(n)) return "sparkling";
  if (has(/^ros/)) return "rose";
  if (has(/^white/)) return "wine_white";
  if (has(/^red|chillable/)) return "wine_red";
  return null;
}

export function parseProduct(html, url) {
  const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
  const product = ld.find((d) => d["@type"] === "Product");
  const crumbs = (ld.find((d) => d["@type"] === "BreadcrumbList")?.itemListElement || []).map((e) => decode(e.item?.name || "")).slice(1, -1);
  const grid = html.slice(html.indexOf('class="sg-pdp__grid"'));
  const name = decode(grid.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, "") || product?.name || "");
  const price = Number(grid.match(/\$(\d{1,4}(?:\.\d{2})?)/)?.[1]);
  let image = product?.image;
  if (Array.isArray(image)) image = image[0];
  if (typeof image === "object") image = image?.url;
  if (!image) image = html.match(/https:\/\/cityhive-prod[a-z-]*-cdn\.cityhive\.net\/product_details\/[^"'\s]+primary_image\/[^"'\s]+/)?.[0];
  // size: the meta line under the title ("750 ml · 2023"), or the name ("375ml Campari"); none shown = 750 ml
  const info = html.slice(html.indexOf('class="sg-pdp__info'), html.indexOf('class="sg-pdp__desc'));
  const meta = decode(info.match(/class="sg-card__meta">([\s\S]*?)<\/p>/)?.[1] || "");
  const size = ((meta + " " + name).match(/\b(\d{2,4}\s?ml|\d(?:\.\d+)?\s?l)\b/i)?.[1] || "750 ml").toLowerCase();
  const vintage = name.match(/\b(19|20)\d{2}\b/)?.[0] || null;
  if (!name || !(price > 0) || !image) return null;
  const category = categoryOf(crumbs, name);
  const style = crumbs.some((c) => /orange|skin/i.test(c)) ? "orange" : category === "wine_red" && crumbs.some((c) => /chill/i.test(c)) ? "chillable" : null;
  return { url, name, price, size, vintage, category, style, crumbs, image: decode(image).replace(/\/(thumbnail|large|original)\.png/, "/medium.png") };
}

// small seeded shuffle so the same bottles come back on every run
function shuffle(a, seed = 20261213) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  const sitemap = await fetchHtml(`${BASE}/googlesitemapxml.xml`);
  const all = [...sitemap.matchAll(/<loc>([^<]+\/shop\/product\/[^<]+)<\/loc>/g)].map((m) => decode(m[1]));
  // one URL per product family (vintages of the same wine share a slug after the year)
  const seen = new Set();
  const urls = shuffle(all.filter((u) => {
    const fam = u.split("/shop/product/")[1].split("/")[0].replace(/^(19|20)\d{2}-|^nv-/, "").replace(/^\d+ml-/, "");
    if (seen.has(fam)) return false;
    seen.add(fam);
    return !/gift-card|gift-box|gift-bag|tote|glass|opener|corkscrew/.test(u);
  }));
  // categories the shop carries little of (rosé in winter, beer) are found faster by name: look at those first
  const SCARCE = /ros[eé]|rosato|rosado|tavel|clairet|bandol|orange|skin-contact|macerat|amber|brut|cremant|champagne|prosecco|cava|pet-nat/;
  urls.sort((a, b) => SCARCE.test(b.split("/shop/product/")[1]) - SCARCE.test(a.split("/shop/product/")[1]));
  progress.log?.(`sitemap: ${all.length} product URLs, ${urls.length} distinct wines/spirits`);
  console.log(`sitemap: ${all.length} product URLs, ${urls.length} distinct`);

  const got = Object.fromEntries(Object.keys(WANT).map((k) => [k, []]));
  const full = () => Object.entries(WANT).every(([k, n]) => got[k].length >= n);
  let tried = 0, failed = 0, placeholders = 0, i = 0;
  const worker = async () => {
    while (i < urls.length && tried < MAX && !full()) {
      const url = urls[i++];
      tried++;
      try {
        const p = parseProduct(await fetchHtml(url), url);
        if (!p?.category || !WANT[p.category]) continue;
        p.photo_md5 = await photoHash(p.image);
        seenPhotos.set(p.photo_md5, (seenPhotos.get(p.photo_md5) || 0) + 1);
        if (!p.photo_md5 || PLACEHOLDERS.has(p.photo_md5)) { placeholders++; continue; }
        const orange = got.wine_white.filter((x) => x.style === "orange").length;
        const room = p?.category && got[p.category] && (p.style === "orange" ? orange < ORANGE_WANT : got[p.category].length - (p.category === "wine_white" ? orange : 0) < WANT[p.category] - (p.category === "wine_white" ? ORANGE_WANT : 0));
        if (room && /^750/.test(p.size)) got[p.category].push(p);
      } catch (e) {
        failed++;
        if (failed <= 5) console.warn(`  ${url}: ${e.message}`);
      }
      if (tried % 50 === 0) console.log(`  ${tried} pages · ${Object.entries(got).map(([k, v]) => `${k} ${v.length}/${WANT[k]}`).join(" · ")}`);
    }
  };
  await Promise.all(Array.from({ length: CONC }, worker));
  // any other photo shared by 3+ different products is a placeholder too
  const rows = Object.values(got).flat().filter((p) => (seenPhotos.get(p.photo_md5) || 0) < 3);
  console.log(`skipped ${placeholders} products without a real photo`);
  await writeFile(new URL("sgw_products.json", DATA), JSON.stringify({ source: BASE, scraped_at: new Date().toISOString(), pages_read: tried, products: rows }, null, 1) + "\n");
  console.log(`sgw_products.json: ${rows.length} products from ${tried} pages (${failed} failed) · ${Object.entries(got).map(([k, v]) => `${k} ${v.length}`).join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
