import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../../shared/brain/util.js";
import { scorePlan, evaluatePlan, PLAN_DAYS, clonePlan } from "../../shared/brain/planner.js";
import { brain } from "../../shared/brain/index.js";

const TODAY = "2026-12-13";
const flat = (perWeek) => Array(PLAN_DAYS).fill(perWeek / 7);
const item = (sku, o) => ({
  sku, name: o.name || sku, category: "wine_red", stock: o.stock, retail: o.retail, unit_cost: o.cost, case_size: o.case_size || 12,
  supplier: o.supplier || "Dist A", arrives: addDays(TODAY, 1), demand: o.perWeek * 4, per_day: flat(o.perWeek), per_week: o.perWeek,
  weeks_left: o.stock / o.perWeek, speed: o.speed, trending: !!o.trending, model_cases: o.model, tags: [],
});
function ctx({ cash = 60000, invoices = [], items } = {}) {
  const its = items || [
    item("FAST", { name: "Fast Champagne", stock: 12, retail: 60, cost: 36, perWeek: 36, speed: "Fast", trending: true, model: 11 }),
    item("MID", { name: "Mid Burgundy", stock: 24, retail: 40, cost: 24, perWeek: 18, speed: "Steady", model: 4 }),
    item("RED", { name: "House Red", stock: 20, retail: 20, cost: 11, perWeek: 20, speed: "Steady", model: 5 }),
    item("SLOW", { name: "Slow Bandol", stock: 30, retail: 50, cost: 30, perWeek: 2, speed: "Slow", model: 0 }),
  ];
  return {
    today: TODAY, horizon: 35, terms: 30, store: { card_fee_rate: 0, supplier_share: 1, cushion_usd: 2000 }, starting_cash: cash,
    forecast: Array.from({ length: 50 }, (_, i) => ({ date: addDays(TODAY, i + 1), revenue: 1000 })), invoices, items: its,
    recommended: Object.fromEntries(its.map((i) => [i.sku, { cases: i.model_cases, include: i.model_cases > 0 }])),
  };
}
const only = (c, sku, cases) => Object.fromEntries(c.items.map((i) => [i.sku, { cases: i.sku === sku ? cases : 0, include: i.sku === sku }]));
const bump = (c, sku, by) => { const p = clonePlan(c.recommended); p[sku] = { cases: p[sku].cases + by, include: true }; return p; };

test("sold = min(stock + ordered, demand); the rest of the order is unsold stock at cost", () => {
  const c = ctx();
  const r = evaluatePlan(c, only(c, "MID", 10)); // 24 on hand + 120 ordered vs 72 demand
  const mid = r.wines.find((w) => w.sku === "MID");
  assert.equal(Math.round(mid.sold), 72);
  assert.equal(Math.round(mid.unsold_units), 72); // 144 - 72
  assert.equal(Math.round(mid.unsold_usd), 72 * 24);
  assert.equal(r.order_cost, 120 * 24);
  // profit: only the 48 ordered bottles that sell earn anything
  assert.equal(Math.round(mid.profit), 48 * 40 - 120 * 24);
});

test("the model's plan scores high; an all-one-wine plan clearly loses money and scores low", () => {
  const c = ctx();
  const rec = scorePlan(c, c.recommended);
  const one = scorePlan(c, only(c, "FAST", 40));
  assert.ok(rec.score >= 80, `recommended ${rec.score}`);
  assert.ok(rec.profit > 0);
  assert.ok(one.profit < 0, `one-wine profit ${one.profit}`);
  assert.ok(one.score < 35, `one-wine score ${one.score}`);
  assert.equal(one.top_share, 100);
  assert.match(one.verdict, /unsold/);
});

