// Why the agent wants each item: structured, sourced reasons for the order card (no prose paragraph).
//   line.why = { pace: "up"|"usual"|"new", recent_per_day, last_year_per_day, ratio, trend: [{reason, source_url}], new?, sources: [] }
//   order.why_summary = { last_year_ratio, runs_out_within_week, new_count }
//   order.meta = { cutoff_time, arrives_first, arrives_last, bills_due_first, bills_due_last }
// "New for you" picks come from the real competitor scrape (String): a wine selling right now at a nearby store,
// carried by a distributor the store already buys from, in a category trending in NYC, from a brand the store
// doesn't stock. One case each, priced at the same retail -> wholesale estimate the price scraper uses.
import competitorFile from "../../data/competitor_products.json" with { type: "json" };
import suppliersMeta from "../../data/suppliers.json" with { type: "json" };
import { arrivalDate } from "./order.js";
import { addDays, daysBetween, r2 } from "./util.js";
import { lastYearWindow } from "./forecast.js";
import { fitOf, shopSimilarity } from "./fit.js";

const UP = 1.3; // last year's pace must beat the recent pace by 30% to earn the up arrow
const WHOLESALE_RATIO = 0.67; // same as scripts/string/parse.mjs
const MAX_NEW = 2;
const competitorProducts = Array.isArray(competitorFile) ? competitorFile : competitorFile.products || [];

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const brandOf = (name) => fold(name).split(/[,\s]+/).filter(Boolean)[0] || "";
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const slug = (s) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const ourSupplier = (dist) => {
  const first = fold(dist).split(/[\s[]+/)[0];
  return first ? suppliersMeta.find((s) => fold(s.supplier).split(" ")[0] === first) : null;
};
const cleanName = (name) => name.replace(/\s*\[[^\]]*\]\s*/g, " ").replace(/\s+/g, " ").trim();

function lineWhy(line, sku, signals) {
  const recent = sku?.per_day_last_8w ?? null;
  const ly = sku?.per_day_next_4w_last_year ?? null;
  const ratio = recent > 0 && ly != null ? r2(ly / recent) : null;
  const trend = signals.filter((t) => t.sku === line.sku && t.source_url).map((t) => ({ reason: t.reason, source_url: t.source_url, host: host(t.source_url) }));
  return {
    pace: ratio != null && ratio >= UP ? "up" : "usual",
    recent_per_day: recent, last_year_per_day: ly, ratio,
    trend,
    sources: ["Your sales file", ...(trend.length ? [`String · ${[...new Set(trend.map((t) => t.host))].join(", ")}`] : [])],
  };
}

