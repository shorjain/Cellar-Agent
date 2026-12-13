// Wires the brain to the data. The owner's imported invoices and sales (shared/owner-data.js) win; anything not
// imported falls back to the sample in /data. Used by the forecast / suggest-order / cash functions and by
// shared/agent-tools.js (chat). Results are memoized for 5 minutes per (today, options, data version).
import salesDaily from "../../data/sales_daily.json" with { type: "json" };
import weatherHist from "../../data/weather_history.json" with { type: "json" };
import skuVelocity from "../../data/sku_velocity.json" with { type: "json" };
import catalog from "../../data/catalog.json" with { type: "json" };
import supplierPrices from "../../data/supplier_prices.json" with { type: "json" };
import invoicesFile from "../../data/invoices.json" with { type: "json" };
import trendSignals from "../../data/trend_signals.json" with { type: "json" };
import competitor from "../../data/competitor_insights.json" with { type: "json" };
import settingsFile from "../../data/settings.json" with { type: "json" };
import marketTrends from "../../data/market_trends.json" with { type: "json" };
import { todayNY, nowMinutesNY, addDays, daysBetween, r2 } from "./util.js";
import { fetchWeatherForecast } from "./weather.js";
import { buildForecast, lastYearWindow } from "./forecast.js";
import { projectCash, orderInvoices } from "./cash.js";
import { suggestOrder } from "./order.js";
import { plannerContext } from "./planner.js";
import { shopContext } from "./shop.js";
import { buildCards } from "./cards.js";
import { explainOrder } from "./why.js";
import { buildPromo, promoCard } from "./promos.js";
import { buildTrends } from "./trends.js";
import { fitOf, shopSimilarity } from "./fit.js";
import { priceCheckCards } from "./pricecheck.js";
import { getOwnerData, dataVersion } from "../owner-data.js";

export const DATA = { salesDaily, weatherHist, skuVelocity, catalog, supplierPrices, invoicesFile, trendSignals, competitor, settingsFile };
const HORIZON = 28, EXTENDED = 45;
const memo = new Map();

export function storeConfig(env = process.env) {
  const s = { ...settingsFile };
  if (env.STARTING_CASH_USD) s.starting_cash = Number(env.STARTING_CASH_USD);
  if (env.STORE_LAT) s.lat = Number(env.STORE_LAT);
  if (env.STORE_LON) s.lon = Number(env.STORE_LON);
  s.cash_floor = env.CASH_FLOOR_USD ? Number(env.CASH_FLOOR_USD) : 0;
  return s;
}

/**
 * Compute everything for a day. opts: {today, nowMin, coverage_days, exclude_skus, extraInvoices, startingCash, offline}
 * @returns {Promise<{today, store, forecast, cash, order, cards, invoices, weatherSource}>}
 */
