// Validates every /data mock against shared/schema.js.  npm run check:data
import { readFile } from "node:fs/promises";
import { validateAll } from "../shared/schema.js";

const load = async (f) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), "utf8"));
const checks = [
  ["Product", "products.json", (d) => d],
  ["Product", "catalog.json", (d) => d],
  ["SupplierPrice", "supplier_prices.json", (d) => d],
  ["TrendSignal", "trend_signals.json", (d) => d],
  ["Invoice", "invoices.json", (d) => d],
  ["AgentCard", "agent_cards.json", (d) => d],
  ["SaleRow", "sales_sample.json", (d) => d],
  ["ForecastDay", "forecast.json", (d) => d.days],
  ["OrderLine", "suggest_order.json", (d) => d.lines],
  ["AgentCard", "suggest_order.json", (d) => [d.card]],
  ["Invoice", "cash.json", (d) => d.invoices],
  ["AgentCard", "cash.json", (d) => d.cards],
];
let bad = 0;
const mp = await load("market_prices.json").catch(() => null);
if (mp) {
  const e = mp.skus?.every((m) => m.sku && (m.nyc_median === null || Number.isFinite(m.nyc_median))) ? [] : ["market_prices.json: bad skus[]"];
  console.log(`${e.length ? "FAIL" : "ok  "} market_prices.json (${mp.skus.filter((m) => m.nyc_median).length} SKUs priced)`);
  bad += e.length;
}
// sales summaries (from scripts/import-sales.mjs)
const daily = await load("sales_daily.json");
const sk = await load("sku_velocity.json");
const sumErr = [];
if (!daily.days?.length || daily.days.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !Number.isFinite(d.revenue))) sumErr.push("sales_daily.json: bad days[]");
if (!sk.skus?.length || sk.skus.some((s) => s.per_day_by_month?.length !== 12)) sumErr.push("sku_velocity.json: bad skus[]");
console.log(`${sumErr.length ? "FAIL" : "ok  "} sales_daily.json + sku_velocity.json summaries${sumErr.length ? "\n  " + sumErr.join("\n  ") : ""}`);
bad += sumErr.length;
for (const [shape, file, get] of checks) {
  const errs = validateAll(shape, get(await load(file)));
  console.log(`${errs.length ? "FAIL" : "ok  "} ${file} as ${shape}[]${errs.length ? "\n  " + errs.slice(0, 5).join("\n  ") : ""}`);
  bad += errs.length;
}
process.exit(bad ? 1 : 0);
