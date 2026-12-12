// Wires the brain to the data in /data. Used by the forecast / suggest-order / cash Netlify functions and by
// shared/agent-tools.js (chatbot). Results are memoized for 5 minutes per (today, options).
import salesDaily from "../../data/sales_daily.json" with { type: "json" };
import weatherHist from "../../data/weather_history.json" with { type: "json" };
import skuVelocity from "../../data/sku_velocity.json" with { type: "json" };
import catalog from "../../data/catalog.json" with { type: "json" };
import supplierPrices from "../../data/supplier_prices.json" with { type: "json" };
import invoicesFile from "../../data/invoices.json" with { type: "json" };
import trendSignals from "../../data/trend_signals.json" with { type: "json" };
import competitor from "../../data/competitor_insights.json" with { type: "json" };
import storeFile from "../../data/store.json" with { type: "json" };
import { todayNY, nowMinutesNY, addDays, daysBetween, r2 } from "./util.js";
import { fetchWeatherForecast } from "./weather.js";
import { buildForecast, lastYearWindow } from "./forecast.js";
import { projectCash, rentDue, salesTaxDue, orderInvoices } from "./cash.js";
import { suggestOrder } from "./order.js";
import { buildCards } from "./cards.js";

export const DATA = { salesDaily, weatherHist, skuVelocity, catalog, supplierPrices, invoicesFile, trendSignals, competitor, storeFile };
const HORIZON = 28, EXTENDED = 45;
const memo = new Map();

export function storeConfig(env = process.env) {
  const s = { ...storeFile };
  if (env.STARTING_CASH_USD) s.starting_cash = Number(env.STARTING_CASH_USD);
  if (env.STORE_LAT) s.lat = Number(env.STORE_LAT);
  if (env.STORE_LON) s.lon = Number(env.STORE_LON);
  s.cash_floor = env.CASH_FLOOR_USD ? Number(env.CASH_FLOOR_USD) : 0;
  return s;
}

/**
 * Compute everything for a day. opts: {today, nowMin, coverage_days, exclude_skus, extraInvoices, startingCash, offline}
 * @returns {Promise<{today, store, forecast, cash, order, cards, invoices, fixed, weatherSource}>}
 */
export async function brain(opts = {}) {
  const store = storeConfig();
  const today = opts.today || todayNY();
  const nowMin = opts.nowMin ?? nowMinutesNY();
  if (opts.coverage_days) store.order = { ...store.order, coverage_days: Number(opts.coverage_days) };
  const key = JSON.stringify({ today, h: Math.floor(nowMin / 60), o: opts });
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < 300000) return hit.v;

  let weatherForecast = new Map(), weatherSource = "climatology (Open-Meteo unavailable)";
  if (!opts.offline) {
    try { weatherForecast = await fetchWeatherForecast({ lat: store.lat, lon: store.lon }); weatherSource = "Open-Meteo forecast (16 days) + climatology"; } catch { /* climatology only */ }
  }
  const fc = buildForecast({ daily: salesDaily.days, weatherHistory: weatherHist.days, weatherForecast, signals: trendSignals, today, days: EXTENDED });

  // invoices that came due before today are assumed paid on time (the agent pays on due dates)
  const invoices = [...invoicesFile, ...(opts.extraInvoices || [])].map((i) => (i.status === "scheduled" || i.status === "approved") && i.due_on < today ? { ...i, status: "paid" } : i);
  const fixed = [...rentDue(store.rent, today, addDays(today, EXTENDED)), ...salesTaxDue(salesDaily.days, store.sales_tax_rate, today, addDays(today, EXTENDED))];
  const startingCash = opts.startingCash ?? store.starting_cash;
  const base = { today, startingCash, forecastDays: fc.days, invoices, fixed, store };
  // invoices already on the books reach past 4 weeks: find the low over 45 days, and show at least 4 weeks
  // (longer if the low comes later, so the chart and the cash warning agree)
  const cash45 = projectCash({ ...base, horizon: EXTENDED });
  const horizon = Math.min(EXTENDED, Math.max(HORIZON, daysBetween(today, cash45.low_point.date) + 2));
  const cash = projectCash({ ...base, horizon });
  cash.low_point_45 = cash45.low_point;

  const products = catalog.filter((p) => !(opts.exclude_skus || []).includes(p.sku));
  const order = suggestOrder({
    today, nowMin, forecastDays: fc.days, products, skuVelocity: skuVelocity.skus, supplierPrices, signals: trendSignals, store,
    lyRevenue: (n) => lastYearWindow(salesDaily.days, addDays(today, 1), n),
    cashCheck: (lines) => {
      const arrivals = Object.fromEntries(lines.map((l) => [l.supplier, l.arrives]));
      const extra = orderInvoices(lines, arrivals, store.payment_terms_days);
      const proj = projectCash({ ...base, horizon: EXTENDED, extraInvoices: extra });
      const worst = proj.low_point;
      return { ok: worst.balance >= store.cash_floor, worst };
    },
  });
  const now = new Date().toISOString();
  const cards = buildCards({ today, now, forecast: { days: fc.days.slice(0, horizon) }, cash: { ...cash, fixed }, order, invoices, signals: trendSignals, competitor, store });
  const v = { today, store, forecast: { ...fc, days: fc.days.slice(0, HORIZON), extended: fc.days }, cash, order, cards, invoices, fixed, weatherSource, startingCash };
  memo.set(key, { at: Date.now(), v });
  return v;
}

/** What the store's sample/live status is, for labels in the UI. */
export const dataSources = (b) => ({
  sales_history: salesDaily.sample ? "Sample data" : "store POS export",
  invoices: "Sample data",
  bank_balance: storeFile.sample && !process.env.STARTING_CASH_USD ? "Sample data" : "owner",
  weather: b.weatherSource,
  supplier_prices: supplierPrices.some((p) => p.price_basis === "est_from_nyc_retail") ? "estimated from NYC market prices (String)" : "Sample data",
  trends: "String scrape",
});
export { r2 };
