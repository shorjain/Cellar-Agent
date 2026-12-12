// Turns forecast + cash + order + signals into AgentCards for the owner's feed. Ids are stable for the same
// situation (so an approval in the UI sticks across refreshes) and change when the situation changes.
import { addDays, daysBetween, fmtDay, sum, usd } from "./util.js";

const card = (o, now) => ({ actions: ["approve", "edit", "skip"], created_at: now, status: "pending", ...o });

export function buildCards({ today, now, forecast, cash, order, invoices, signals = [], competitor = null, store }) {
  const cards = [];
  const cushion = store.daily_opex * store.cushion_days;
  const invById = new Map(invoices.map((i) => [i.id, i]));

  // ---- cash warning: lowest balance in the next 4 weeks is under the cushion ----
  const low = cash.low_point;
  if (low.balance < cushion) {
    const from = addDays(low.date, -6);
    const week = cash.days.filter((d) => d.date >= from && d.date <= low.date);
    const dueIds = week.flatMap((d) => d.invoices_due);
    const dueAmt = sum(dueIds.map((id) => invById.get(id)?.amount || 0));
    const fixed = (cash.fixed || []).filter((f) => f.date >= from && f.date <= low.date);
    const salesWeek = sum(forecast.days.filter((d) => d.date >= from && d.date <= low.date).map((d) => d.revenue));
    const drivers = [
      ...fixed.map((f) => `${f.label} ${usd(f.amount)} (${fmtDay(f.date)})`),
      dueIds.length ? `${dueIds.length} distributor invoices ${usd(dueAmt)}` : null,
    ].filter(Boolean);
    const holdUntil = addDays(low.date, 2);
    cards.push(card({
      id: `cash-${low.date}`, type: "cash_warning",
      title: low.balance < 0 ? `Cash runs out on ${fmtDay(low.date)}` : `Cash gets tight on ${fmtDay(low.date)}`,
      // (low may be past the 4-week view: invoices already delivered are known commitments)
      body: `Projected balance bottoms at ${usd(low.balance)} on ${fmtDay(low.date)}${low.balance >= 0 ? `, under your ${usd(cushion)} cushion` : ""}. That week: ${drivers.join(", ")}, while sales are only ~${usd(salesWeek)}. ` +
        `Missing a 30-day due date puts the store on the NY SLA delinquent list (COD only). Approve and I'll pay every invoice on its due date, not early, and hold non-urgent reorders until ${fmtDay(holdUntil)}.`,
      amount: low.balance,
      payload: { low_point: low, invoices_due: dueIds, fixed, cushion, suggestion: "Pay on due dates, not early; hold non-urgent reorders until the low point passes", hold_until: holdUntil },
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
      body: `Cheapest distributor for each item that still delivers before it runs out. ${cutoffMsg} for delivery ${fmtDay(arrive[0])}${arrive.at(-1) !== arrive[0] ? `-${fmtDay(arrive.at(-1))}` : ""}. ` +
        order.by_supplier.map((s) => `${s.supplier} ${usd(s.total)}`).join(", ") + "." +
        (order.capped_by_cash ? ` Trimmed so cash never dips below $0 when these invoices come due (lowest ${usd(order.cash_after.balance)} on ${fmtDay(order.cash_after.date)}).` : "") +
        (order.deferred.length ? ` Held back: ${order.deferred.length} item${order.deferred.length > 1 ? "s" : ""}.` : ""),
      amount: order.total,
      payload: { lines: order.lines, by_supplier: order.by_supplier, cutoff_time: order.cutoff_time, deferred: order.deferred, capped_by_cash: order.capped_by_cash, cash_after: order.cash_after },
    }, now));
  }

  // ---- payments due in the next 7 days (largest first, max 3) ----
  const soon = invoices.filter((i) => i.status !== "paid" && i.due_on >= today && i.due_on <= addDays(today, 7)).sort((a, b) => b.amount - a.amount).slice(0, 3);
  for (const inv of soon.sort((a, b) => (a.due_on < b.due_on ? -1 : 1))) {
    const days = daysBetween(today, inv.due_on);
    cards.push(card({
      id: `pay-${inv.id}`, type: "payment",
      title: `Pay ${inv.supplier} ${usd(inv.amount)} on ${fmtDay(inv.due_on)}`,
      body: `Invoice ${inv.id}, delivered ${fmtDay(inv.delivered_on)}. Due ${days === 0 ? "today" : `in ${days} day${days > 1 ? "s" : ""}`} under NY's 30-day rule; I'll pay it on the due date so cash stays in the account longest. Payments are mocked in this demo.`,
      amount: inv.amount, payload: { invoice: inv, pay_on: inv.due_on },
    }, now));
  }

  // ---- trends: strongest web/competitor category signal + one product-level competitor signal ----
  const cat = signals.filter((s) => !s.sku && s.score >= 0.2).sort((a, b) => b.score - a.score)[0];
  if (cat) cards.push(card({ id: `trend-${cat.category}-${cat.source || "web"}`, type: "trend", title: `${cat.category.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase())} is moving in NYC`, body: cat.reason, actions: ["approve", "skip"], payload: { signal: cat } }, now));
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
      body: `Open-Meteo shows a ${rain.weather.precip_prob}% chance of rain (${rain.weather.precip_mm} mm). On rainy days like this your walk-ins have run about half of normal, so I forecast ${usd(rain.walkin)} walk-in and ${usd(rain.online)} online. Good day for a delivery promo.`,
      actions: ["approve", "skip"], payload: { source: "open-meteo", forecast_day: rain },
    }, now));
  }
  return cards;
}
