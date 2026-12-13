import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, dow } from "../../shared/brain/util.js";
import { priorDay, learnRainEffect, buildForecast } from "../../shared/brain/forecast.js";
import { projectCash, orderInvoices, firstShortfall } from "../../shared/brain/cash.js";
import { arrivalDate, suggestOrder, stockoutDate } from "../../shared/brain/order.js";
import { buildCards } from "../../shared/brain/cards.js";
import { validateAll } from "../../shared/schema.js";

const STORE = { cushion_usd: 2000, card_fee_rate: 0, supplier_share: 1, payment_terms_days: 30, order: { coverage_days: 7, safety_days: 1, cutoff_time: "16:00" }, cash_floor: 0 };
const flatForecast = (today, n, revenue) => Array.from({ length: n }, (_, i) => ({ date: addDays(today, i + 1), revenue, walkin: revenue, online: 0, private: 0, weather: { precip_prob: 0, temp: 50, source: "climate" }, factors: { weather_walkin: 1 } }));

test("priorDay keeps the weekday, uses the date for fixed holidays, offsets for Thanksgiving", () => {
  const d = "2026-12-17"; // Thursday
  assert.equal(dow(priorDay(d, 1)), dow(d));
  assert.equal(priorDay("2026-12-31", 1), "2025-12-31");
  assert.equal(priorDay("2026-11-26", 1), "2025-11-27"); // Thanksgiving -> Thanksgiving
  // the same weekday last year that lands on NYE gets moved a week
  assert.notEqual(priorDay("2026-12-30", 3).slice(5), "12-31");
});

test("learnRainEffect recovers the rain dip from history", () => {
  const daily = [], wx = new Map();
  for (let i = 0; i < 1500; i++) {
    const date = addDays("2022-01-03", i);
    const heavy = i % 9 === 0, light = i % 11 === 0 && !heavy;
    daily.push({ date, revenue: 1, walkin: heavy ? 500 : light ? 800 : 1000, online: heavy ? 120 : 100 });
    wx.set(date, { date, precip_mm: heavy ? 10 : light ? 2 : 0 });
  }
  const e = learnRainEffect(daily, wx);
  assert.ok(Math.abs(e.heavy.walkin - 0.5) < 0.01, `heavy walkin ${e.heavy.walkin}`);
  assert.ok(Math.abs(e.light.walkin - 0.8) < 0.01);
  assert.ok(Math.abs(e.heavy.online - 1.2) < 0.01);
});

test("buildForecast: closed Christmas, history averaged, rain lowers walk-ins", () => {
  const daily = [], wh = [];
  for (let d = "2022-01-01"; d <= "2026-12-11"; d = addDays(d, 1)) {
    const closed = d.endsWith("12-25");
    daily.push({ date: d, revenue: closed ? 0 : 1100, walkin: closed ? 0 : 1000, online: closed ? 0 : 100, private: 0, cat: {} });
    wh.push({ date: d, precip_mm: 0, temp_max_f: 50 });
  }
  const wf = new Map([["2026-12-14", { precip_prob: 100, precip_mm: 20, temp: 45, source: "open-meteo" }]]);
  const f = buildForecast({ daily, weatherHistory: wh, weatherForecast: wf, today: "2026-12-12", days: 20 });
  const by = Object.fromEntries(f.days.map((d) => [d.date, d]));
  assert.equal(by["2026-12-25"].revenue, 0);
  assert.equal(by["2026-12-13"].walkin, 1000);
  assert.ok(by["2026-12-14"].walkin < 600, `rainy walkin ${by["2026-12-14"].walkin}`);
  assert.ok(by["2026-12-14"].online >= 100);
  assert.match(by["2026-12-14"].why, /rain/);
});

