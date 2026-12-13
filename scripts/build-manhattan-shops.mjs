// Every wine & liquor shop in Manhattan below 120th St, from OpenStreetMap, saved to data/manhattan_wine_shops.json.
// The landing page's "shops near you" zoom-out reads this file for any Manhattan location instead of asking
// Overpass live (slow, rate-limited). Elsewhere it still asks Overpass.
//
//   node scripts/build-manhattan-shops.mjs              fetch from Overpass mirrors, then build
//   node scripts/build-manhattan-shops.mjs raw.json     build from a saved Overpass response
//
// Overpass is asked for a box around Manhattan; the box also catches Hoboken, Brooklyn and Queens, so shops are kept
// only when they're inside a traced outline of Manhattan's shore (checked against the shops' own postcodes) and
// south of 120th St.
import { readFile, writeFile } from "node:fs/promises";
// the outline and the 120th St line live with the code that reads the file (it imports the current file; it's in git)
import { inManhattan, below120th } from "../shared/manhattan-shops.js";

const OUT = new URL("../data/manhattan_wine_shops.json", import.meta.url);
const MIRRORS = ["https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"];
const QUERY = '[out:json][timeout:60];nwr["shop"~"^(wine|alcohol)$"](40.698,-74.025,40.82,-73.905);out center tags;';

async function fetchRaw() {
  for (const u of MIRRORS) {
    try {
      const r = await fetch(u, { method: "POST", body: new URLSearchParams({ data: QUERY }), headers: { "user-agent": "CellarAgent/0.1 (+https://cellar-agent.netlify.app)" }, signal: AbortSignal.timeout(90000) });
      const j = await r.json();
      if (Array.isArray(j.elements)) { console.log(`fetched ${j.elements.length} from ${u}`); return j; }
    } catch (e) { console.warn(`${u}: ${e.message}`); }
  }
  throw new Error("no Overpass mirror answered");
}

const raw = process.argv[2] ? JSON.parse(await readFile(process.argv[2], "utf8")) : await fetchRaw();
const all = raw.elements.map((e) => {
  const t = e.tags || {};
  return {
    name: t.name || null, lat: e.lat ?? e.center?.lat, lon: e.lon ?? e.center?.lon,
    address: [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ") || null,
    postcode: t["addr:postcode"] || null, website: t.website || t["contact:website"] || null, kind: t.shop,
  };
}).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));

// the outline must agree with every postcode we have: Manhattan ZIPs are 100xx-102xx
let wrong = 0;
for (const s of all.filter((x) => /^\d{5}/.test(x.postcode || ""))) {
  const manhattan = /^10[0-2]/.test(s.postcode);
  if (manhattan !== inManhattan(s.lat, s.lon)) { wrong++; console.warn(`outline disagrees with postcode: ${s.name} ${s.postcode} ${s.lat},${s.lon}`); }
}
const shops = all
  .filter((s) => (s.postcode && /^\d{5}/.test(s.postcode) ? /^10[0-2]/.test(s.postcode) : inManhattan(s.lat, s.lon)) && below120th(s.lat, s.lon))
  .map(({ postcode, ...s }) => ({ ...s, name: s.name || "Wine & liquor shop", lat: Math.round(s.lat * 1e6) / 1e6, lon: Math.round(s.lon * 1e6) / 1e6 }))
  .sort((a, b) => a.lat - b.lat || a.lon - b.lon);

await writeFile(OUT, JSON.stringify({
  built_at: new Date().toISOString(), source: "OpenStreetMap (Overpass), shop=wine|alcohol", area: "Manhattan south of 120th St",
  bounds: { south: 40.698, west: -74.025, north: 40.82, east: -73.905 }, shops,
}, null, 1) + "\n");
console.log(`${all.length} in the box -> ${shops.length} in Manhattan below 120th St (${wrong} postcode disagreements)`);
