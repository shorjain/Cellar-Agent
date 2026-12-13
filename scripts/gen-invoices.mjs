// Generates the SAMPLE distributor invoice book from the sales history: each distributor delivers once a week
// on its own weekday; a week's purchases ~= COGS rate x the next week's sales (stores buy ahead, so December
// deliveries are big). Invoices are due delivery + 30 days (NY SLA). Older than 30 days -> paid.
// Writes it the way an owner would export it from QuickBooks ("Unpaid bills" + paid history), so the demo
// goes through the same importer as real data:
//   node scripts/gen-invoices.mjs   -> data/samples/invoices_export_sample.csv
//   node scripts/import-invoices.mjs data/samples/invoices_export_sample.csv   -> data/invoices.json
import { readFile, writeFile } from "node:fs/promises";
import { addDays, dow, r2, sum } from "../shared/brain/util.js";
import { buildForecast } from "../shared/brain/forecast.js";
import { dueOn } from "../shared/schema.js";

const DATA = new URL("../data/", import.meta.url);
const load = async (f) => JSON.parse(await readFile(new URL(f, DATA), "utf8"));
const settings = await load("settings.json");
const today = process.env.DEMO_TODAY || settings.cash_as_of;
const COGS_RATE = 0.64; // wholesale cost as a share of retail sales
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
    const amount = r2(COGS_RATE * share * weekSales(addDays(d, 1)) * (0.85 + rnd() * 0.3));
    if (amount < 300) continue;
    const due = dueOn(d);
    invoices.push({ id: `INV-${n++}`, supplier, amount, delivered_on: d, due_on: due, status: due < today ? "paid" : "scheduled" });
  }
}
const us = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}/${d.slice(0, 4)}`;
const q = (v) => (/[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
const csv = ["Bill No.,Vendor,Bill Date,Due Date,Open Balance,Status",
  ...invoices.map((i) => [i.id, i.supplier, us(i.delivered_on), us(i.due_on), i.amount.toFixed(2), i.status === "paid" ? "Paid" : "Open"].map(q).join(","))];
await writeFile(new URL("samples/invoices_export_sample.csv", DATA), csv.join("\n") + "\n");
const open = invoices.filter((i) => i.status !== "paid");
console.log(`samples/invoices_export_sample.csv: ${invoices.length} bills, ${open.length} open totalling $${Math.round(sum(open.map((i) => i.amount))).toLocaleString()} (due ${open[0]?.due_on}..${open.at(-1)?.due_on})`);
