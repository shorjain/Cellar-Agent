// Supplier invoices from a structured export (CSV or JSON: QuickBooks/Xero bills, distributor portal downloads,
// a spreadsheet). Columns are matched by name; the NY SLA rule caps every due date at delivery + 30 days.
//   importInvoices(text) -> { invoices: Invoice[], rejected: [{row, reason}], warnings: string[], mapping }
import { parseCSV, parseDate, parseMoney } from "./sales-import.js";
import { addDays, PAYMENT_TERMS_DAYS, validate } from "./schema.js";

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const INVOICE_SYNONYMS = {
  id: ["invoice", "invoice number", "invoice no", "invoice id", "inv", "inv no", "bill number", "bill no", "ref no", "reference", "doc number", "number", "id"],
  supplier: ["supplier", "distributor", "vendor", "vendor name", "supplier name", "payee", "wholesaler", "from"],
  amount: ["amount", "total", "amount due", "balance due", "open balance", "invoice total", "total due", "balance", "amt"],
  delivered_on: ["delivered on", "delivery date", "delivered", "date delivered", "received", "received date", "ship date", "invoice date", "bill date", "date"],
  due_on: ["due on", "due date", "due", "payment due"],
  status: ["status", "paid", "payment status", "state"],
  paid_on: ["paid on", "paid date", "payment date", "date paid"],
};

export function mapInvoiceColumns(headers, overrides = {}) {
  const h = headers.map(norm);
  const map = {}, used = new Set();
  const take = (f, i) => { if (i >= 0 && !used.has(i)) { map[f] = i; used.add(i); return true; } return false; };
  for (const [f, col] of Object.entries(overrides)) take(f, typeof col === "number" ? col : h.indexOf(norm(col)));
  // exact matches first (in synonym order), then "contains" for longer synonyms
  for (const pass of ["exact", "contains"]) {
    for (const [f, syns] of Object.entries(INVOICE_SYNONYMS)) {
      if (f in map) continue;
      for (const s of syns) {
        const i = h.findIndex((x, j) => !used.has(j) && (pass === "exact" ? x === s : s.length > 3 && x.includes(s)));
        if (take(f, i)) break;
      }
    }
  }
  const missing = ["supplier", "amount", "delivered_on"].filter((f) => !(f in map));
  return { map, missing, headers };
}

const statusOf = (raw, paidOn) => {
  const s = norm(raw);
  if (paidOn || /^(paid|closed|yes|y|true|cleared|complete)/.test(s)) return "paid";
  if (/fail|bounce|return/.test(s)) return "failed";
  if (/approv/.test(s)) return "approved";
  return "scheduled";
};

/** Parse rows (array of objects or array of arrays + headers). */
function rowsFrom(text) {
  const t = String(text).replace(/^﻿/, "").trim();
  if (t.startsWith("[") || t.startsWith("{")) {
    let j = JSON.parse(t);
    if (!Array.isArray(j)) j = j.invoices || j.bills || j.data || [];
    const headers = [...new Set(j.flatMap((o) => Object.keys(o)))];
    return { headers, rows: j.map((o) => headers.map((k) => o[k])) };
  }
  const [headers, ...rows] = parseCSV(t);
  return { headers, rows: rows.filter((r) => r.some((c) => String(c ?? "").trim())) };
}

export function importInvoices(text, { overrides = {}, terms = PAYMENT_TERMS_DAYS } = {}) {
  let parsed;
  try { parsed = rowsFrom(text); } catch (e) { return { invoices: [], rejected: [], warnings: [], mapping: null, error: `Could not read file: ${e.message}` }; }
  const mapping = mapInvoiceColumns(parsed.headers, overrides);
  if (mapping.missing.length) return { invoices: [], rejected: [], warnings: [], mapping, error: `Missing column(s): ${mapping.missing.join(", ")}` };
  const get = (r, f) => (f in mapping.map ? r[mapping.map[f]] : undefined);
  const invoices = [], rejected = [], warnings = [], seen = new Set();
  parsed.rows.forEach((r, i) => {
    const row = i + 2;
    const supplier = String(get(r, "supplier") ?? "").trim();
    const amount = typeof get(r, "amount") === "number" ? get(r, "amount") : parseMoney(get(r, "amount"));
    const delivered_on = parseDate(get(r, "delivered_on"));
    if (!supplier) return rejected.push({ row, reason: "no supplier" });
    if (!(amount > 0)) return rejected.push({ row, reason: `amount "${get(r, "amount") ?? ""}" is not a positive number` });
    if (!delivered_on) return rejected.push({ row, reason: `delivery date "${get(r, "delivered_on") ?? ""}" not understood` });
    const sla = addDays(delivered_on, terms);
    let due_on = parseDate(get(r, "due_on")) || sla;
    if (due_on > sla) { warnings.push(`row ${row}: ${supplier} due ${due_on} is past NY's 30-day limit; using ${sla}`); due_on = sla; }
    let id = String(get(r, "id") ?? "").trim() || `${supplier.replace(/[^A-Za-z]/g, "").slice(0, 6).toUpperCase()}-${delivered_on.replace(/-/g, "")}-${Math.round(amount)}`;
    if (seen.has(id)) { rejected.push({ row, reason: `duplicate invoice ${id}` }); return; }
    seen.add(id);
    const paidOn = parseDate(get(r, "paid_on"));
    const inv = { id, supplier, amount: Math.round(amount * 100) / 100, delivered_on, due_on, status: statusOf(get(r, "status"), paidOn) };
    if (paidOn) inv.paid_on = paidOn;
    const errs = validate("Invoice", inv);
    if (errs.length) return rejected.push({ row, reason: errs.join("; ") });
    invoices.push(inv);
  });
  invoices.sort((a, b) => (a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : 0));
  return { invoices, rejected, warnings, mapping: Object.fromEntries(Object.entries(mapping.map).map(([f, i]) => [f, parsed.headers[i]])) };
}
