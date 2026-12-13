// Find the shop on the map, then the wine & liquor shops around it. No API keys: OpenStreetMap only.
// Input: a website, a Google Maps link (incl. maps.app.goo.gl short links) or a street address.
// locateShop(input, send) streams: "step" {text} -> "shop" {...} -> "nearby" {...}.
import insights from "../../data/competitor_insights.json" with { type: "json" };
import { nearbyFromFile, byWebsite } from "../../shared/manhattan-shops.js";

export const RADIUS_MI = 0.5;
const UA = "CellarAgent/0.1 (+https://cellar-agent.netlify.app)";
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://z.overpass-api.de/api/interpreter"];
// Demo fallback (the sample shop in data/settings.json): used only when the lookups can't run, and labeled sample.
const DEMO = { name: "Your shop (Sample data)", lat: 40.7308, lon: -73.9973, address: "Greenwich Village, New York" };

const MAPS_RE = /(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps)/i;
export const kindOf = (s) => (MAPS_RE.test(s) ? "maps" : /^\S+\.[a-z]{2,}(\/\S*)?$/i.test(s.trim()) ? "site" : "address");

async function get(url, opts = {}, ms = 9000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: opts.signal || ac.signal, headers: { "user-agent": UA, "accept-language": "en-US", ...(opts.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
}

const num = (s) => Number.parseFloat(s);
const okLatLon = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

/** Coordinates / place name out of any Google Maps URL (place pin beats viewport centre). */
export function parseMapsUrl(u) {
  let s = u;
  try { s = decodeURIComponent(u); } catch { /* keep raw */ }
  const name = s.match(/\/place\/([^/@?]+)/)?.[1]?.replace(/\+/g, " ").trim() || null;
  const pin = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (pin) return { lat: num(pin[1]), lon: num(pin[2]), name };
  const embed = s.match(/!2d(-?\d+\.\d+)!3d(-?\d+\.\d+)/); // embed iframes: lng first
  if (embed) return { lat: num(embed[2]), lon: num(embed[1]), name };
  const q = s.match(/[?&](?:q|query|ll|center|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (q) return { lat: num(q[1]), lon: num(q[2]), name };
  const at = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) return { lat: num(at[1]), lon: num(at[2]), name };
  const text = s.match(/[?&](?:q|query|destination)=([^&]+)/)?.[1]?.replace(/\+/g, " ");
  return { lat: null, lon: null, name: name || text || null };
}

/** Follow a short link's redirects by hand (we want the final URL, not the page). */
async function expand(url) {
  let cur = url;
  for (let i = 0; i < 6; i++) {
    const r = await get(cur, { redirect: "manual" });
    const loc = r.headers.get("location");
    if (!loc || r.status < 300 || r.status >= 400) return cur;
    cur = new URL(loc, cur).toString();
  }
  return cur;
}

async function geocode(q) {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.search = new URLSearchParams({ q, format: "jsonv2", limit: "1", countrycodes: "us", addressdetails: "0" });
  const r = await get(u);
  if (!r.ok) return null;
  const [hit] = await r.json();
  return hit ? { lat: num(hit.lat), lon: num(hit.lon), address: hit.display_name?.split(", ").slice(0, 4).join(", ") } : null;
}

const ADDRESS_RE = /\b\d{1,5}\s+(?:[A-Z0-9][\w.'-]*\s+){0,4}(?:Street|St\.?|Avenue|Ave\.?|Broadway|Bowery|Place|Pl\.?|Road|Rd\.?|Boulevard|Blvd\.?|Lane|Ln\.?|Drive|Dr\.?|Square|Sq\.?|Plaza)\b[,\s]+(?:[A-Za-z .'-]{2,30},?\s*)?(?:NY|New York)\s*,?\s*\d{5}\b/;

function walkLd(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((n) => walkLd(n, out)); return; }
  if (node.geo && !out.geo) {
    const lat = num(node.geo.latitude), lon = num(node.geo.longitude);
    if (okLatLon(lat, lon)) out.geo = { lat, lon };
  }
  if (node.address && !out.address) {
    const a = node.address;
    out.address = typeof a === "string" ? a : [a.streetAddress, a.addressLocality, a.addressRegion, a.postalCode].filter(Boolean).join(", ");
  }
  if (!out.name && typeof node.name === "string" && /Store|Shop|Business|Organization/i.test(String(node["@type"]))) out.name = node.name;
  for (const v of Object.values(node)) if (v && typeof v === "object") walkLd(v, out);
}

/** Where a shop's own website says it is: schema.org data, an embedded Google map, or an address in the text. */
async function fromWebsite(input, step) {
  const base = /^https?:\/\//i.test(input) ? input : `https://${input.trim()}`;
  const host = new URL(base).hostname.replace(/^www\./, "");
  step(`Looking for ${host}'s address`);
  let html = "";
  try { html = await (await get(base, {}, 8000)).text(); } catch { /* site unreachable: fall back to a name search */ }
  const ld = {};
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walkLd(JSON.parse(m[1].trim()), ld); } catch { /* bad JSON-LD */ }
  }
  const title = (html.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)/i)?.[1]
    || html.match(/<title[^>]*>([^<]+)/i)?.[1] || "").split(/\s[|–—-]\s/)[0].trim();
  const blocked = /attention required|just a moment|access denied|forbidden|captcha|cloudflare/i.test(title);
  const name = ld.name || (!blocked && title) || host;
  if (ld.geo) return { ...ld.geo, name, address: ld.address || null, website: base };
  for (const m of html.matchAll(/(?:href|src)=["']([^"']*(?:google\.[a-z.]+\/maps|maps\.google|goo\.gl\/maps|maps\.app\.goo\.gl)[^"']*)/gi)) {
    let link = m[1].replace(/&amp;/g, "&");
    if (/goo\.gl/.test(link)) { try { link = await expand(link); } catch { continue; } }
    const p = parseMapsUrl(link);
    if (okLatLon(p.lat, p.lon)) return { lat: p.lat, lon: p.lon, name, address: ld.address || null, website: base };
  }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
  const address = ld.address || text.match(ADDRESS_RE)?.[0] || null;
  if (address) {
    step(`Found ${address}`);
    const g = await geocode(address);
    if (g) return { ...g, name, address, website: base };
  }
  step(`Searching OpenStreetMap for ${host}`);
  try {
    const hit = await byWebsiteTag(host);
    if (hit && okLatLon(hit.lat, hit.lon)) return { ...hit, name: hit.name || name, website: base };
  } catch { /* mirrors busy */ }
  if (name === host) return null;
  step(`Searching the map for “${name}”`);
  const g = await geocode(`${name}, New York`);
  return g ? { ...g, name, website: base } : null;
}

