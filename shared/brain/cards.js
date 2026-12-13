// Turns forecast + cash + order + signals into AgentCards for the owner's feed. Ids are stable for the same
// situation (so an approval in the UI sticks across refreshes) and change when the situation changes.
import { addDays, daysBetween, fmtDay, r0, sum, usd } from "./util.js";

const card = (o, now) => ({ actions: ["approve", "edit", "skip"], created_at: now, status: "pending", ...o });

export function buildCards({ today, now, forecast, cash, order, invoices, signals = [], competitor = null, store }) {
  const cards = [];
  const cushion = store.cushion_usd ?? 0;
  const invById = new Map(invoices.map((i) => [i.id, i]));

  // ---- cash warning: lowest balance in the next 4 weeks is under the cushion ----
  const low = cash.low_point;
  if (low.balance < cushion) {
    const from = addDays(low.date, -6);
    const week = cash.days.filter((d) => d.date >= from && d.date <= low.date);
    const dueIds = week.flatMap((d) => d.invoices_due);
    const dueAmt = sum(dueIds.map((id) => invById.get(id)?.amount || 0));
    const salesWeek = sum(forecast.days.filter((d) => d.date >= from && d.date <= low.date).map((d) => d.revenue));
    const keptWeek = sum(week.map((d) => d.inflow));
    const holdUntil = addDays(low.date, 2);
    cards.push(card({
      id: `cash-${low.date}`, type: "cash_warning",
      title: low.balance < 0 ? `Cash runs out on ${fmtDay(low.date)}` : `Cash gets tight on ${fmtDay(low.date)}`,
      // (low may be past the 4-week view: invoices already delivered are known commitments)
      body: `${dueIds.length} bills (${usd(dueAmt)}) come due the week of ${fmtDay(from)}, but that week's sales leave only ~${usd(keptWeek)} for suppliers. ` +
        `Approve and I'll pay each bill on its due date (not early) and hold non-urgent reorders until ${fmtDay(holdUntil)}.`,
      amount: low.balance,
      payload: { low_point: low, invoices_due: dueIds, cushion, suggestion: "Pay on due dates, not early; hold non-urgent reorders until the low point passes", hold_until: holdUntil },
    }, now));
  }

  // ---- order ----
  if (order.lines.length) {
    const nye = forecast.days.slice(0, 21).find((d) => d.date.endsWith("12-31"));
    const arrive = order.by_supplier.map((s) => s.arrives).sort();
    const cutoffMsg = `Approve before ${order.cutoff_time.replace(/^(\d+):00$/, (_, h) => `${h % 12 || 12}${h >= 12 ? "pm" : "am"}`)}`;
    cards.push(card({
      id: `order-${today}-${order.lines.length}-${Math.round(order.total)}`, type: "order",
      title: `${nye ? "Holiday + NYE" : "Next 2 weeks"} order: ${order.lines.length} item${order.lines.length > 1 ? "s" : ""}, ${usd(order.total)}`,
      body: `Cheapest distributor for each item that still arrives before it runs out. ${cutoffMsg} for delivery ${fmtDay(arrive[0])}.` +
        (order.capped_by_cash ? ` Kept small enough that supplier money stays above $0 when these bills come due.` : "") +
        (order.deferred.length ? ` ${order.deferred.length} item${order.deferred.length > 1 ? "s" : ""} held back until cash frees up.` : ""),
      amount: order.total,
      payload: { lines: order.lines, by_supplier: order.by_supplier, cutoff_time: order.cutoff_time, deferred: order.deferred, capped_by_cash: order.capped_by_cash, cash_after: order.cash_after, why_summary: order.why_summary, meta: order.meta },
    }, now));
  }

  // ---- this week's bills: one card, one approval ----
  const weekEnd = addDays(today, 7);
  const soon = invoices.filter((i) => i.status !== "paid" && i.due_on >= today && i.due_on <= weekEnd).sort((a, b) => (a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : b.amount - a.amount));
  if (soon.length) {
    const total = sum(soon.map((i) => i.amount));
    const suppliers = new Set(soon.map((i) => i.supplier)).size;
    cards.push(card({
      id: `bills-${today}-${soon.length}-${Math.round(total)}`, type: "payment",
      title: `This week's bills: ${soon.length} invoice${soon.length > 1 ? "s" : ""}`,
      body: `${suppliers} supplier${suppliers > 1 ? "s" : ""}, due ${fmtDay(soon[0].due_on)} to ${fmtDay(soon.at(-1).due_on)}. Each one is due 30 days after delivery under NY law. Approve once and I'll pay them all. Payments are mocked in this demo.`,
      amount: r0(total), actions: ["approve", "skip"],
      payload: { invoices: soon, week_end: weekEnd },
    }, now));
  }

  // ---- trends: strongest web/competitor category signal + one product-level competitor signal ----
  // trends only show up when they ask for a decision (category trends already shape the forecast and order)
  const undercut = competitor?.price_matches?.filter((m) => m.diff > 2).sort((a, b) => b.diff - a.diff)[0];
  if (undercut) {
    cards.push(card({
      id: `comp-${undercut.sku}-${undercut.their_price}`, type: "trend",
      title: `${undercut.store.split(" ")[0]} is ${usd(undercut.diff)} under you on ${undercut.name.replace(/ 750ml$/, "")}`,
      body: `${undercut.store} sells it for ${usd(undercut.their_price)}${undercut.on_sale ? " (on sale)" : ""} vs your ${usd(undercut.our_price)}. Approve to match their price on the shelf tag; skip to keep your margin.`,
      actions: ["approve", "skip"], payload: { match: undercut, signal: { category: "other", score: 0, reason: "competitor price", source_url: undercut.url } },
    }, now));
  } else {
    const sold = signals.find((s) => s.sku && s.source === "competitor");
    if (sold) cards.push(card({ id: `comp-${sold.sku}`, type: "trend", title: "Selling next door", body: sold.reason, actions: ["approve", "skip"], payload: { signal: sold } }, now));
  }

  // ---- rain in the next 7 days (live forecast only) ----
  const rain = forecast.days.slice(0, 7).find((d) => d.weather.source === "open-meteo" && d.factors.weather_walkin <= 0.75 && d.revenue > 0);
  if (rain) {
    cards.push(card({
      id: `rain-${rain.date}`, type: "info",
      title: `Rain ${fmtDay(rain.date)}: walk-ins down ~${Math.round((1 - rain.factors.weather_walkin) * 100)}%`,
      body: `${rain.weather.precip_prob}% chance of rain (Open-Meteo). On days like this your walk-ins drop by about half, so I expect ${usd(rain.walkin)} walk-in and ${usd(rain.online)} online. Good day to push delivery.`,
      actions: ["approve", "skip"], payload: { source: "open-meteo", forecast_day: rain },
    }, now));
  }
  return cards;
}
