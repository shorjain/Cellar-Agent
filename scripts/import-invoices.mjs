// Import supplier invoices from a structured export (CSV or JSON) into data/invoices.json.
//   node scripts/import-invoices.mjs <file> [--map supplier="Vendor Name",amount="Open Balance"]
// Columns are auto-detected (QuickBooks/Xero bills, distributor portal exports, spreadsheets).
// Due dates are capped at delivery + 30 days (NY SLA). Prints what was mapped, rejected and adjusted.
import { readFile, writeFile } from "node:fs/promises";
import { importInvoices } from "../shared/invoice-import.js";

const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error("usage: node scripts/import-invoices.mjs <invoices.csv|json> [--map field=Column,...]"); process.exit(1); }
const mi = rest.indexOf("--map");
const overrides = mi >= 0 ? Object.fromEntries(rest[mi + 1].split(",").map((kv) => kv.split("=").map((s) => s.trim().replace(/^"|"$/g, "")))) : {};
const r = importInvoices(await readFile(file, "utf8"), { overrides });
if (r.error) { console.error(r.error); if (r.mapping) console.error("columns:", r.mapping.headers.join(" | ")); process.exit(1); }
await writeFile(new URL("../data/invoices.json", import.meta.url), JSON.stringify(r.invoices, null, 2) + "\n");
const open = r.invoices.filter((i) => i.status !== "paid");
console.log(`columns: ${Object.entries(r.mapping).map(([f, c]) => `${f} <- "${c}"`).join(", ")}`);
console.log(`invoices.json: ${r.invoices.length} invoices (${open.length} unpaid, $${Math.round(open.reduce((s, i) => s + i.amount, 0)).toLocaleString()} owed)`);
for (const w of r.warnings.slice(0, 10)) console.log("adjusted:", w);
if (r.rejected.length) console.log(`rejected ${r.rejected.length}:`, r.rejected.slice(0, 10).map((x) => `row ${x.row} ${x.reason}`).join("; "));
