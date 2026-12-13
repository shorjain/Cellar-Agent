// Order planner: the model advises, the owner decides. plannerContext() turns one brain run into a small,
// JSON-safe picture of the shop (each wine's stock, 4-week demand, cheapest supplier, the model's cases, and the
// cash position). scorePlan() then runs ANY plan the owner sets through the same forecast and cash model and grades
// it. Both are pure: the browser re-scores a plan instantly with no server round trip.
//
// The rules:
// - Demand: units each wine sells over the next 4 weeks (skuDemand: same weeks last year x this year's forecast
//   (weather, holidays) x trend signals), spread day by day like the forecast.
// - Sold = min(stock + ordered, demand). Diminishing returns: units beyond 4-week demand earn nothing and only tie
//   up cash, so over-ordering even a fast seller lowers the score.
// - Cash: every open invoice paid on its due date (NY's 30-day rule), plus one new invoice per distributor in the
//   plan, due 30 days after delivery. Sales come in daily; sales lost to a stockout don't.
import { skuDemand, arrivalDate, suggestOrder } from "./order.js";
import { projectCash, orderInvoices } from "./cash.js";
import { addDays, daysBetween, r2, sum, clamp, usd, fmtDay } from "./util.js";

export const PLAN_DAYS = 28; // demand window: the next 4 weeks
const ROWS = 8;

/**
 * Build the planner's picture of the shop from one brain run.
 * @param {object} o {today, nowMin, store, startingCash, forecastDays (extended), invoices, products, skuVelocity,
 *                    supplierPrices, signals, lyRevenue(nDays), order (the brain's suggested order)}
 */
