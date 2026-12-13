import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../shared/brain/util.js";
import { shopContext, meter, nextCase, bestOrder, runsOutIn, soldInTime } from "../../shared/brain/shop.js";
import { brain } from "../../shared/brain/index.js";

const TODAY = "2026-12-13";
// revenue 1000/day; k = bottles per forecast dollar, so perDay = 1000k. Arrives day index 1, bill due 30 days later.
const item = (sku, o) => ({
  sku, name: o.name || sku, category: "wine_red", stock: o.stock, price: o.price, cost: o.cost, case_size: o.case_size || 12,
  supplier: o.supplier || "Dist A", cost_from: "supplier", arrives: addDays(TODAY, 2), a: 1, k: o.perDay / 1000, trend: 0, trend_reason: null, matched: true,
});
function ctx({ cash = 50000, cushion = 2000, invoices = [], items } = {}) {
  return {
    today: TODAY, terms: 30, fee: 0, share: 1, cushion, starting_cash: cash,
    days: Array.from({ length: 45 }, (_, i) => ({ date: addDays(TODAY, i + 1), revenue: 1000 })), invoices,
    items: items || [
      item("FAST", { stock: 5, price: 20, cost: 12, perDay: 2 }), // 60 sell between arrival and bill, 4 on the shelf by then
      item("SLOW", { stock: 10, price: 50, cost: 30, perDay: 0.1 }), // 3 sell in the window, the shelf already covers them
    ],
  };
}

test("next case = bottles that sell before the bill x price - case cost; falls off once demand is covered", () => {
  const c = ctx(), fast = c.items[0];
  // room = 60 - (5 - 2) = 57 bottles: four full cases sell through, the fifth only 9 of 12
  assert.equal(nextCase(c, fast, 0).value, 12 * 20 - 12 * 12);
  assert.equal(nextCase(c, fast, 4).value, Math.round(9 * 20 - 144));
  assert.equal(nextCase(c, fast, 5).covered, true);
  assert.equal(nextCase(c, fast, 5).value, -144);
  assert.equal(nextCase(c, c.items[1], 0).covered, true);
});

test("the shelf sells first: an order only earns on demand the current stock can't cover", () => {
  const c = ctx();
  assert.equal(soldInTime(c, c.items[0], 120), 57);
  assert.equal(soldInTime(c, c.items[1], 12), 0);
});

test("meter: a sell-through order pays for itself, with the day it does", () => {
  const c = ctx(), m = meter(c, { FAST: 4 });
  assert.equal(m.bill, 48 * 12);
  assert.equal(m.back, 48 * 20);
  assert.equal(m.profit, 48 * 8);
  assert.equal(m.state, "pays");
  assert.ok(m.paysOffBy > addDays(TODAY, 2) && m.paysOffBy < addDays(TODAY, 32));
  assert.equal(m.lines[0].sells_in_time, 48);
});

test("meter: a slow wine's case is fronted from savings, and missed sales fall as you order", () => {
  const c = ctx(), m = meter(c, { SLOW: 1 });
  assert.equal(m.state, "fronts");
  assert.equal(m.savings, 360);
  assert.equal(m.paysOffBy, null);
  assert.ok(meter(c, { FAST: 2 }).missed < meter(c, {}).missed);
});

test("meter: a bill the balance can't cover is named", () => {
  const big = { id: "INV-9", supplier: "Dist B", amount: 90000, delivered_on: addDays(TODAY, -20), due_on: addDays(TODAY, 10), status: "scheduled" };
  const m = meter(ctx({ invoices: [big] }), { FAST: 4 });
  assert.equal(m.state, "short");
  assert.equal(m.short.bill.supplier, "Dist B");
});

test("runs out in: days until the shelf is empty at the forecast pace", () => {
  const c = ctx();
  assert.equal(runsOutIn(c, c.items[0]), 3);
  assert.equal(runsOutIn(c, c.items[1]), null);
  assert.equal(runsOutIn(c, { ...c.items[0], stock: 0 }), 0);
});

test("best order: buys what sells through, nothing that sits, and stops at the cash cushion", () => {
  const c = ctx(), cart = bestOrder(c);
  assert.equal(cart.FAST, 5); // the fifth case sells 9 of 12 in time: 9 x 20 = 180 > 144, still worth it
  assert.equal(cart.SLOW, undefined);
  // a bill already due the same day as this order's leaves ~$300 above the cushion: room for two cases (2 x 144)
  const due = addDays(TODAY, 32);
  const tight = ctx({ invoices: [{ id: "INV-1", supplier: "Dist B", amount: 50000 + 32000 - 2000 - 300, delivered_on: addDays(TODAY, 2), due_on: due, status: "scheduled" }] });
  const t = bestOrder(tight);
  assert.equal(t.FAST, 2);
  assert.ok(!meter(tight, t).short);
});

test("on the sample data: every wine joins, the empty cart is covered, the best order pays for itself", async () => {
  const b = await brain({ today: "2026-12-12", nowMin: 600, offline: true, sampleOnly: true });
  const c = JSON.parse(JSON.stringify(b.shop));
  assert.equal(c.matched, c.total);
  assert.equal(meter(c, {}).state, "empty");
  const m = meter(c, bestOrder(c));
  assert.equal(m.state, "pays");
  assert.ok(m.low.balance >= c.cushion);
  assert.ok(typeof shopContext === "function");
});

test("each wine carries its why: base pace, trend steps with sources, and research news that exists", async () => {
  const b = await brain({ today: TODAY, offline: true, sampleOnly: true });
  const s = b.shop;
  assert.ok(s.season.scale > 0 && s.season.last_year > 0);
  for (const it of s.items) {
    assert.ok(it.why, it.sku);
    // the trend steps multiply out to the same factor the demand rate uses
    if (it.matched) assert.ok(Math.abs(it.why.trend.reduce((a, t) => a + t.pct, 0) - it.trend) < 0.02, it.sku);
    for (const id of it.why.news) assert.ok(s.news[id], id);
  }
  // a wine from a region selling fast nearby gets a sourced nearby-demand step
  const tus = s.items.find((i) => i.matched && i.why.region === "Tuscany");
  const step = tus.why.trend.find((t) => t.news_id);
  assert.ok(step && step.pct > 0 && step.url);
});