async function fromMaps(input, step) {
  step("Opening your Google Maps link");
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (/goo\.gl/i.test(url)) url = await expand(url);
  const p = parseMapsUrl(url);
  if (okLatLon(p.lat, p.lon)) return { lat: p.lat, lon: p.lon, name: p.name || "Your shop" };
  if (p.name) {
    step(`Searching the map for “${p.name}”`);
    const g = await geocode(p.name);
    if (g) return { ...g, name: p.name };
  }
  return null;
}

async function fromAddress(input, step) {
  step(`Searching the map for “${input.trim()}”`);
  const g = await geocode(input.trim());
  return g ? { lat: g.lat, lon: g.lon, name: "Your shop", address: input.trim() } : null;
}

export function miles(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const key = (s) => (s || "").toLowerCase().replace(/&|\band\b|\bwines?\b|\bspirits?\b|\bliquors?\b|\bshop\b|\bstore\b|\bthe\b|[^a-z0-9]/g, "");

/** Run one Overpass query: mirrors raced (first good answer wins), one retry when they're all busy. */
async function overpass(q, ms = 11000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ms);
    try {
      const data = await Promise.any(OVERPASS.map(async (u) => {
        const r = await get(u, { method: "POST", body: new URLSearchParams({ data: q }), signal: ac.signal }, ms);
        if (!r.ok) throw new Error(`overpass ${r.status}`);
        const j = await r.json();
        if (!Array.isArray(j.elements)) throw new Error("overpass: no elements");
        return j;
      }));
      return data.elements;
    } catch (e) {
      if (attempt) throw e;
      await new Promise((r) => setTimeout(r, 1500));
    } finally {
      clearTimeout(t);
      ac.abort();
    }
  }
  return [];
}

/** Wine & liquor shops within the radius. */
const overpassNearby = (lat, lon, radiusMi) =>
  overpass(`[out:json][timeout:20];nwr["shop"~"^(wine|alcohol)$"](around:${Math.round(radiusMi * 1609.34)},${lat},${lon});out center tags;`);

