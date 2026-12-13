// Landing page state: what "Find your shop" found, and what the map shows.
// phase: idle (map turns slowly over Manhattan) -> locating -> shop (zoom in) -> nearby (zoom out to 0.5 mi) ; done = map animation finished.
// The shop's website is handed to onboarding, which starts reading it straight away.
import { useSyncExternalStore } from "react";
import { nearbyFromFile } from "../../shared/manhattan-shops.js";

const PENDING = "cellar:pending-site";
const EMPTY = { phase: "idle", input: "", site: null, shop: null, nearby: null, caption: "", sample: false, done: false, restored: false };

let state = EMPTY;
const subs = new Set();

// Always starts fresh: empty search box, map turning over Manhattan. (Clear what older versions saved.)
try { localStorage.removeItem("cellar:shop-map"); } catch { /* storage blocked */ }

export function setMap(patch) {
  state = { ...state, ...patch, restored: patch.restored ?? false };
  subs.forEach((f) => f());
}

export const getMap = () => state;
export const resetMap = () => setMap({ ...EMPTY });

export function useShopMap() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getMap);
}

/** What the owner typed: a Google Maps link, a website, or (anything else) a street address. Mirrors netlify/server/locate.mjs. */
export const kindOf = (s) =>
  /(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(s) ? "maps" : /^\S+\.[a-z]{2,}(\/\S*)?$/i.test(s.trim()) ? "site" : "address";

// ---- hand-off to onboarding: the website to start reading as soon as step 1 opens ----
let pendingMem = null;
export function setPendingSite(url) {
  pendingMem = url || null;
  try { if (url) sessionStorage.setItem(PENDING, url); else sessionStorage.removeItem(PENDING); } catch { /* memory copy is enough */ }
}
export function peekPendingSite() {
  try { return sessionStorage.getItem(PENDING) || pendingMem; } catch { return pendingMem; }
}
export function takePendingSite() {
  const url = peekPendingSite();
  setPendingSite(null);
  return url;
}

// ---- nearby shops straight from the browser, for when the server's lookup can't answer ----
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
function miles(a, b) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}
export async function nearbyFromBrowser(shop, radiusMi = 0.5) {
  // Manhattan below 120th St: straight from the bundled file (data/manhattan_wine_shops.json), no network
  const onFile = nearbyFromFile(shop, radiusMi);
  if (onFile) return { radius_mi: radiusMi, shops: onFile.filter((s) => s.dist_mi > 0.025).map((s) => ({ ...s, insight: null })), source: "OpenStreetMap", sample: !!shop.sample };
  const q = `[out:json][timeout:15];nwr["shop"~"^(wine|alcohol)$"](around:${Math.round(radiusMi * 1609.34)},${shop.lat},${shop.lon});out center tags;`;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 15000);
  try {
    const j = await Promise.any(MIRRORS.map(async (u) => {
      const r = await fetch(u, { method: "POST", body: new URLSearchParams({ data: q }), signal: ac.signal });
      if (!r.ok) throw new Error(`overpass ${r.status}`);
      return r.json();
    }));
    const shops = (j.elements || []).map((e) => {
      const tg = e.tags || {};
      const s = { name: tg.name || "Wine & liquor shop", lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon,
        address: [tg["addr:housenumber"], tg["addr:street"]].filter(Boolean).join(" ") || null, website: tg.website || null, insight: null };
      return { ...s, dist_mi: Math.round(miles(shop, s) * 100) / 100 };
    }).filter((s) => Number.isFinite(s.lat) && s.dist_mi > 0.025 && s.dist_mi <= radiusMi).sort((a, b) => a.dist_mi - b.dist_mi);
    return { radius_mi: radiusMi, shops, source: "OpenStreetMap", sample: !!shop.sample };
  } finally {
    clearTimeout(t);
    ac.abort();
  }
}