test("projectCash: sales received in, invoices out on their due date; overdue paid today; paid ignored", () => {
  const today = "2026-12-12";
  const invoices = [
    { id: "A", supplier: "X", amount: 3000, delivered_on: "2026-11-15", due_on: "2026-12-15", status: "scheduled" },
    { id: "OLD", supplier: "X", amount: 200, delivered_on: "2026-11-01", due_on: "2026-12-01", status: "scheduled" },
    { id: "PAID", supplier: "X", amount: 9999, delivered_on: "2026-11-20", due_on: "2026-12-20", status: "paid" },
  ];
  const p = projectCash({ today, startingCash: 10000, forecastDays: flatForecast(today, 10, 1500), invoices, store: STORE, horizon: 9 });
  assert.equal(p.days[0].balance, 10000 - 200); // today: no sales yet, overdue OLD paid
  assert.deepEqual(p.days[0].invoices_due, ["OLD"]);
  assert.equal(p.days[3].date, "2026-12-15");
  assert.deepEqual(p.days[3].invoices_due, ["A"]);
  assert.equal(p.days[3].balance, 9800 + 3 * 1500 - 3000);
  assert.ok(!p.days.some((d) => d.invoices_due.includes("PAID")));
  assert.equal(p.low_point.balance, Math.min(...p.days.map((d) => d.balance)));
  assert.equal(p.overdue[0], "OLD");
});

test("only the supplier share of sales (after card fees) counts as money for suppliers", () => {
  const today = "2026-12-12";
  const store = { ...STORE, card_fee_rate: 0.03, supplier_share: 0.65 };
  const p = projectCash({ today, startingCash: 0, forecastDays: flatForecast(today, 3, 1000), invoices: [], store, horizon: 1 });
  assert.equal(p.days[1].inflow, Math.round(1000 * 0.97 * 0.65));
});

test("arrivalDate respects the 4pm cutoff and skips Sundays/Christmas", () => {
  const s = { cutoff_time: "16:00", delivery_days: 1 };
  assert.equal(arrivalDate("2026-12-15", 15 * 60, s), "2026-12-16"); // Tue before 4pm -> Wed
  assert.equal(arrivalDate("2026-12-15", 17 * 60, s), "2026-12-17"); // after 4pm -> Thu
  assert.equal(arrivalDate("2026-12-12", 10 * 60, s), "2026-12-14"); // Sat -> (Sun) -> Mon
  assert.equal(arrivalDate("2026-12-24", 10 * 60, s), "2026-12-26"); // no Christmas delivery
});

test("orderInvoices groups lines per supplier, due delivery + 30", () => {
  const inv = orderInvoices([{ supplier: "A", total: 100 }, { supplier: "A", total: 50 }, { supplier: "B", total: 10 }], { A: "2026-12-14", B: "2026-12-15" });
  assert.equal(inv.length, 2);
  assert.equal(inv[0].amount, 150);
  assert.equal(inv[0].due_on, "2027-01-13");
  assert.deepEqual(validateAll("Invoice", inv), []);
});

test("stockoutDate finds the first day the shelf goes negative", () => {
  assert.equal(stockoutDate(5, [2, 2, 2], "2026-12-13"), "2026-12-15");
  assert.equal(stockoutDate(50, [2, 2, 2], "2026-12-13"), null);
});

// ---- suggestOrder ----
const today = "2026-12-14"; // Monday
const fc = flatForecast(today, 40, 1000);
const products = [
  { sku: "A", name: "Wine A", category: "wine_red", case_size: 12, cost: 10, price: 20, stock: 4 },
  { sku: "B", name: "Wine B", category: "wine_white", case_size: 6, cost: 10, price: 20, stock: 100 },
  { sku: "C", name: "Gin C", category: "spirits", case_size: 6, cost: 10, price: 20, stock: 0 },
];
const vel = [
  { sku: "A", category: "wine_red", per_day_next_4w_last_year: 3, per_day_last_8w: 3 },
  { sku: "B", category: "wine_white", per_day_next_4w_last_year: 1, per_day_last_8w: 1 },
  { sku: "C", category: "spirits", per_day_next_4w_last_year: 1, per_day_last_8w: 1 },
];
const sp = (sku, supplier, price, extra = {}) => ({ sku, supplier, price_per_btl: price, case_size: sku === "A" ? 12 : 6, min_order_usd: 0, cutoff_time: "16:00", delivery_days: 1, ...extra });
const baseOrder = (over = {}) => ({ today, nowMin: 600, forecastDays: fc, products, skuVelocity: vel, supplierPrices: [sp("A", "Cheap", 10), sp("A", "Dear", 12), sp("B", "Cheap", 10), sp("C", "Cheap", 9)], store: STORE, lyRevenue: (n) => n * 1000, ...over });