export async function brain(opts = {}) {
  const store = storeConfig();
  const today = opts.today || todayNY();
  const nowMin = opts.nowMin ?? nowMinutesNY();
  if (opts.coverage_days) store.order = { ...store.order, coverage_days: Number(opts.coverage_days) };
  const owner = opts.sampleOnly ? {} : await getOwnerData();
  const key = JSON.stringify({ today, h: Math.floor(nowMin / 60), o: opts, d: dataVersion(owner) });
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < 300000) return hit.v;

  const data = activeData(owner);
  let weatherForecast = new Map(), weatherSource = "climatology (Open-Meteo unavailable)";
  if (!opts.offline) {
    try { weatherForecast = await fetchWeatherForecast({ lat: store.lat, lon: store.lon }); weatherSource = "Open-Meteo forecast (16 days) + climatology"; } catch { /* climatology only */ }
  }
  const fc = buildForecast({ daily: data.daily, weatherHistory: weatherHist.days, weatherForecast, signals: trendSignals, today, days: EXTENDED });

  // invoices that came due before today are assumed paid on time (the agent pays on due dates)
  const invoices = [...data.invoices, ...(opts.extraInvoices || [])].map((i) => (i.status === "scheduled" || i.status === "approved") && i.due_on < today ? { ...i, status: "paid" } : i);
  const startingCash = opts.startingCash ?? store.starting_cash;
  const base = { today, startingCash, forecastDays: fc.days, invoices, store };
  // invoices already on the books reach past 4 weeks: find the low over 45 days, and show at least 4 weeks
  // (longer if the low comes later, so the chart and the cash warning agree)
  const cash45 = projectCash({ ...base, horizon: EXTENDED });
  const horizon = Math.min(EXTENDED, Math.max(HORIZON, daysBetween(today, cash45.low_point.date) + 2));
  const cash = projectCash({ ...base, horizon });
  cash.low_point_45 = cash45.low_point;
  // one-line status for the top of the app: covered through <date>, or short on <date>
  const cushion = store.cushion_usd ?? 0;
  const shortDay = cash45.days.find((d) => d.balance < cushion);
  cash.status = shortDay
    ? { ok: false, covered_through: addDays(shortDay.date, -1), short_on: shortDay.date, low: cash45.low_point, short_by: Math.round(cushion - cash45.low_point.balance), cushion }
    : { ok: true, covered_through: cash45.end, low: cash45.low_point, cushion };

  const products = catalog.filter((p) => !(opts.exclude_skus || []).includes(p.sku));
  const order = suggestOrder({
    today, nowMin, forecastDays: fc.days, products, skuVelocity: data.skus, supplierPrices, signals: trendSignals, store,
    lyRevenue: (n) => lastYearWindow(data.daily, addDays(today, 1), n),
    cashCheck: (lines) => {
      const arrivals = Object.fromEntries(lines.map((l) => [l.supplier, l.arrives]));
      const extra = orderInvoices(lines, arrivals, store.payment_terms_days);
      const proj = projectCash({ ...base, horizon: EXTENDED, extraInvoices: extra });
      const worst = proj.low_point;
      return { ok: worst.balance >= store.cash_floor, worst };
    },
  });
  explainOrder(order, { data, catalog: products, signals: trendSignals, today, nowMin, termsDays: store.payment_terms_days, profile: owner.profile });
  const now = new Date().toISOString();
  const cards = buildCards({ today, now, forecast: { days: fc.days.slice(0, horizon) }, cash, order, invoices, signals: trendSignals, competitor, store });
  const promo = promoCard(buildPromo({ catalog: products, data, signals: trendSignals, competitor, order, today }), { today, now });
  if (promo) cards.push(promo);
  // With the store's own shelf (read at onboarding), price checks are for ITS bottles, not the sample catalog
  if (owner.profile?.products?.length) {
    for (let i = cards.length - 1; i >= 0; i--) if (cards[i].id.startsWith("comp-")) cards.splice(i, 1);
    cards.push(...priceCheckCards(owner.profile, { now }));
  }
  const trends = fitTrends(buildTrends({ market: marketTrends, skus: data.skus, daily: data.daily, catalog, salesFile: data.from.sales?.file_name }), owner.profile);
  // the order planner's picture of the shop (the browser scores the owner's plans against it)
  const planner = plannerContext({
    today, nowMin, store, startingCash, forecastDays: fc.days, invoices, products, skuVelocity: data.skus, supplierPrices, signals: trendSignals,
    lyRevenue: (n) => lastYearWindow(data.daily, addDays(today, 1), n),
    cashCheck: (lines) => {
      const arrivals = Object.fromEntries(lines.map((l) => [l.supplier, l.arrives]));
      const proj = projectCash({ ...base, horizon: EXTENDED, extraInvoices: orderInvoices(lines, arrivals, store.payment_terms_days) });
      return { ok: proj.low_point.balance >= store.cash_floor, worst: proj.low_point };
    },
  });
  // the order shop: every wine, scored live in the browser against the same forecast and cash
  const shop = shopContext({
    today, nowMin, store, startingCash, forecastDays: fc.days, invoices, products, skuVelocity: data.skus, supplierPrices, signals: trendSignals,
    lyRevenue: (n) => lastYearWindow(data.daily, addDays(today, 1), n),
    sample: data.sample || /^sample/i.test(data.from.sales?.file_name || ""),
    market: marketTrends,
  });
  const v = { planner, shop, trends, today, store, forecast: { ...fc, days: fc.days.slice(0, HORIZON), extended: fc.days }, cash, order, cards, invoices, weatherSource, startingCash, data };
  memo.set(key, { at: Date.now(), v });
  return v;
}

