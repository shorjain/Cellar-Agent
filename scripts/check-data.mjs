// Validates every /data mock against shared/schema.js.  npm run check:data
import { readFile } from "node:fs/promises";
import { validateAll } from "../shared/schema.js";

const load = async (f) => JSON.parse(await readFile(new URL(`../data/${f}`, import.meta.url), "utf8"));
const checks = [
  ["Product", "products.json", (d) => d],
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
for (const [shape, file, get] of checks) {
  const errs = validateAll(shape, get(await load(file)));
  console.log(`${errs.length ? "FAIL" : "ok  "} ${file} as ${shape}[]${errs.length ? "\n  " + errs.slice(0, 5).join("\n  ") : ""}`);
  bad += errs.length;
}
process.exit(bad ? 1 : 0);