test("suggestOrder: whole cases, skips well-stocked items, picks the cheapest distributor", () => {
  const o = suggestOrder(baseOrder());
  const a = o.lines.find((l) => l.sku === "A");
  assert.ok(a, "A should be ordered");
  assert.equal(a.supplier, "Cheap");
  // demand 3/day over 7+1+1 days + 1 safety day = 30 bottles, minus 4 in stock = 26 -> 3 cases of 12
  assert.equal(a.cases, 3);
  assert.equal(a.total, 3 * 12 * 10);
  assert.ok(!o.lines.find((l) => l.sku === "B"), "B has 100 on hand");
  assert.deepEqual(validateAll("OrderLine", o.lines), []);
  assert.equal(o.total, o.lines.reduce((s, l) => s + l.total, 0));
});

test("suggestOrder: a slow distributor that arrives after the stock-out loses to a faster one", () => {
  const o = suggestOrder(baseOrder({ supplierPrices: [sp("A", "Slow", 8, { delivery_days: 7 }), sp("A", "Fast", 11), sp("C", "Cheap", 9)] }));
  assert.equal(o.lines.find((l) => l.sku === "A").supplier, "Fast");
});

test("suggestOrder: an order below a distributor's minimum is held back, not placed", () => {
  const o = suggestOrder(baseOrder({ supplierPrices: [sp("A", "Cheap", 10), sp("C", "Pricey Min", 9, { min_order_usd: 5000 })] }));
  assert.ok(!o.lines.find((l) => l.supplier === "Pricey Min"));
  assert.ok(o.deferred.find((l) => l.sku === "C"));
});

test("suggestOrder: trims so projected cash never goes below the floor", () => {
  const cashCheck = (lines) => {
    const arrivals = Object.fromEntries(lines.map((l) => [l.supplier, l.arrives]));
    const p = projectCash({ today, startingCash: 0, forecastDays: fc, invoices: [], store: STORE, horizon: 45, extraInvoices: orderInvoices(lines, arrivals) });
    return { ok: p.low_point.balance >= 0, worst: p.low_point };
  };
  const free = suggestOrder(baseOrder());
  const capped = suggestOrder(baseOrder({ cashCheck }));
  assert.equal(capped.capped_by_cash, false); // $1,000/day of sales easily covers the order invoices
  // now make cash tight: only the urgent line may survive, and the projection must stay >= 0
  const tight = suggestOrder(baseOrder({ cashCheck: (lines) => { const t = lines.reduce((s, l) => s + l.total, 0); return { ok: t <= 400, worst: { date: "2027-01-13", balance: 400 - t } }; } }));
  assert.ok(tight.capped_by_cash);
  assert.ok(tight.total <= 400, `total ${tight.total}`);
  assert.ok(tight.total < free.total);
  assert.ok(tight.deferred.length + tight.lines.length >= 1);
});

test("buildCards: stable ids, schema-valid, one bills card, no cash-guard or order cards", () => {
  const p = projectCash({ today, startingCash: 1500, forecastDays: fc, invoices: [{ id: "I1", supplier: "X", amount: 500, delivered_on: "2026-11-16", due_on: "2026-12-16", status: "scheduled" }], store: STORE, horizon: 28 });
  const order = suggestOrder(baseOrder());
  const args = { today, now: "2026-12-14T15:00:00Z", forecast: { days: fc }, cash: p, order, invoices: [{ id: "I1", supplier: "X", amount: 500, delivered_on: "2026-11-16", due_on: "2026-12-16", status: "scheduled" }], store: STORE };
  const c1 = buildCards(args), c2 = buildCards({ ...args, now: "2026-12-14T16:00:00Z" });
  assert.deepEqual(c1.map((c) => c.id), c2.map((c) => c.id));
  assert.deepEqual(validateAll("AgentCard", c1), []);
  const bills = c1.find((c) => c.id.startsWith("bills-"));
  assert.deepEqual(bills.payload.invoices.map((i) => i.id), ["I1"]);
  assert.equal(c1.filter((c) => c.type === "payment").length, 1); // one card for the week, not one per invoice
  assert.ok(!c1.some((c) => /is moving/.test(c.title)));
  assert.ok(!c1.some((c) => c.type === "cash_warning")); // no cash-guard card: the feed is bills (30-day rule) + trends
  assert.equal(firstShortfall(p.days, 1e9)?.date, today);
});

