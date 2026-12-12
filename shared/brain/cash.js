// Daily cash projection: starting bank balance + card settlements of forecast sales
// - operating expenses - rent - quarterly NY sales tax - every unpaid distributor invoice on its due date.
// NY SLA: an invoice not paid within 30 days of delivery puts the store on the delinquent list (COD only),
// so the plan pays each invoice ON its due date (not early: cash stays in the account longest).
import { addDays, daysBetween, r2, sum } from "./util.js";

/** NYS quarterly sales tax: periods Mar-May, Jun-Aug, Sep-Nov, Dec-Feb; due the 20th after (next business day). */
export function salesTaxDue(daily, rate, from, to) {
  const out = [];
  const byDate = new Map(daily.map((d) => [d.date, d.revenue]));
  for (let y = +from.slice(0, 4) - 1; y <= +to.slice(0, 4); y++) {
    for (const [endMonth, dueMonth] of [[5, 6], [8, 9], [11, 12], [2, 3]]) {
      const dueYear = endMonth === 2 ? y + 1 : y;
      let due = `${dueYear}-${String(dueMonth).padStart(2, "0")}-20`;
      const wd = new Date(due + "T12:00:00Z").getUTCDay();
      if (wd === 0) due = addDays(due, 1); else if (wd === 6) due = addDays(due, 2);
      if (due < from || due > to) continue;
      const endY = endMonth === 2 ? y + 1 : y;
      const start = new Date(Date.UTC(endY, endMonth - 3, 1)).toISOString().slice(0, 10);
      const end = addDays(new Date(Date.UTC(endY, endMonth, 1)).toISOString().slice(0, 10), -1);
      let taxable = 0;
      for (let d = start; d <= end; d = addDays(d, 1)) taxable += byDate.get(d) || 0;
      if (taxable > 0) out.push({ date: due, label: `NYS sales tax (${start.slice(0, 7)} to ${end.slice(0, 7)})`, amount: r2(taxable * rate) });
    }
  }
  return out;
}

export function rentDue(rent, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (+d.slice(8) === rent.day_of_month) out.push({ date: d, label: "Rent", amount: rent.amount });
  return out;
}

/**
 * @param {object} o
 * @param {string} o.today
 * @param {number} o.startingCash     bank balance this morning
 * @param {Array} o.forecastDays      ForecastDay[] covering today+1 .. today+horizon
 * @param {Array} o.invoices          Invoice[]
 * @param {Array} [o.fixed]           [{date,label,amount}] rent, sales tax, ...
 * @param {object} o.store            store.json (daily_opex, card_fee_rate, sales_tax_rate)
 * @param {number} [o.horizon=28]
 * @param {Array} [o.extraInvoices]   hypothetical invoices (e.g. a suggested order) to test
 */
export function projectCash({ today, startingCash, forecastDays, invoices, fixed = [], store, horizon = 28, extraInvoices = [] }) {
  const fc = new Map(forecastDays.map((d) => [d.date, d]));
  const end = addDays(today, horizon);
  const open = [...invoices, ...extraInvoices].filter((i) => i.status !== "paid" && i.status !== "failed");
  const overdue = open.filter((i) => i.due_on < today);
  let bal = startingCash;
  const days = [];
  for (let d = today; d <= end; d = addDays(d, 1)) {
    const f = fc.get(d);
    // card sales settle next day; customers pay sales tax on top, which sits in the account until the quarterly filing
    const inflow = f ? r2(f.revenue * (1 + store.sales_tax_rate) * (1 - store.card_fee_rate)) : 0;
    const due = open.filter((i) => i.due_on === d || (d === today && i.due_on < today));
    const fx = fixed.filter((x) => x.date === d);
    const outflow = r2(store.daily_opex + sum(due.map((i) => i.amount)) + sum(fx.map((x) => x.amount)));
    bal = r2(bal + inflow - outflow);
    days.push({ date: d, inflow: Math.round(inflow), outflow, balance: bal, invoices_due: due.map((i) => i.id), fixed: fx.map((x) => x.label) });
  }
  const low = days.reduce((m, x) => (x.balance < m.balance ? x : m), days[0]);
  return { days, low_point: { date: low.date, balance: low.balance }, overdue: overdue.map((i) => i.id), end };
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