export function plannerContext(o) {
  const { today, nowMin, store, forecastDays, products, skuVelocity, supplierPrices, signals = [] } = o;
  const vel = new Map(skuVelocity.map((s) => [s.sku, s]));
  const offersBy = new Map();
  for (const sp of supplierPrices) (offersBy.get(sp.sku) || offersBy.set(sp.sku, []).get(sp.sku)).push(sp);

  const wines = [];
  for (const p of products) {
    const v = vel.get(p.sku), offers = offersBy.get(p.sku);
    if (!v || !offers?.length || !p.price) continue;
    const dem = skuDemand({ sku: v, forecastDays, lyRevenueWindow: o.lyRevenue(PLAN_DAYS), nDays: PLAN_DAYS, signals });
    const cands = offers.map((s) => ({ ...s, arrives: arrivalDate(today, nowMin, s) })).sort((a, b) => a.price_per_btl - b.price_per_btl);
    const catSig = signals.filter((s) => !s.sku && s.category === p.category).reduce((a, s) => a + s.score, 0);
    wines.push({ p, v, dem, best: cands[0], next: cands[1], trend: (dem.skuSig?.score || 0) + 0.5 * Math.max(0, catSig) });
  }

  // The model's plan for these 4 weeks: the same suggestOrder (cheapest in time, minimums, cash cap), told to cover
  // the whole window instead of the usual two weeks.
  const lead = Math.max(1, ...supplierPrices.map((s) => s.delivery_days));
  const model = suggestOrder({
    ...o, products: wines.map((w) => w.p),
    store: { ...store, order: { ...store.order, coverage_days: Math.max(7, PLAN_DAYS - lead - 1 - (store.order?.safety_days || 0)) } },
  });
  const modelCases = new Map(model.lines.map((l) => [l.sku, l]));

  // 6-10 rows: what the model would buy (biggest first), then the slowest movers on the shelf (the overbuy trap)
  const byValue = (w) => (modelCases.get(w.p.sku)?.total || 0);
  const buying = wines.filter((w) => byValue(w) > 0).sort((a, b) => byValue(b) - byValue(a)).slice(0, ROWS - 2);
  const rest = wines.filter((w) => !buying.includes(w));
  const slow = [...rest].sort((a, b) => a.dem.total / Math.max(1, a.p.stock) - b.dem.total / Math.max(1, b.p.stock)).slice(0, 2);
  const fill = [...rest].filter((w) => !slow.includes(w)).sort((a, b) => b.dem.total * b.p.price - a.dem.total * a.p.price);
  const chosen = [...buying, ...slow, ...fill].slice(0, Math.max(6, Math.min(ROWS, wines.length)));

  // speed vs the typical wine here: Fast = 1.25x the median weekly sales or more, Slow = half or less
  const weekly = chosen.map((w) => w.dem.total / 4).sort((a, b) => a - b);
  const median = weekly[Math.floor(weekly.length / 2)] || 0;
  const fastCut = median * 1.25, slowCut = median * 0.5;
  const items = chosen.map((w) => {
    const line = modelCases.get(w.p.sku);
    const s = line ? { supplier: line.supplier, price: line.unit_price, case_size: line.case_size, arrives: line.arrives } : { supplier: w.best.supplier, price: w.best.price_per_btl, case_size: w.best.case_size, arrives: w.best.arrives };
    const perWeek = w.dem.total / 4;
    const cases = line?.cases || 0;
    const trending = w.trend > 0.15;
    const weeksLeft = perWeek > 0 ? w.p.stock / perWeek : 99;
    const why = cases ? (trending ? "trending" : weeksLeft < 2 ? `runs out in ${Math.max(0, Math.round(weeksLeft * 7))} days` : "covers 4 weeks") : weeksLeft >= 4 ? `${Math.round(weeksLeft)} wks on hand` : "enough for now";
    const cheaper = w.next && w.next.supplier !== s.supplier ? ` (vs $${w.next.price_per_btl})` : "";
    return {
      sku: w.p.sku, name: w.p.name, category: w.p.category, stock: w.p.stock, retail: w.p.price,
      case_size: s.case_size, unit_cost: s.price, supplier: s.supplier, arrives: s.arrives,
      demand: r2(w.dem.total), per_day: w.dem.perDay.map((x) => Math.round(x * 100) / 100),
      per_week: r2(perWeek), weeks_left: Math.round(weeksLeft * 10) / 10,
      speed: perWeek >= fastCut ? "Fast" : perWeek <= slowCut ? "Slow" : "Steady",
      trending, trend_reason: w.dem.skuSig?.reason || null,
      model_cases: cases,
      tags: [`Model: ${cases} case${cases === 1 ? "" : "s"} · ${why}`, `Cheapest at ${s.supplier.replace(/ \(NY\)$/, "")}${cheaper}`],
    };
  });

  // whole weeks, long enough to reach this order's own invoices (delivery + 30 days)
  const horizon = 7 * Math.ceil(Math.max(PLAN_DAYS, lead + 1 + (store.payment_terms_days ?? 30)) / 7);
  return {
    today, horizon, terms: store.payment_terms_days ?? 30,
    store: { card_fee_rate: store.card_fee_rate || 0, supplier_share: store.supplier_share ?? 1, cushion_usd: store.cushion_usd ?? 0 },
    starting_cash: o.startingCash,
    forecast: forecastDays.map((d) => ({ date: d.date, revenue: d.revenue })),
    invoices: o.invoices.filter((i) => i.status !== "paid" && i.status !== "failed").map(({ id, supplier, amount, delivered_on, due_on, status }) => ({ id, supplier, amount, delivered_on, due_on, status })),
    items,
    recommended: Object.fromEntries(items.map((i) => [i.sku, { cases: i.model_cases, include: i.model_cases > 0 }])),
  };
}

/** Units each wine sells and misses day by day, given what's on the shelf. */
function sellThrough(item, units) {
  let left = item.stock + units, sold = 0, missed = 0;
  const lostByDay = item.per_day.map((d) => {
    const s = Math.min(left, d);
    left -= s; sold += s; missed += d - s;
    return d - s;
  });
  return { sold, missed, leftover: left, lostByDay };
}

