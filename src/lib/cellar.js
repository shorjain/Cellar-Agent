// Cellar Agent data access for the UI. Sales, invoices, cash, forecast and order come ONLY from the server
// (built from the owner's uploads): { empty:true } until both files are in, { offline:true } if unreachable.
// Never a bundled sample, so sample numbers can't show up by accident. Built-in reference data (catalog,
// supplier prices, competitor scrape) still has a local fallback. Shapes: see shared/schema.js.
import progressMock from "../../data/string_progress.json";
import productsMock from "../../data/products.json";
import supplierPricesMock from "../../data/supplier_prices.json";
import trendsMock from "../../data/trend_signals.json";
import competitorsMock from "../../data/competitor_insights.json";

const FN = "/.netlify/functions/";
const OFFLINE = { offline: true };
async function get(path, fallback, init) {
  try {
    const r = await fetch(FN + path, init);
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) throw new Error(r.status);
    return await r.json();
  } catch {
    return fallback;
  }
}
export const cellar = {
  forecast: () => get("forecast", OFFLINE),
  suggestOrder: (body = {}) => get("suggest-order", OFFLINE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  cash: () => get("cash", OFFLINE),
  today: () => get("today", OFFLINE),
  shop: () => get("shop", OFFLINE),
  competitors: () => get("string-competitors", competitorsMock),
  stringProgress: (since = 0) => get(`string-progress?since=${since}`, { ...progressMock, events: progressMock.events.filter((e) => e.seq > since) }),
  // static mocks (no endpoint yet)
  products: () => productsMock,
  supplierPrices: () => supplierPricesMock,
  trends: () => trendsMock,
};
