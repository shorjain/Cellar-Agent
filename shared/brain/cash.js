// Daily projection of the two flows Cellar Agent manages: sales the store RECEIVES (forecast sales, net of
// card fees, landing the next day) vs money OWED to suppliers (every unpaid invoice on its due date).
// Rent, payroll and taxes are out of scope: settings.supplier_share is the part of each sale kept for suppliers,
// and the starting balance is the money already set aside for suppliers.
// NY SLA: an invoice not paid within 30 days of delivery puts the store on the delinquent list (COD only),
// so the plan pays each invoice ON its due date (not early: cash stays in the account longest).
import { addDays, daysBetween, r2, sum } from "./util.js";

/**
 * @param {object} o
 * @param {string} o.today
 * @param {number} o.startingCash     money available for suppliers this morning
 * @param {Array} o.forecastDays      ForecastDay[] covering today+1 .. today+horizon
 * @param {Array} o.invoices          Invoice[]
 * @param {object} o.store            settings.json (card_fee_rate)
 * @param {number} [o.horizon=28]
 * @param {Array} [o.extraInvoices]   hypothetical invoices (e.g. a suggested order) to test
 */
export function projectCash({ today, startingCash, forecastDays, invoices, store, horizon = 28, extraInvoices = [] }) {
  const fc = new Map(forecastDays.map((d) => [d.date, d]));
  const end = addDays(today, horizon);
  const open = [...invoices, ...extraInvoices].filter((i) => i.status !== "paid" && i.status !== "failed");
  const overdue = open.filter((i) => i.due_on < today);
  let bal = startingCash;
  const days = [];
  for (let d = today; d <= end; d = addDays(d, 1)) {
    const f = fc.get(d);
    // sales received, net of card fees, times the share the owner sets aside for suppliers
    // (the rest of each sale pays rent, payroll and taxes, which Cellar Agent doesn't manage)
    const inflow = f ? r2(f.revenue * (1 - (store.card_fee_rate || 0)) * (store.supplier_share ?? 1)) : 0;
    const due = open.filter((i) => i.due_on === d || (d === today && i.due_on < today));
    const outflow = r2(sum(due.map((i) => i.amount)));
    bal = r2(bal + inflow - outflow);
    days.push({ date: d, inflow: Math.round(inflow), outflow, balance: bal, invoices_due: due.map((i) => i.id), fixed: [] });
  }
  const low = days.reduce((m, x) => (x.balance < m.balance ? x : m), days[0]);
  return { days, low_point: { date: low.date, balance: low.balance }, overdue: overdue.map((i) => i.id), end };
}

/**
 * How far a week's sales land from what the forecast method would have said, from the owner's own history:
 * for each of the last `weeks` weeks, actual ÷ (same week last year × the 4-week trend before it).
 * Returns the 10th and 90th percentile of that ratio: a slow week and a strong week. Scales the forecast's
 * sales into a likely range on the Finances chart. Falls back to ±15% without a year and a bit of history.
 */
export function salesBand(daily, { weeks = 52 } = {}) {
  const rev = new Map(daily.map((d) => [d.date, d.revenue]));
  const span = (from, n) => { let s = 0; for (let i = 0; i < n; i++) s += rev.get(addDays(from, i)) || 0; return s; };
  const last = daily.at(-1)?.date;
  const ratios = [];
  for (let k = weeks; k >= 1 && last; k--) {
    const start = addDays(last, -7 * k + 1);
    const ly = span(addDays(start, -364), 7);
    const recent = span(addDays(start, -28), 28), recentLy = span(addDays(start, -28 - 364), 28);
    if (ly > 0 && recent > 0 && recentLy > 0) ratios.push(span(start, 7) / (ly * (recent / recentLy)));
  }
  if (ratios.length < 8) return { low: 0.85, high: 1.15, weeks: ratios.length, fallback: true };
  ratios.sort((a, b) => a - b);
  const q = (p) => ratios[Math.round(p * (ratios.length - 1))];
  return { low: r2(Math.min(1, q(0.1))), high: r2(Math.max(1, q(0.9))), weeks: ratios.length };
}

/** First day the balance drops below `floor`, or null. */
export const firstShortfall = (days, floor = 0) => days.find((d) => d.balance < floor) || null;

/** Invoice that a set of order lines would create per supplier (due delivery + terms). */
export function orderInvoices(lines, arrivalBySupplier, terms = 30) {
  const by = {};
  for (const l of lines) by[l.supplier] = (by[l.supplier] || 0) + l.total;
  return Object.entries(by).map(([supplier, amount], i) => ({
    id: `PENDING-${i + 1}`, supplier, amount: r2(amount), delivered_on: arrivalBySupplier[supplier],
    due_on: addDays(arrivalBySupplier[supplier], terms), status: "scheduled",
  }));
}
export { daysBetween };