/** A wine shop in NYC whose OpenStreetMap entry lists this website (for sites that block plain fetches). */
async function byWebsiteTag(host) {
  const known = byWebsite(host); // Manhattan shops are already on file
  if (known) return { lat: known.lat, lon: known.lon, name: known.name, address: known.address };
  const re = host.replace(/^www\./, "").replace(/[.*+?^${}()|[\]\\]/g, "\\\\$&");
  const els = await overpass(`[out:json][timeout:15];nwr["shop"~"^(wine|alcohol)$"]["website"~"${re}",i](40.49,-74.26,40.92,-73.70);out center tags 1;`, 15000);
  const e = els[0];
  if (!e) return null;
  const t = e.tags || {};
  return { lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon, name: t.name, address: [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ") || null };
}

/** What we already scraped about a nearby shop (data/competitor_insights.json), as one short line. */
function insightFor(name) {
  const k = key(name);
  if (!k) return null;
  const s = Object.values(insights?.stores || {}).find((x) => { const xk = key(x.store); return xk && (xk === k || xk.includes(k) || k.includes(xk)); });
  if (!s) return null;
  const bits = [`${s.products?.toLocaleString("en-US")} wines online`];
  if (s.sold_out_pct) bits.push(`${s.sold_out_pct}% sold out`);
  if (s.on_sale) bits.push(`${s.on_sale} on sale`);
  return bits.join(" · ");
}

export async function nearbyShops(shop, radiusMi = RADIUS_MI) {
  // Manhattan below 120th St comes from the file (data/manhattan_wine_shops.json): instant, no Overpass wait.
  const onFile = nearbyFromFile(shop, radiusMi);
  const all = onFile ? onFile.map(({ dist_mi, ...s }) => s) : (await overpassNearby(shop.lat, shop.lon, radiusMi)).map((e) => {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    const address = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ") || null;
    return { name: t.name || "Wine & liquor shop", lat, lon, address, website: t.website || t["contact:website"] || null, kind: t.shop };
  }).filter((s) => okLatLon(s.lat, s.lon));
  // The owner's own shop is in OSM too: the same name, or a shop pin within ~40 m of theirs
  const own = all.find((s) => (key(s.name) && key(s.name) === key(shop.name)) || miles(s, shop) < 0.025);
  const shops = all.filter((s) => s !== own)
    .map((s) => ({ ...s, dist_mi: Math.round(miles(shop, s) * 100) / 100, insight: insightFor(s.name) }))
    .filter((s) => s.dist_mi <= radiusMi)
    .sort((a, b) => a.dist_mi - b.dist_mi)
    .slice(0, 30);
  return { own, shops };
}

/** The whole lookup, streamed. Falls back to the labeled demo location so the map always has something to show. */
export async function locateShop(input, send) {
  const step = (text) => send("step", { text });
  const kind = kindOf(input || "");
  let shop = null;
  try {
    shop = kind === "maps" ? await fromMaps(input, step) : kind === "site" ? await fromWebsite(input, step) : await fromAddress(input, step);
  } catch (e) {
    console.warn("[locate]", e.message);
  }
  const sample = !shop;
  if (sample) {
    step("Couldn't pin that down, so the map shows a sample location");
    shop = { ...DEMO };
  }
  send("shop", { ...shop, kind, sample });
  step(`Looking for wine shops within ${RADIUS_MI} mi`);
  try {
    const { own, shops } = await nearbyShops(shop);
    // OSM often knows the owner's website when the input was a Maps link or an address
    if (own && !sample && (!shop.website || shop.name === "Your shop")) {
      shop = { ...shop, name: shop.name === "Your shop" ? own.name : shop.name, website: shop.website || own.website || null, address: shop.address || own.address };
      send("shop", { ...shop, kind, sample });
    }
    send("nearby", { radius_mi: RADIUS_MI, shops, source: "OpenStreetMap", sample });
    step(`${shops.length} wine & liquor shop${shops.length === 1 ? "" : "s"} within ${RADIUS_MI} mi`);
  } catch (e) {
    console.warn("[locate] nearby", e.message);
    send("nearby", { radius_mi: RADIUS_MI, shops: [], source: null, sample, error: "Couldn't load nearby shops right now" });
  }
}
