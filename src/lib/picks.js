// Next Pour: the suggested order, bottle by bottle, tied to the trends that back it.
// Each pick gets plain reasons (seasonal / a page that mentions it / selling nearby / running out) and the ids of
// the trends it belongs to, so the web can draw the lines and the cards can show the citations.
import { regionOf } from "../../shared/regions.js";
import products from "../../data/products.json";
import previews from "../../data/source_previews.json";
import photos from "../../data/bottle-images.json";

const catBySku = new Map(products.map((p) => [p.sku, p.category]));
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const photoBy = new Map(photos.flatMap((p) => [p.name, ...(p.aliases || [])].map((n) => [norm(n), p.image])));
export const photoOf = (name) => photoBy.get(norm(name)) || null;

/** wine_red | wine_white | rose | sparkling | spirits | aperitif, from the catalog or the name. */
export function categoryOf(name, sku) {
  const c = catBySku.get(sku);
  if (c) return c;
  if (/champagne|brut|sparkling|prosecco|cava|cr[ée]mant|lambrusco|p[ée]t[- ]nat/i.test(name)) return "sparkling";
  if (/ros[ée]\b/i.test(name)) return "rose";
  if (/whisk|bourbon|scotch|tequila|mezcal|gin\b|vodka|\brum\b|cognac|armagnac|\d+ ?year|lagavulin|macallan/i.test(name)) return "spirits";
  if (/aperol|campari|aperitiv|vermouth|americano|amaro|bitter/i.test(name)) return "aperitif";
  if (/blanc|chablis|riesling|sancerre|chardonnay|sauvignon blanc|albari|gr[üu]ner|meursault|puligny|white|bianco|vitovska/i.test(name)) return "wine_white";
  return "wine_red";
}
export const CAT_COLOR = { wine_red: "#7a1630", wine_white: "#d9b44a", rose: "#e78aa0", sparkling: "#c9a227", spirits: "#9a5b1e", aperitif: "#e2572b", beer: "#c58b2a", other: "#6f5d52" };

const PRESS_FOR = { sparkling: "press-sparkling", spirits: null, aperitif: "press-aperitivo" };
const AGAVE = /tequila|mezcal|agave/i;
const weekday = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

/** A trend made from the owner's own sales: last year's same weeks. Shown in the web like any other trend. */
export function seasonalTrend(lines) {
  const up = lines.filter((l) => l.why?.pace === "up" && l.why.ratio);
  if (!up.length) return null;
  const ratio = up.reduce((s, l) => s + l.why.ratio, 0) / up.length;
  return {
    id: "you-seasonal", kind: "you", name: "Your holiday rush", direction: "up",
    stat: `${ratio.toFixed(1)}×`, statLabel: "these weeks last year",
    advice: { verb: "Seasonal", text: `These weeks sold ${ratio.toFixed(1)}× your normal pace last year, so ${up.length} bottles are stocked up for it.` },
    sources: [{ publisher: "You", title: "Your sales file", quote: "Same weeks last year vs your recent pace, bottle by bottle" }],
    evidence: [], you: {},
  };
}

/** Picks (lines with cases > 0 first, removed ones kept so they can be added back) with reasons + trend ids. */
export function picksFrom(order, trends = []) {
  const lines = order?.payload?.lines || [];
  const ids = new Set(trends.map((t) => t.id));
  return lines.map((l) => {
    const cat = categoryOf(l.name, l.sku);
    const region = regionOf(l.name);
    const trendIds = [];
    if (region && ids.has(`region-${region}`)) trendIds.push(`region-${region}`);
    const press = AGAVE.test(l.name) ? "press-agave" : PRESS_FOR[cat];
    if (press && ids.has(press)) trendIds.push(press);
    if (l.why?.pace === "up" && ids.has("you-seasonal")) trendIds.push("you-seasonal");

    const reasons = [];
    if (l.why?.pace === "up" && l.why.ratio) reasons.push({ kind: "seasonal", text: `Seasonal: sold ${l.why.ratio.toFixed(1)}× more these weeks last year` });
    if (l.why?.pace === "new" && l.why.new) reasons.push({ kind: "nearby", text: `New pick: selling at ${l.why.new.store}`, url: l.why.new.url });
    for (const t of l.why?.trend || []) reasons.push({ kind: "mention", text: t.reason, url: t.source_url });
    for (const id of trendIds.filter((x) => x !== "you-seasonal")) {
      const t = trends.find((x) => x.id === id);
      if (t) reasons.push({ kind: "trend", text: `${t.name}: ${t.stat} ${t.statLabel}`, trend: t });
    }
    if (l.runs_out) reasons.push({ kind: "stock", text: `Runs out ${weekday(l.runs_out)} at your pace (${l.stock ?? 0} left)` });
    if (!reasons.length) reasons.push({ kind: "stock", text: "Steady seller, topping up to your usual level" });
    return { ...l, cat, region, trendIds, reasons, photo: photoOf(l.name) || previewOf(l.why?.new?.url)?.image || null };
  });
}

/** How much the web should weigh a trend: sources, how many bottles it backs, how strong the signal is. */
export function trendScore(t, picks) {
  const backs = picks.filter((p) => p.cases > 0 && p.trendIds.includes(t.id)).length;
  const pct = Number(String(t.stat).match(/[\d.]+/)?.[0] || 0);
  return t.sources.length + backs * 2 + Math.min(10, pct / 10);
}

/** The saved String preview for a cited page, if we have one. */
export const previewOf = (url) => (url && previews.previews?.[url]) || null;