function newPicks({ catalog, signals, today, nowMin, existing, profile }) {
  const brands = new Set(catalog.map((p) => brandOf(p.name)));
  const catScore = {};
  for (const t of signals) if (!t.sku) catScore[t.category] = Math.max(catScore[t.category] ?? -1, t.score);
  const recentCutoff = addDays(today, -7);
  const seen = new Set(existing);
  const sim = Object.fromEntries(shopSimilarity(profile).map((s) => [s.store, s.similarity]));
  const topShop = shopSimilarity(profile)[0]?.store;
  const pool = competitorProducts
    .filter((p) => p.available !== false && p.last_sold && p.last_sold >= recentCutoff && p.price >= 18 && p.price <= 90)
    .filter((p) => ["sparkling", "wine_red", "wine_white", "rose", "aperitif"].includes(p.category))
    // With a store profile: it must fit what the shop carries. Without one: its category must be trending.
    .map((p) => ({ p, fit: profile ? fitOf(profile, p.name) : null }))
    .filter(({ p, fit }) => (profile ? fit?.level === "fits" : (catScore[p.category] ?? 0) > 0))
    .filter(({ p }) => !brands.has(brandOf(p.name)) && ourSupplier(p.distributor))
    .map(({ p, fit }) => ({
      p, fit,
      score: (profile ? fit.score + (sim[p.store] || 0) * 0.6 : catScore[p.category] ?? 0) + (p.last_sold >= addDays(today, -3) ? 0.2 : 0) + (p.new_arrival ? 0.05 : 0),
    }))
    .sort((a, b) => b.score - a.score || b.p.last_sold.localeCompare(a.p.last_sold));
  const picks = [];
  const cats = new Set();
  for (const { p, fit } of pool) {
    if (picks.length >= MAX_NEW) break;
    const group = fit?.region || p.category;
    if (cats.has(group) || seen.has(brandOf(p.name))) continue; // one per region (or category), one per brand
    cats.add(group);
    seen.add(brandOf(p.name));
    const sup = ourSupplier(p.distributor);
    const caseSize = p.category === "aperitif" ? 6 : 12;
    const unit = r2(p.price * WHOLESALE_RATIO);
    const trend = signals.filter((t) => !t.sku && t.category === p.category && t.score > 0).sort((a, b) => b.score - a.score)[0];
    picks.push({
      sku: `NEW-${slug(p.name)}`, name: cleanName(p.name), supplier: sup.supplier,
      cases: 1, case_size: caseSize, unit_price: unit, total: r2(unit * caseSize),
      reason: `New for you: selling at ${p.store} (last sold ${p.last_sold}), carried by ${sup.supplier}`,
      arrives: arrivalDate(today, nowMin, sup), runs_out: null, needed_btl: caseSize, stock: 0, demand_per_day: null,
      price_basis: "est_from_nyc_retail", is_new: true,
      why: {
        pace: "new",
        new: {
          store: p.store, retail: p.price, url: p.url, last_sold: p.last_sold, distributor: cleanName(p.distributor),
          ...(fit && { fit: fit.reason, region: fit.region }),
          ...(profile && sim[p.store] != null && { similar: p.store === topShop, similarity: sim[p.store] }),
        },
        trend: trend ? [{ reason: trend.reason, source_url: trend.source_url, host: host(trend.source_url) }] : [],
        sources: [`String · ${host(p.url)}`, ...(trend ? [`String · ${host(trend.source_url)}`] : [])],
      },
    });
  }
  return picks;
}

/** Adds why/meta to the order in place and appends the "new for you" picks. */
export function explainOrder(order, { data, catalog, signals, today, nowMin, termsDays = 30, profile = null }) {
  if (!order?.lines?.length) return order;
  const bySku = Object.fromEntries((data.skus || []).map((s) => [s.sku, s]));
  for (const l of order.lines) l.why = lineWhy(l, bySku[l.sku], signals);

  const picks = newPicks({ catalog, signals, today, nowMin, profile, existing: order.lines.map((l) => brandOf(l.name)) });
  if (picks.length) {
    order.lines.push(...picks);
    order.total = r2(order.lines.reduce((s, l) => s + l.total, 0));
    for (const pick of picks) {
      const g = order.by_supplier.find((s) => s.supplier === pick.supplier);
      if (g) { g.total = r2(g.total + pick.total); g.meets_min = g.total >= (g.min_order_usd || 0); }
      else {
        const min = suppliersMeta.find((s) => s.supplier === pick.supplier)?.min_order_usd || 0;
        order.by_supplier.push({ supplier: pick.supplier, total: pick.total, min_order_usd: min, meets_min: pick.total >= min, arrives: pick.arrives });
      }
    }
  }

  // Store-level: these weeks last year vs the last 8 weeks (revenue per day)
  const daily = data.daily || [];
  const recentDays = daily.filter((d) => d.date > addDays(today, -57) && d.date <= today);
  const recentPerDay = recentDays.length ? recentDays.reduce((s, d) => s + d.revenue, 0) / recentDays.length : 0;
  const lyPerDay = lastYearWindow(daily, addDays(today, 1), 28) / 28;
  const arrives = order.lines.map((l) => l.arrives).filter(Boolean).sort();
  order.why_summary = {
    last_year_ratio: recentPerDay > 0 && lyPerDay > 0 ? r2(lyPerDay / recentPerDay) : null,
    runs_out_within_week: order.lines.filter((l) => l.runs_out && daysBetween(today, l.runs_out) <= 7).length,
    up_count: order.lines.filter((l) => l.why?.pace === "up").length,
    new_count: picks.length,
  };
  order.meta = {
    cutoff_time: order.cutoff_time,
    arrives_first: arrives[0], arrives_last: arrives.at(-1),
    bills_due_first: arrives[0] && addDays(arrives[0], termsDays), bills_due_last: arrives.at(-1) && addDays(arrives.at(-1), termsDays),
  };
  return order;
}
