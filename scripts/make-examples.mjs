// Example files the "Your data" screen offers for download (public/samples/):
//   invoices_example.csv   = the sample QuickBooks-style bill export
//   sales_example.csv.gz   = the last ~400 days of the sample POS export (needs data/raw from `npm run data:sample`)
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
const root = new URL("../", import.meta.url);
const out = new URL("public/samples/", root);
await mkdir(out, { recursive: true });
await copyFile(new URL("data/samples/invoices_export_sample.csv", root), new URL("invoices_example.csv", out));
const raw = (await readFile(new URL("data/raw/sales_history_sample.csv", root), "utf8")).split("\n");
const header = raw[0];
const last = raw.filter((l) => l && l !== header).map((l) => l.slice(0, 10)).sort().at(-1);
const cutoff = new Date(Date.parse(last) - 400 * 864e5).toISOString().slice(0, 10);
const keep = raw.filter((l, i) => i === 0 || (l && l.slice(0, 10) >= cutoff));
const gz = gzipSync(keep.join("\n") + "\n", { level: 9 });
await writeFile(new URL("sales_example.csv.gz", out), gz);
console.log(`public/samples: invoices_example.csv, sales_example.csv.gz (${keep.length - 1} rows ${cutoff}..${last}, ${(gz.length / 1024).toFixed(0)} KB)`);
