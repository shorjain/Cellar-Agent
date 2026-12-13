import { test } from "node:test";
import assert from "node:assert/strict";
import { importInvoices, mapInvoiceColumns } from "../../shared/invoice-import.js";
import { validateAll } from "../../shared/schema.js";

test("QuickBooks-style CSV: columns detected, US dates, money, statuses", () => {
  const csv = `Bill No.,Vendor,Bill Date,Due Date,Open Balance,Status
INV-1,Southern Glazer's (NY),11/17/2026,12/17/2026,"$9,773.10",Open
INV-2,"Skurnik Wines & Spirits",11/2/2026,12/2/2026,1200,Paid`;
  const r = importInvoices(csv);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.mapping, { id: "Bill No.", supplier: "Vendor", amount: "Open Balance", delivered_on: "Bill Date", due_on: "Due Date", status: "Status" });
  assert.deepEqual(r.invoices[1], { id: "INV-1", supplier: "Southern Glazer's (NY)", amount: 9773.1, delivered_on: "2026-11-17", due_on: "2026-12-17", status: "scheduled" });
  assert.equal(r.invoices[0].status, "paid");
  assert.deepEqual(validateAll("Invoice", r.invoices), []);
});

test("missing due date -> delivery + 30; due date past 30 days is capped (NY SLA) with a warning", () => {
  const csv = `invoice,distributor,delivery date,due date,amount
A,Polaner,2026-12-01,,500
B,Polaner,2026-12-01,2027-01-15,600`;
  const r = importInvoices(csv);
  assert.equal(r.invoices.find((i) => i.id === "A").due_on, "2026-12-31");
  assert.equal(r.invoices.find((i) => i.id === "B").due_on, "2026-12-31");
  assert.equal(r.warnings.length, 1);
});

test("JSON export, generated ids, rejects bad rows and duplicates", () => {
  const json = JSON.stringify({ bills: [
    { vendor: "Empire Merchants", total: 812.5, received: "Dec 3, 2026" },
    { vendor: "Empire Merchants", total: "abc", received: "2026-12-03" },
    { vendor: "", total: 5, received: "2026-12-03" },
    { vendor: "Winebow", total: 100, received: "not a date" },
    { vendor: "Empire Merchants", total: 812.5, received: "Dec 3, 2026" },
  ] });
  const r = importInvoices(json);
  assert.equal(r.invoices.length, 1);
  assert.match(r.invoices[0].id, /^EMPIRE-20261203-813$/);
  assert.equal(r.invoices[0].due_on, "2027-01-02");
  assert.deepEqual(r.rejected.map((x) => x.row), [3, 4, 5, 6]);
});

test("missing required columns is a clear error; --map overrides work", () => {
  assert.match(importInvoices("foo,bar\n1,2").error, /Missing column\(s\): supplier, amount, delivered_on/);
  const m = mapInvoiceColumns(["Payee Co", "Amt Owed", "When"], { supplier: "Payee Co", amount: "Amt Owed", delivered_on: "When" });
  assert.deepEqual(m.missing, []);
  const r = importInvoices("Payee Co,Amt Owed,When\nLauber,99,2026-12-05", { overrides: { supplier: "Payee Co", amount: "Amt Owed", delivered_on: "When" } });
  assert.equal(r.invoices[0].supplier, "Lauber");
});
