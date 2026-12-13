// Suggested order: forecast demand - stock -> whole cases -> cheapest supplier that delivers before the shelf runs out
// (respecting each distributor's cutoff, e.g. 4pm for next-day) -> meet each distributor's minimum order
// -> trim so projected cash never goes below the floor on any day, including the new invoices' due dates.
import { addDays, daysBetween, dow, r2, sum, toMinutes, usd, fmtDay } from "./util.js";

/** Day the order arrives if placed now: before the cutoff it counts as today's order. No Sunday or Christmas deliveries. */
export function arrivalDate(today, nowMin, s) {
  const orderDay = nowMin < toMinutes(s.cutoff_time) ? today : addDays(today, 1);
  let d = addDays(orderDay, s.delivery_days);
  while (dow(d) === 0 || d.slice(5) === "12-25" || d.slice(5) === "01-01") d = addDays(d, 1);
  return d;
}

/**
 * Bottles each SKU will sell from tomorrow over `nDays`, plus the day its shelf runs out.
 * Rate = same weeks last year (per SKU) scaled by how this year's forecast compares, nudged by trend signals.
 */
export function skuDemand({ sku, forecastDays, lyRevenueWindow, nDays, signals = [] }) {
  const win = forecastDays.slice(0, nDays);
  const fcRev = sum(win.map((d) => d.revenue));
  const scale = lyRevenueWindow > 0 ? fcRev / lyRevenueWindow : 1;
  const baseRate = sku.per_day_next_4w_last_year > 0 ? sku.per_day_next_4w_last_year : sku.per_day_last_8w;
  const skuSig = signals.find((s) => s.sku === sku.sku);
  const catSig = signals.filter((s) => !s.sku && s.category === sku.category).reduce((a, s) => a + s.score, 0);
  const sigMult = 1 + 0.2 * (skuSig?.score || 0) + 0.1 * Math.max(-1, Math.min(1, catSig));
  const total = baseRate * nDays * scale * sigMult;
  // spread over days in proportion to forecast revenue (NYE sells more than a rainy Tuesday)
  const perDay = win.map((d) => (fcRev > 0 ? (total * d.revenue) / fcRev : total / nDays));
  return { total, perDay, scale, sigMult, skuSig };
}

export function stockoutDate(stock, perDay, start) {
  let left = stock;
  for (let i = 0; i < perDay.length; i++) { left -= perDay[i]; if (left < 0) return addDays(start, i); }
  return null;
}

/**
 * @param {object} o
 * @param {string} o.today
 * @param {number} o.nowMin              minutes since midnight NY
 * @param {Array}  o.forecastDays        extended forecast (>= coverage+lead days)
 * @param {number} o.lyRevenue(nDays)    fn -> last-year revenue for the same window
 * @param {Array}  o.products            Product[] with stock
 * @param {Array}  o.skuVelocity         sku_velocity.json skus
 * @param {Array}  o.supplierPrices      SupplierPrice[]
 * @param {Array}  o.signals             TrendSignal[]
 * @param {object} o.store               settings.json
 * @param {(invoices:Array)=>{ok:boolean, worst:{date,balance}}} [o.cashCheck]  projected cash with these invoices added
 */
