// Import any POS sales export (CSV or CSV.gz) -> summaries the forecast/order brain reads.
//   node scripts/import-sales.mjs <file.csv> [--map date="Sale Date" --map qty="Units"] [--save-rows]
// Columns are auto-mapped (see SYNONYMS in shared/sales-import.js); --map overrides one field.
// Writes: data/sales_daily.json, data/sku_velocity.json, data/import_report.json  (+ data/raw/sales_rows.json with --save-rows)
// This is how the owner's real CSV replaces the sample: run it on their export and redeploy.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { importSalesCSV, summarizeDaily, summarizeSkus } from "../shared/sales-import.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--map"));
if (!file) {
  console.error('usage: node scripts/import-sales.mjs <file.csv|file.csv.gz> [--map field="Column Name"] [--save-rows]');
  process.exit(1);
}
const overrides = {};
args.forEach((a, i) => {
  if (a === "--map") { const [k, ...v] = args[i + 1].split("="); overrides[k] = v.join("="); }
});
const buf = await readFile(file);
const text = (file.endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8");
const sample = !!process.env.SAMPLE || /sample/i.test(file);

const t0 = Date.now();
const { rows, rejected, mapping, error } = importSalesCSV(text, { overrides });
const cols = mapping ? Object.fromEntries(Object.entries(mapping.map).map(([f, i]) => [f, mapping.headers[i]])) : {};
console.log("column mapping:", cols);
if (error) { console.error("import failed:", error, "\nheaders:", mapping?.headers); process.exit(1); }

const dates = rows.map((r) => r.date).sort();
const asOf = dates[dates.length - 1];
const daily = summarizeDaily(rows);
const skus = summarizeSkus(rows, asOf);
const DATA = new URL("../data/", import.meta.url);
const meta = { sample, source_file: file.split("/").pop(), imported_at: new Date().toISOString(), first_day: dates[0], last_day: asOf };

await writeFile(new URL("sales_daily.json", DATA), JSON.stringify({ ...meta, days: daily }) + "\n");
await writeFile(new URL("sku_velocity.json", DATA), JSON.stringify({ ...meta, skus }, null, 1) + "\n");
await writeFile(new URL("import_report.json", DATA), JSON.stringify({
  ...meta, mapping: cols, rows_in: rows.length + rejected.length, rows_ok: rows.length, rows_rejected: rejected.length,
  rejected_examples: rejected.slice(0, 20), days: daily.length, skus: skus.length,
  revenue_total: daily.reduce((s, d) => s + d.revenue, 0),
}, null, 2) + "\n");
if (args.includes("--save-rows")) {
  await mkdir(new URL("raw/", DATA), { recursive: true });
  await writeFile(new URL("raw/sales_rows.json", DATA), JSON.stringify(rows));
}
console.log(`ok: ${rows.length.toLocaleString()} rows (${rejected.length} rejected), ${daily.length} days ${dates[0]}..${asOf}, ${skus.length} SKUs in ${Date.now() - t0} ms`);
if (rejected.length) console.log("first rejects:", rejected.slice(0, 3));