test("buildForecast with under a year of history: recent weeks, no fake closed days, Christmas closed", () => {
  const daily = [];
  for (let d = "2026-09-01"; d <= "2026-12-11"; d = addDays(d, 1)) daily.push({ date: d, revenue: 1000, walkin: 900, online: 100, private: 0, cat: {} });
  const dry = daily.map((d) => ({ date: d.date, precip_mm: 0, temp_max_f: 50 }));
  const f = buildForecast({ daily, weatherHistory: dry, today: "2026-12-12", days: 20 });
  const by = Object.fromEntries(f.days.map((d) => [d.date, d]));
  assert.equal(by["2026-12-14"].revenue, 1000);
  assert.match(by["2026-12-14"].why, /last 4 weeks/);
  assert.equal(by["2026-12-25"].revenue, 0);
  assert.equal(f.trend_vs_last_year, null);
  assert.ok(f.days.every((d) => Number.isFinite(d.revenue)));
});

test("buildForecast with ~14 months: uses last year only, not zeros for missing older years", () => {
  const daily = [];
  for (let d = "2025-10-01"; d <= "2026-12-11"; d = addDays(d, 1)) daily.push({ date: d, revenue: d.endsWith("12-25") ? 0 : 1000, walkin: d.endsWith("12-25") ? 0 : 1000, online: 0, private: 0, cat: {} });
  const dry = daily.map((d) => ({ date: d.date, precip_mm: 0, temp_max_f: 50 }));
  const f = buildForecast({ daily, weatherHistory: dry, today: "2026-12-12", days: 10 });
  assert.ok(f.days.every((d) => d.revenue === 1000), f.days.map((d) => d.revenue).join(","));
  assert.match(f.days[0].why, /last 1 year:/);
});

test("buildTrends: every trend cites sources; region trends add the owner's own numbers", async () => {
  const { buildTrends } = await import("../../shared/brain/trends.js");
  const market = { items: [
    { id: "flatiron-Etna & Sicily", kind: "nearby", region: "Etna & Sicily", direction: "up", weight: 2, stat: "48% sold", detail: "11 of 23", sources: [{ title: "Terre Nere Etna Rosso", publisher: "Flatiron", url: "https://x/1" }] },
    { id: "press-no_low", kind: "press", theme: "Non-alcoholic wine", category: "other", direction: "up", weight: 2, stat: "+18%", sources: [{ title: "A", publisher: "vinepair.com", url: "https://x/2", quote: "rose 18%" }, { title: "B", publisher: "forbes.com", url: "https://x/3", quote: "up" }] },
  ] };
  const skus = [{ sku: "R1", name: "Terre Nere Etna Rosso 2022", per_day_last_4w: 2, per_day_same_4w_last_year: 1 }];
  const catalog = [{ sku: "R1", name: "Terre Nere Etna Rosso 2022", stock: 5 }];
  const t = buildTrends({ market, skus, daily: [], catalog, salesFile: "sales.csv" });
  assert.equal(t.length, 2);
  assert.ok(t.every((x) => x.sources.length >= 1 && x.sources.every((s) => s.title && s.publisher)));
  const etna = t.find((x) => x.name === "Etna & Sicily");
  assert.equal(etna.you.change, 100);
  assert.equal(etna.you.carry, 1);
  assert.ok(etna.sources.some((s) => s.publisher === "You"));
});
