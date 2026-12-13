// How well something fits the store, from its profile (read off its website at onboarding).
//   fitOf(profile, text|region) -> { score 0..1, level: "fits"|"some"|"off", region, reason }
//   shopSimilarity(profile)     -> [{ store, similarity 0..1, top: [regions] }] for the nearby shops we scrape
// Competitor sell-through only means something for this store when the region/style is one it carries,
// and a shop with a similar shelf is a better signal than a broad one.
import competitorFile from "../../data/competitor_products.json" with { type: "json" };
import { regionOf } from "../regions.js";
import { ISLAND_RE, toAppRegions } from "../store-profile.js";

// Sub-regions that belong to a bigger region the shop may list instead
const PARENT = { Chablis: "Burgundy", Beaujolais: "Burgundy" };

const competitorProducts = Array.isArray(competitorFile) ? competitorFile : competitorFile.products || [];
const FITS = 0.25;
const OFF = 0.04;

export function fitOf(profile, textOrRegion) {
  if (!profile?.app_regions || !textOrRegion) return null;
  const shares = profile.app_regions;
  const max = Math.max(...Object.values(shares), 0.0001);
  const region = shares[textOrRegion] != null ? textOrRegion : regionOf(textOrRegion);
  const special = profile.specialties?.includes(region);
  const island = profile.island && ISLAND_RE.test(textOrRegion);
  // A region the shop gives its own section to counts as carried, even without a facet count
  const listed = new Set((profile.sections || []).flatMap((s) => toAppRegions(s)));
  let share = shares[region] || 0;
  if (!share && PARENT[region]) share = (shares[PARENT[region]] || 0) * 0.8;
  if (!share && listed.has(region)) share = max * 0.3;
  let score = region ? share / max : 0;
  if (special || island) score = Math.max(score, 0.9);
  if (!region && !island) return { score: 0, level: null, region: null, reason: null };
  const n = profile.app_region_counts?.[region];
  const reason = special ? `${region} is one of your specialties`
    : island ? "Island wine, one of your specialties"
    : n ? `${region}: about ${n} wines in your shop`
    : listed.has(region) ? `You have a ${region} section`
    : PARENT[region] && shares[PARENT[region]] ? `Part of ${PARENT[region]}, which you carry`
    : `${region} isn't something you carry much`;
  return { score: Math.round(score * 100) / 100, level: score >= FITS ? "fits" : score <= OFF ? "off" : "some", region, reason };
}

function vector(names) {
  const v = {};
  for (const n of names) { const r = regionOf(n); if (r) v[r] = (v[r] || 0) + 1; }
  return v;
}
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const x = a[k] || 0, y = b[k] || 0; dot += x * y; na += x * x; nb += y * y; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

let simCache = { key: null, v: null };
/** Nearby shops ranked by how much their shelf looks like this store's (region mix, cosine). */
export function shopSimilarity(profile) {
  if (!profile?.app_regions) return [];
  const key = profile.scraped_at || profile.url;
  if (simCache.key === key) return simCache.v;
  const byStore = new Map();
  for (const p of competitorProducts) byStore.set(p.store, [...(byStore.get(p.store) || []), p.name]);
  const v = [...byStore].filter(([, names]) => names.length >= 50).map(([store, names]) => {
    const vec = vector(names);
    const top = Object.entries(vec).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([r]) => r);
    return { store, similarity: Math.round(cosine(profile.app_regions, vec) * 100) / 100, products: names.length, top };
  }).sort((a, b) => b.similarity - a.similarity);
  simCache = { key, v };
  return v;
}
