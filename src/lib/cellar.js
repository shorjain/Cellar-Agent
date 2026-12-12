// Cellar Agent data access for the UI. Tries the live endpoint, falls back to the /data mock
// (same JSON shape), so the UI works with `npm run dev:ui` and zero API keys.
// Shapes: see shared/schema.js. Anything with sample:true must be labeled "Sample data".
import forecastMock from "../../data/forecast.json";
import suggestMock from "../../data/suggest_order.json";
import cashMock from "../../data/cash.json";
import progressMock from "../../data/string_progress.json";
import cardsMock from "../../data/agent_cards.json";
import productsMock from "../../data/products.json";
import invoicesMock from "../../data/invoices.json";
import supplierPricesMock from "../../data/supplier_prices.json";
import trendsMock from "../../data/trend_signals.json";
import competitorsMock from "../../data/competitor_insights.json";

const FN = "/.netlify/functions/";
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
  forecast: () => get("forecast", forecastMock),
  suggestOrder: (body = {}) => get("suggest-order", suggestMock, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  cash: () => get("cash", cashMock),
  competitors: () => get("string-competitors", competitorsMock),
  stringProgress: (since = 0) => get(`string-progress?since=${since}`, { ...progressMock, events: progressMock.events.filter((e) => e.seq > since) }),
  // static mocks (no endpoint yet)
  cards: () => cardsMock,
  products: () => productsMock,
  invoices: () => invoicesMock,
  supplierPrices: () => supplierPricesMock,
  trends: () => trendsMock,
};