test("diminishing returns: ordering past 4-week demand lowers the score, even for the fastest seller", () => {
  const c = ctx();
  const base = scorePlan(c, c.recommended);
  const more = scorePlan(c, bump(c, "FAST", 4));
  const lots = scorePlan(c, bump(c, "FAST", 12));
  assert.ok(more.score < base.score, `${more.score} < ${base.score}`);
  assert.ok(lots.score < more.score);
  assert.ok(lots.profit < base.profit);
  assert.ok(lots.unsold_usd > base.unsold_usd);
  // the extra cases sell nothing: revenue doesn't move
  assert.equal(Math.round(lots.revenue), Math.round(base.revenue));
});

test("underbuying a trending wine costs more than underbuying a steady one by the same share", () => {
  const c = ctx();
  const noFast = scorePlan(c, { ...clonePlan(c.recommended), FAST: { cases: 0, include: false } });
  const noRed = scorePlan(c, { ...clonePlan(c.recommended), RED: { cases: 0, include: false } });
  assert.ok(noFast.parts.demand < noRed.parts.demand);
  assert.ok(noFast.stockouts.some((s) => s.sku === "FAST"));
  assert.ok(scorePlan(c, c.recommended).score > noFast.score);
});

test("overbuying a slow seller is penalised", () => {
  const c = ctx();
  const r = scorePlan(c, bump(c, "SLOW", 5));
  assert.ok(r.score < scorePlan(c, c.recommended).score);
  assert.ok(r.wines.find((w) => w.sku === "SLOW").unsold_usd > 1000);
});

test("cash: a plan whose invoice can't be covered is flagged against that invoice", () => {
  const due = addDays(TODAY, 20);
  const c = ctx({ cash: 2000, invoices: [{ id: "INV-1", supplier: "Big Dist", amount: 40000, delivered_on: addDays(due, -30), due_on: due, status: "scheduled" }] });
  const r = scorePlan(c, c.recommended);
  assert.ok(r.short, "expected a shortfall");
  assert.equal(r.short.invoice.id, "INV-1");
  assert.ok(r.weeks.some((w) => w.danger));
  assert.equal(r.parts.cash, 0);
  assert.match(r.verdict, /short on the .* Big Dist invoice/);
  // this plan's own invoices land 30 days after delivery, inside the horizon
  assert.ok(r.weeks.some((w) => w.plan_bills > 0));
});

test("scoring is pure and bounded", () => {
  const c = ctx();
  const plan = clonePlan(c.recommended);
  const snap = JSON.stringify(plan);
  const a = scorePlan(c, plan), b = scorePlan(c, plan);
  assert.equal(JSON.stringify(plan), snap);
  assert.deepEqual(a, b);
  for (const p of [only(c, "SLOW", 200), only(c, "FAST", 0), bump(c, "RED", 50)]) {
    const s = scorePlan(c, p).score;
    assert.ok(s >= 0 && s <= 100);
  }
  // unchecked rows count as zero, whatever their quantity
  const off = { ...clonePlan(c.recommended), FAST: { cases: 99, include: false } };
  assert.equal(evaluatePlan(c, off).wines.find((w) => w.sku === "FAST").cases, 0);
});

test("plannerContext on the sample shop: 6-10 rows, model quantities, a real recommended plan", async () => {
  const b = await brain({ offline: true, sampleOnly: true, today: TODAY, nowMin: 600 });
  const c = b.planner;
  assert.ok(c.items.length >= 6 && c.items.length <= 10);
  for (const i of c.items) {
    assert.ok(["Fast", "Steady", "Slow"].includes(i.speed));
    assert.equal(i.per_day.length, PLAN_DAYS);
    assert.match(i.tags[0], /^Model: \d+ cases?/);
  }
  const rec = scorePlan(c, c.recommended);
  assert.ok(rec.score >= 80, `sample recommended ${rec.score}`);
  const fast = [...c.items].sort((a, x) => x.per_week - a.per_week)[0];
  const one = scorePlan(c, only(c, fast.sku, 60));
  assert.ok(one.profit < 0 && one.score < 35, `${one.profit} ${one.score}`);
});