/** The raw numbers for a plan ({[sku]: {cases, include}}): no grading. */
export function evaluatePlan(ctx, plan) {
  const share = (1 - ctx.store.card_fee_rate) * ctx.store.supplier_share;
  const wines = ctx.items.map((it) => {
    const p = plan[it.sku] || { cases: 0, include: false };
    const cases = p.include ? Math.max(0, Math.round(p.cases || 0)) : 0;
    const units = cases * it.case_size;
    const st = sellThrough(it, units);
    const leftoverFromOrder = Math.min(units, st.leftover); // stock sells first; what's left of the order is dead money
    const soldFromOrder = units - leftoverFromOrder;
    const cost = r2(units * it.unit_cost);
    return {
      sku: it.sku, name: it.name, cases, units, cost, supplier: it.supplier, arrives: it.arrives,
      demand: it.demand, sold: st.sold, missed: st.missed, lostByDay: st.lostByDay,
      revenue: r2(st.sold * it.retail),
      profit: r2(soldFromOrder * it.retail - cost),
      unsold_units: leftoverFromOrder, unsold_usd: r2(leftoverFromOrder * it.unit_cost),
      over_units: Math.max(0, Math.min(units, it.stock + units - it.demand - it.case_size)), // beyond demand + one case of slack
      missed_usd: r2(st.missed * it.retail),
      lost_margin: r2(st.missed * (it.retail - it.unit_cost)),
      trending: it.trending, speed: it.speed, retail: it.retail,
    };
  });
  const orderCost = r2(sum(wines.map((w) => w.cost)));

  // cash: every open invoice + this plan's invoices on their 30-day due dates; sales minus what stockouts lose
  const lines = wines.filter((w) => w.cases > 0).map((w) => ({ supplier: w.supplier, total: w.cost, arrives: w.arrives }));
  const arrivals = {};
  for (const l of lines) arrivals[l.supplier] = !arrivals[l.supplier] || l.arrives > arrivals[l.supplier] ? l.arrives : arrivals[l.supplier];
  const extra = orderInvoices(lines, arrivals, ctx.terms);
  const proj = projectCash({ today: ctx.today, startingCash: ctx.starting_cash, forecastDays: ctx.forecast, invoices: ctx.invoices, store: ctx.store, horizon: ctx.horizon, extraInvoices: extra });
  let lostSoFar = 0;
  const days = proj.days.map((d, i) => {
    const lost = i >= 1 && i <= PLAN_DAYS ? sum(wines.map((w, k) => w.lostByDay[i - 1] * ctx.items[k].retail)) * share : 0;
    lostSoFar += lost;
    return { ...d, inflow: Math.max(0, d.inflow - lost), balance: r2(d.balance - lostSoFar), invoices_due: d.invoices_due };
  });
  const low = days.reduce((m, d) => (d.balance < m.balance ? d : m), days[0]);
  const allInv = [...ctx.invoices, ...extra];
  const shortDay = days.find((d) => d.balance < 0);
  // the bill you'd be short on: the one due that day, or the last one due before it
  const shortInv = shortDay && (allInv.filter((i) => i.due_on === shortDay.date).sort((a, b) => b.amount - a.amount)[0]
    || allInv.filter((i) => i.due_on <= shortDay.date).sort((a, b) => (a.due_on < b.due_on ? 1 : -1))[0]);

  const weeks = [];
  for (let w = 0; w * 7 < days.length - 1; w++) {
    const slice = days.slice(1 + w * 7, 1 + (w + 1) * 7);
    if (!slice.length) break;
    weeks.push({
      start: slice[0].date, end: slice.at(-1).date,
      in: Math.round(sum(slice.map((d) => d.inflow))), out: Math.round(sum(slice.map((d) => d.outflow))),
      balance: Math.round(slice.at(-1).balance), low: Math.round(Math.min(...slice.map((d) => d.balance))),
      danger: slice.some((d) => d.balance < 0),
      plan_bills: Math.round(sum(extra.filter((i) => i.due_on >= slice[0].date && i.due_on <= slice.at(-1).date).map((i) => i.amount))),
    });
  }

  return {
    wines, order_cost: orderCost,
    revenue: r2(sum(wines.map((w) => w.revenue))),
    profit: r2(sum(wines.map((w) => w.profit))),
    unsold_usd: r2(sum(wines.map((w) => w.unsold_usd))),
    missed_usd: r2(sum(wines.map((w) => w.missed_usd))),
    lost_margin: r2(sum(wines.map((w) => w.lost_margin))),
    low_point: { date: low.date, balance: Math.round(low.balance) },
    short: shortDay ? { date: shortDay.date, by: Math.round(-shortDay.balance), invoice: shortInv ? { id: shortInv.id, supplier: shortInv.supplier, due_on: shortInv.due_on, amount: shortInv.amount } : null } : null,
    stockouts: wines.filter((w) => w.missed > 0.5 && (w.trending || w.speed === "Fast")).map((w) => ({ sku: w.sku, name: w.name, missed_units: Math.round(w.missed), missed_usd: Math.round(w.missed_usd) })),
    start_balance: ctx.starting_cash, weeks, new_invoices: extra,
  };
}

/**
 * Grade a plan 0-100. Four parts, each 0..1:
 *  profit   4-week gross profit, minus margin lost to stockouts, vs what the model's plan earns
 *  cash     lowest balance against every invoice deadline (above the cushion = full marks, a cushion short = zero)
 *  demand   stock + order vs 4-week demand per wine, weighted by how much it sells: overbuying slow sellers and
 *           underbuying trending ones cost the most
 *  spread   share of the order in its biggest wine vs the model's mix; mostly-one-wine is cut hard (it also multiplies)
 */