export function suggestOrder(o) {
  const { today, nowMin, forecastDays, products, skuVelocity, supplierPrices, signals = [], store } = o;
  const cover = store.order.coverage_days, safety = store.order.safety_days;
  const vel = new Map(skuVelocity.map((s) => [s.sku, s]));
  const pricesBy = new Map();
  for (const sp of supplierPrices) (pricesBy.get(sp.sku) || pricesBy.set(sp.sku, []).get(sp.sku)).push(sp);

  // 1. needs
  const needs = [];
  for (const p of products) {
    const offers = pricesBy.get(p.sku);
    const v = vel.get(p.sku);
    if (!offers?.length || !v) continue;
    const horizon = cover + Math.max(...offers.map((s) => s.delivery_days)) + 1;
    const dem = skuDemand({ sku: v, forecastDays, lyRevenueWindow: o.lyRevenue(horizon), nDays: horizon, signals });
    const avgDay = dem.total / horizon;
    const need = Math.ceil(dem.total + safety * avgDay - p.stock);
    if (need <= 0) continue;
    const out = stockoutDate(p.stock, dem.perDay, addDays(today, 1));
    // 2. supplier: cheapest whose delivery lands before the shelf runs out; else the fastest
    const cands = offers.map((s) => ({ ...s, arrival: arrivalDate(today, nowMin, s) }));
    const inTime = cands.filter((c) => !out || c.arrival <= out);
    const pool = inTime.length ? inTime : [...cands].sort((a, b) => (a.arrival < b.arrival ? -1 : 1)).slice(0, 1);
    const best = [...pool].sort((a, b) => a.price_per_btl - b.price_per_btl)[0];
    needs.push({ p, v, dem, need, out, cands, best, alts: cands.filter((c) => c.supplier !== best.supplier) });
  }

  const mkLine = (n, s, cases) => {
    const others = n.cands.filter((c) => c.supplier !== s.supplier).sort((a, b) => a.price_per_btl - b.price_per_btl)[0];
    const peak = n.dem.skuSig ? ` · ${n.dem.skuSig.reason}` : "";
    return {
      sku: n.p.sku, name: n.p.name, supplier: s.supplier, cases, case_size: s.case_size, unit_price: s.price_per_btl,
      total: r2(cases * s.case_size * s.price_per_btl),
      reason: `Sells ~${Math.round(n.dem.total)} btl in the next ${Math.round(n.dem.perDay.length)} days, ${n.p.stock} on hand` +
        (n.out ? `, runs out ${fmtDay(n.out)}` : "") + `. ${s.supplier} is ${others ? `cheapest that delivers in time ($${s.price_per_btl} vs $${others.price_per_btl})` : "the only distributor listed"}, arrives ${fmtDay(s.arrival)}${peak}`,
      arrives: s.arrival, runs_out: n.out, needed_btl: n.need,
      stock: n.p.stock, demand_per_day: Math.round((n.dem.total / n.dem.perDay.length) * 100) / 100,
      price_basis: s.price_basis || "sample",
    };
  };
  let lines = needs.map((n) => mkLine(n, n.best, Math.ceil(n.need / n.best.case_size)));
  const deferred = [];
  const notes = [];

  // 3. distributor minimums: move a line to a distributor that already meets its minimum (<= 8% dearer), else top up, else defer
  const minOf = (sup) => supplierPrices.find((x) => x.supplier === sup)?.min_order_usd || 0;
  const totals = () => lines.reduce((m, l) => ((m[l.supplier] = (m[l.supplier] || 0) + l.total), m), {});
  for (let pass = 0; pass < 3; pass++) {
    const t = totals();
    for (const sup of Object.keys(t).filter((s) => t[s] < minOf(s))) {
      const mine = lines.filter((l) => l.supplier === sup);
      const cur = totals();
      let moved = 0;
      for (const l of mine) {
        const n = needs.find((x) => x.p.sku === l.sku);
        const alt = n.cands.filter((c) => c.supplier !== sup && (cur[c.supplier] || 0) >= minOf(c.supplier) && c.price_per_btl <= l.unit_price * 1.08 && (!n.out || c.arrival <= n.out))
          .sort((a, b) => a.price_per_btl - b.price_per_btl)[0];
        if (alt) { lines = lines.map((x) => (x === l ? mkLine(n, alt, Math.ceil(n.need / alt.case_size)) : x)); moved++; }
      }
      if (moved === mine.length) { notes.push(`Moved ${sup} items to distributors already over their minimum`); continue; }
      const still = lines.filter((l) => l.supplier === sup);
      const gap = minOf(sup) - sum(still.map((l) => l.total));
      if (gap <= 0) continue;
      const unit = still.sort((a, b) => b.needed_btl - a.needed_btl)[0];
      const casePrice = unit.case_size * unit.unit_price;
      const extraCases = Math.ceil(gap / casePrice);
      // top up only with stock that sells within ~a month (no dead inventory)
      const n = needs.find((x) => x.p.sku === unit.sku);
      if ((unit.cases + extraCases) * unit.case_size <= n.dem.total * 2.2 + n.p.stock * 0) {
        lines = lines.map((x) => (x === unit ? { ...x, cases: x.cases + extraCases, total: r2((x.cases + extraCases) * casePrice), reason: x.reason + ` · +${extraCases} case${extraCases > 1 ? "s" : ""} to reach ${sup}'s ${usd(minOf(sup))} minimum` } : x));
      } else {
        for (const l of still) deferred.push({ ...l, why: `${sup} minimum is ${usd(minOf(sup))}; only ${usd(sum(still.map((x) => x.total)))} needed now` });
        lines = lines.filter((l) => l.supplier !== sup);
      }
    }
  }

  // 4. cash: never let the projected balance go below the floor, including when these invoices come due
  let capped = false, cash = null;
  if (o.cashCheck) {
    const urgency = (l) => (l.runs_out ? daysBetween(today, l.runs_out) : 99);
    // days of sales a line covers after it arrives; never trim below lead time + safety stock
    const minDays = safety + 2;
    const coverDays = (l, cases) => (l.stock + cases * l.case_size) / Math.max(0.01, l.demand_per_day) - Math.max(0, daysBetween(today, l.arrives));
    const setCases = (l, cases) => ({ ...l, cases, total: r2(cases * l.case_size * l.unit_price), reason: l.reason.replace(/ · trimmed.*$/, "") + " · trimmed to protect cash" });
    for (let guard = 0; guard < 500; guard++) {
      cash = o.cashCheck(lines);
      if (cash.ok || !lines.length) break;
      capped = true;
      // 1) shave a case off the line with the most cover to spare (everyone keeps enough to reach the next delivery)
      const shavable = lines.filter((l) => l.cases > 1 && coverDays(l, l.cases - 1) >= minDays)
        .sort((a, b) => coverDays(b, b.cases - 1) - coverDays(a, a.cases - 1));
      if (shavable.length) { const l = shavable[0]; lines = lines.map((x) => (x === l ? setCases(x, x.cases - 1) : x)); continue; }
      // 2) still short: hold back the least urgent item entirely
      const l = [...lines].sort((a, b) => urgency(b) - urgency(a) || b.total - a.total)[0];
      deferred.push({ ...l, why: `held back so cash stays above ${usd(store.cash_floor ?? 0)} (lowest ${usd(cash.worst.balance)} on ${fmtDay(cash.worst.date)})` });
      lines = lines.filter((x) => x !== l);
    }
    // dropping lines can push a distributor under its minimum again
    const t = totals();
    for (const sup of Object.keys(t).filter((s) => t[s] < minOf(s))) {
      for (const l of lines.filter((x) => x.supplier === sup)) deferred.push({ ...l, why: `below ${sup}'s ${usd(minOf(sup))} minimum after the cash cap` });
      lines = lines.filter((x) => x.supplier !== sup);
    }
    if (o.cashCheck && lines.length) cash = o.cashCheck(lines);
  }

  const by = totals();
  const arrivals = Object.fromEntries(lines.map((l) => [l.supplier, l.arrives]));
  const cutoffs = [...new Set(lines.map((l) => supplierPrices.find((x) => x.supplier === l.supplier)?.cutoff_time).filter(Boolean))].sort();
  return {
    lines: lines.sort((a, b) => (a.runs_out || "9") < (b.runs_out || "9") ? -1 : 1),
    total: r2(sum(lines.map((l) => l.total))),
    by_supplier: Object.entries(by).map(([supplier, total]) => ({ supplier, total: r2(total), min_order_usd: minOf(supplier), meets_min: total >= minOf(supplier), arrives: arrivals[supplier] })),
    deferred,
    capped_by_cash: capped,
    cash_after: cash ? cash.worst : null,
    cutoff_time: cutoffs[0] || store.order.cutoff_time,
    notes,
  };
}
