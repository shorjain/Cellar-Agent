// Example files the "Your data" screen offers for download (public/samples/):
//   invoices.csv = the sample QuickBooks-style bill export
//   sales.csv    = the last ~400 days of the sample POS export (needs data/raw from `npm run data:sample`)
// These are the demo files: upload sales.csv, then invoices.csv.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const out = new URL("public/samples/", root);
await mkdir(out, { recursive: true });
await copyFile(new URL("data/samples/invoices_export_sample.csv", root), new URL("invoices.csv", out));
const raw = (await readFile(new URL("data/raw/sales_history_sample.csv", root), "utf8")).split("\n");
const header = raw[0];
const last = raw.filter((l) => l && l !== header).map((l) => l.slice(0, 10)).sort().at(-1);
const cutoff = new Date(Date.parse(last) - 400 * 864e5).toISOString().slice(0, 10);
const keep = raw.filter((l, i) => i === 0 || (l && l.slice(0, 10) >= cutoff));
const csv = keep.join("\n") + "\n";
await writeFile(new URL("sales.csv", out), csv);
console.log(`public/samples: invoices.csv, sales.csv (${keep.length - 1} rows ${cutoff}..${last}, ${(csv.length / 1048576).toFixed(1)} MB)`);