export function scorePlan(ctx, plan) {
  const r = evaluatePlan(ctx, plan);
  const ref = plan === ctx.recommended ? r : evaluatePlan(ctx, ctx.recommended);
  // profit net of the margin a stockout throws away, so "order nothing" isn't free
  const net = (x) => x.profit - x.lost_margin;
  const refNet = Math.max(1000, net(ref));
  const profit = clamp(0.5 + (0.5 * net(r)) / refNet, 0, 1);
  const cushion = Math.max(1000, ctx.store.cushion_usd);
  const cash = clamp((r.low_point.balance + cushion) / (2 * cushion), 0, 1);

  let wsum = 0, pen = 0;
  r.wines.forEach((w, k) => {
    const it = ctx.items[k];
    const weight = Math.max(1, it.demand * it.retail);
    const under = it.demand > 0 ? w.missed / it.demand : 0;
    const over = it.demand > 0 ? w.over_units / it.demand : w.over_units > 0 ? 1 : 0;
    const p = Math.min(1.5, under * (it.trending ? 1.6 : it.speed === "Fast" ? 1.2 : 0.8)) + Math.min(1.5, over * (it.speed === "Slow" ? 1.6 : 1));
    wsum += weight; pen += weight * p;
  });
  const demand = clamp(1 - pen / wsum, 0, 1);
  const topShare = (x) => (x.order_cost > 0 ? Math.max(...x.wines.map((w) => w.cost)) / x.order_cost : 0);
  const top = topShare(r);
  // concentration is judged against the model's own mix: up to its biggest share (+10 pts, at least 45%) is fine,
  // beyond that the score falls fast, and a single-wine order gets zero here
  const allowed = clamp(topShare(ref) + 0.1, 0.45, 0.9);
  const spread = r.order_cost > 0 ? clamp(1 - Math.max(0, top - allowed) / (1 - allowed), 0, 1) ** 1.5 : 1;
  const score = Math.round(100 * (0.3 * profit + 0.25 * cash + 0.3 * demand + 0.15 * spread) * (0.55 + 0.45 * spread));
  return { ...r, score: clamp(score, 0, 100), parts: { profit, cash, demand, spread }, top_share: Math.round(top * 100), verdict: verdictOf(r) };
}

const short = (name) => name.replace(/ (750ml|NV|\d{4})\b.*$/, "").replace(/^(Domaine|Château|Chateau) /, "");
const k = (n) => (Math.abs(n) >= 1000 ? `$${(Math.abs(n) / 1000).toFixed(1)}k` : usd(Math.abs(n)));

/** One plain sentence. */
export function verdictOf(r) {
  if (!r.order_cost) return r.missed_usd > 500 ? `Ordering nothing misses about ${k(r.missed_usd)} of sales over the next 4 weeks.` : "Ordering nothing keeps your cash, and the shelf holds for 4 weeks.";
  const bits = [];
  const worst = [...r.wines].sort((a, b) => b.unsold_usd - a.unsold_usd)[0];
  if (worst?.unsold_usd >= 750) bits.push(`leaves ${k(worst.unsold_usd)} of ${short(worst.name)} unsold`);
  if (r.short) bits.push(`puts you ${k(r.short.by)} short${r.short.invoice ? ` on the ${fmtDay(r.short.invoice.due_on).replace(/^\w+, /, "")} ${r.short.invoice.supplier.replace(/ \(NY\)$/, "")} invoice` : ` on ${fmtDay(r.short.date)}`}`);
  const out = [...r.stockouts].sort((a, b) => b.missed_usd - a.missed_usd)[0];
  if (out?.missed_usd >= 300) bits.push(`runs out of ${short(out.name)}, missing about ${k(out.missed_usd)} of sales`);
  if (!bits.length) return `This plan sells through, covers every invoice with ${k(r.low_point.balance)} to spare, and should earn about ${k(r.profit)}.`;
  const s = bits.length > 1 ? bits.slice(0, -1).join(", ") + " and " + bits.at(-1) : bits[0];
  return `This plan ${s}.`;
}

/** Copy of a plan (for "Reset to recommended"). */
export const clonePlan = (plan) => Object.fromEntries(Object.entries(plan).map(([k2, v]) => [k2, { ...v }]));
export { daysBetween, addDays };
