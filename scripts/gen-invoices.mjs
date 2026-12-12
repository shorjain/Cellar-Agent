// Generates the SAMPLE distributor invoice book from the sales history: each distributor delivers once a week
// on its own weekday; a week's purchases ~= COGS rate x the next week's sales (stores buy ahead, so December
// deliveries are big). Invoices are due delivery + 30 days (NY SLA). Older than 30 days -> paid.
//   node scripts/gen-invoices.mjs            -> data/invoices.json (Invoice[])
import { readFile, writeFile } from "node:fs/promises";
import { addDays, dow, r2, sum } from "../shared/brain/util.js";
import { buildForecast } from "../shared/brain/forecast.js";
import { validateAll, dueOn } from "../shared/schema.js";

const DATA = new URL("../data/", import.meta.url);
const load = async (f) => JSON.parse(await readFile(new URL(f, DATA), "utf8"));
const store = await load("store.json");
const today = process.env.DEMO_TODAY || store.cash_as_of;
const daily = (await load("sales_daily.json")).days;
const weatherHistory = (await load("weather_history.json")).days;

// revenue by day: history, then a weather-neutral forecast for the days after it
const rev = new Map(daily.map((d) => [d.date, d.revenue]));
const fc = buildForecast({ daily, weatherHistory, today: daily.at(-1).date, days: 21 });
for (const d of fc.days) if (!rev.has(d.date)) rev.set(d.date, d.revenue);
const weekSales = (from) => sum(Array.from({ length: 7 }, (_, i) => rev.get(addDays(from, i)) || 0));

// distributor share of purchases + delivery weekday (Sun=0)
const SUPPLIERS = [
  ["Southern Glazer's (NY)", 0.22, 2], ["Empire Merchants", 0.14, 3], ["Republic National (RNDC)", 0.12, 4],
  ["Breakthru Beverage NY", 0.08, 2], ["Skurnik Wines & Spirits", 0.12, 1], ["Polaner Selections", 0.08, 4],
  ["T. Edward Wines", 0.06, 5], ["Winebow", 0.07, 3], ["Lauber Imports", 0.05, 1], ["Opici Wines & Spirits", 0.06, 5],
];
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

const invoices = [];
let n = 25000;
for (let d = addDays(today, -60); d < today; d = addDays(d, 1)) {
  for (const [supplier, share, wd] of SUPPLIERS) {
    if (dow(d) !== wd) continue;
    const amount = r2(store.cogs_rate * share * weekSales(addDays(d, 1)) * (0.85 + rnd() * 0.3));
    if (amount < 300) continue;
    const due = dueOn(d);
    invoices.push({ id: `INV-${n++}`, supplier, amount, delivered_on: d, due_on: due, status: due < today ? "paid" : "scheduled" });
  }
}
const errs = validateAll("Invoice", invoices);
if (errs.length) throw new Error(errs.slice(0, 3).join("\n"));
await writeFile(new URL("invoices.json", DATA), JSON.stringify(invoices, null, 2) + "\n");
const open = invoices.filter((i) => i.status !== "paid");
console.log(`invoices.json: ${invoices.length} invoices, ${open.length} open totalling $${Math.round(sum(open.map((i) => i.amount))).toLocaleString()} (due ${open[0]?.due_on}..${open.at(-1)?.due_on})`);