export const EMPTY_MESSAGE = "Add your sales and supplier invoices to get started.";

/** Has the owner uploaded both files? The app (endpoints + chat) shows nothing until they have. */
export async function ownerReady() {
  const o = await getOwnerData();
  const missing = [!o.sales && "sales", !o.invoices && "invoices"].filter(Boolean);
  return { ready: !missing.length, missing };
}

/** Endpoint helper: null when ready, else the empty-state body. */
export async function emptyState() {
  const r = await ownerReady();
  return r.ready ? null : { empty: true, missing: r.missing, message: EMPTY_MESSAGE, sample: false };
}

/** Owner's imported data where present, the sample otherwise (tests + snapshots; the app requires both files). */
export function activeData(owner = {}) {
  const sales = owner.sales, inv = owner.invoices;
  return {
    daily: sales?.daily || salesDaily.days,
    skus: sales?.skus || skuVelocity.skus,
    invoices: inv?.list || invoicesFile,
    from: { sales: sales ? { file_name: sales.file_name, imported_at: sales.imported_at } : null, invoices: inv ? { file_name: inv.file_name, imported_at: inv.imported_at } : null },
    sample: !sales || !inv,
  };
}

/** Where each number comes from, for labels in the UI. */
export const dataSources = (b) => ({
  sales_history: b.data.from.sales ? `your file: ${b.data.from.sales.file_name}` : "Sample data",
  invoices: b.data.from.invoices ? `your file: ${b.data.from.invoices.file_name}` : "Sample data",
  starting_balance: settingsFile.sample && !process.env.STARTING_CASH_USD ? "Sample data" : "owner",
  weather: b.weatherSource,
  supplier_prices: supplierPrices.some((p) => p.price_basis === "est_from_nyc_retail") ? "estimated from NYC market prices (String)" : "Sample data",
  trends: "String scrape",
});
export { r2 };

/** With a store profile: keep only trends that fit the shop (strongest first), mark the most similar nearby shop,
 *  and use the shop's real shelf counts for "You carry N". Without a profile, trends pass through unchanged. */
function fitTrends(trends, profile) {
  if (!profile || !trends?.length) return trends;
  const top = shopSimilarity(profile)[0];
  const short = top?.store?.startsWith("Flatiron") ? "Flatiron" : top?.store?.startsWith("Chambers") ? "Chambers St." : null;
  for (const t of trends) {
    t.fit = fitOf(profile, t.name);
    if (short) for (const e of t.evidence || []) if (e.who === short) e.similar = true;
    // "You carry N" from the store's real shelf (website facet counts), not the sample catalog
    const n = profile.app_region_counts?.[t.name];
    const you = (t.evidence || []).find((e) => e.who === "You");
    if (you && n != null) {
      you.text = you.text.replace(/carry (\d+|none)/, `carry ~${n}`);
      you.gap = n <= 2;
      if (t.you) t.you.carry = n;
    }
  }
  // Only what fits the shop's shelf (or partly fits), strongest fit first
  return trends.filter((t) => t.fit?.level === "fits" || t.fit?.level === "some").sort((a, b) => (b.fit.score || 0) - (a.fit.score || 0));
}
