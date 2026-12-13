// The owner's own files: read and parsed in the browser (nothing big is uploaded), previewed, then the
// parsed result is saved through /.netlify/functions/data so every screen and the chat use it.
import { useEffect, useState } from "react";
import { importInvoices } from "../../shared/invoice-import.js";
import { importSalesCSV, summarizeDaily, summarizeSkus } from "../../shared/sales-import.js";

const URL_ = "/.netlify/functions/data";

/** Read a File as text; .gz is unpacked in the browser. */
export async function readText(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const gzipped = head[0] === 0x1f && head[1] === 0x8b; // check the bytes, not the name: browsers sometimes unpack downloads
  if (gzipped) {
    if (!("DecompressionStream" in window)) throw new Error("this browser can't open .gz files; unzip it first");
    return await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  return await file.text();
}

/** -> { ok, preview, payload } or { ok:false, error, headers?, missing? } */
export function parseInvoices(text, fileName, overrides = {}) {
  const r = importInvoices(text, { overrides });
  if (r.error) return { ok: false, error: r.error, headers: r.mapping?.headers, missing: r.mapping?.missing };
  if (!r.invoices.length) return { ok: false, error: "No invoices found in this file.", rejected: r.rejected };
  const open = r.invoices.filter((i) => i.status !== "paid");
  return {
    ok: true,
    payload: { list: r.invoices, file_name: fileName, warnings: r.warnings.slice(0, 50), rejected: r.rejected.slice(0, 50) },
    preview: {
      count: r.invoices.length, unpaid: open.length, owed: open.reduce((s, i) => s + i.amount, 0),
      first_due: open[0]?.due_on, last_due: open.at(-1)?.due_on, suppliers: new Set(open.map((i) => i.supplier)).size,
      mapping: r.mapping, warnings: r.warnings, rejected: r.rejected, soonest: open.slice(0, 5),
    },
  };
}

export function parseSales(text, fileName, overrides = {}) {
  const r = importSalesCSV(text, { overrides });
  if (r.error) return { ok: false, error: r.error, headers: r.mapping?.headers, missing: r.mapping?.missing };
  if (!r.rows.length) return { ok: false, error: "No sales rows found in this file.", rejected: r.rejected };
  let first = r.rows[0].date, last = first;
  for (const x of r.rows) { if (x.date < first) first = x.date; if (x.date > last) last = x.date; }
  const daily = summarizeDaily(r.rows);
  const skus = summarizeSkus(r.rows, last);
  const mapping = Object.fromEntries(Object.entries(r.mapping.map).map(([f, i]) => [f, r.mapping.headers[i]]));
  const total = daily.reduce((s, d) => s + d.revenue, 0);
  return {
    ok: daily.length >= 28,
    error: daily.length < 28 ? `Only ${daily.length} days of sales. Export at least 4 weeks (a year or more makes the forecast much better).` : undefined,
    payload: { daily, skus, file_name: fileName, first_day: first, last_day: last, rows: r.rows.length },
    preview: { rows: r.rows.length, days: daily.length, first, last, total, per_day: total / daily.length, skus: skus.length, mapping, rejected: r.rejected },
  };
}

async function call(method, kind, body) {
  const r = await fetch(URL_ + (kind ? `?kind=${kind}` : ""), {
    method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Couldn't save (${r.status})`);
  return j;
}
export const saveData = (kind, payload) => call("POST", kind, payload);
export const clearData = (kind) => call("DELETE", kind);

let statusCache = null;
export async function fetchDataStatus({ fresh = false } = {}) {
  if (statusCache && !fresh) return statusCache;
  try {
    const r = await fetch(URL_);
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) throw new Error();
    statusCache = await r.json();
  } catch {
    statusCache = { invoices: null, sales: null, offline: true };
  }
  return statusCache;
}
export const forgetDataStatus = () => { statusCache = null; };

/** { invoices, sales } status; null fields = still on sample data. */
export function useDataStatus() {
  const [s, setS] = useState(statusCache);
  useEffect(() => { fetchDataStatus().then(setS); }, []);
  return s;
}
export const usesSample = (s) => !s || !s.invoices || !s.sales;
