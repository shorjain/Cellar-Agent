import { test } from "node:test";
import assert from "node:assert/strict";
import { saveOwnerData, getOwnerData, clearOwnerData, ownerDataStatus, checkPayload } from "../../shared/owner-data.js";
import { brain, dataSources } from "../../shared/brain/index.js";

const inv = [{ id: "MY-1", supplier: "My Distributor", amount: 1234.5, delivered_on: "2026-12-01", due_on: "2026-12-31", status: "scheduled" }];

test("owner data: validate, save (memory without Blobs), status, clear", async () => {
  assert.match(checkPayload("invoices", { list: [] }), /no invoices/);
  assert.match(checkPayload("invoices", { list: [{ id: 1 }] }), /invalid/);
  assert.match(checkPayload("sales", { daily: [], skus: [] }), /4 weeks/);
  assert.match(checkPayload("bogus", {}), /unknown/);
  const r = await saveOwnerData("invoices", { list: inv, file_name: "bills.csv" });
  assert.equal(r.where, "memory");
  const s = await ownerDataStatus();
  assert.deepEqual({ ...s.invoices, imported_at: undefined }, { file_name: "bills.csv", imported_at: undefined, count: 1, unpaid: 1, owed: 1235 });
  assert.equal(s.sales, null);
  await clearOwnerData();
  assert.deepEqual(await getOwnerData({ fresh: true }), { invoices: null, sales: null });
});

test("brain uses the owner's invoices once imported, and the sample flag follows", async () => {
  const before = await brain({ today: "2026-12-12", nowMin: 600, offline: true });
  assert.equal(before.data.sample, true);
  await saveOwnerData("invoices", { list: inv, file_name: "bills.csv" });
  const after = await brain({ today: "2026-12-12", nowMin: 600, offline: true });
  assert.deepEqual(after.invoices.map((i) => i.id), ["MY-1"]);
  assert.equal(dataSources(after).invoices, "your file: bills.csv");
  assert.ok(after.cash.days.find((d) => d.date === "2026-12-31").invoices_due.includes("MY-1"));
  assert.equal(after.cash.status.ok, true); // one small bill, plenty of sales: covered
  assert.ok(after.cash.status.covered_through >= "2027-01-20");
  const sampleOnly = await brain({ today: "2026-12-12", nowMin: 600, offline: true, sampleOnly: true });
  assert.notDeepEqual(sampleOnly.invoices.map((i) => i.id), ["MY-1"]);
  await clearOwnerData();
});

test("app is empty until both files are uploaded", async () => {
  const { clearOwnerData, saveOwnerData } = await import("../../shared/owner-data.js");
  const { ownerReady, emptyState } = await import("../../shared/brain/index.js");
  const { runTool } = await import("../../shared/agent-tools.js");
  await clearOwnerData();
  assert.deepEqual(await ownerReady(), { ready: false, missing: ["sales", "invoices"] });
  const e = await emptyState();
  assert.equal(e.empty, true);
  const r = await runTool("get_cash_projection", {});
  assert.equal(r.is_error, true);
  assert.match(r.result.error, /Upload/);
  await saveOwnerData("invoices", { list: [{ id: "X1", supplier: "A", amount: 10, delivered_on: "2026-12-01", due_on: "2026-12-31", status: "scheduled" }], file_name: "i.csv" });
  assert.deepEqual((await ownerReady()).missing, ["sales"]);
  await clearOwnerData();
});
