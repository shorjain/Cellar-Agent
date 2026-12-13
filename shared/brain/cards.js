// Turns forecast + cash + order + signals into AgentCards for the owner's feed. Ids are stable for the same
// situation (so an approval in the UI sticks across refreshes) and change when the situation changes.
import { addDays, daysBetween, fmtDay, r0, sum, usd } from "./util.js";

const usd2 = (n) => "$" + Number(n).toFixed(2);
const card = (o, now) => ({ actions: ["approve", "edit", "skip"], created_at: now, status: "pending", ...o });

export function buildCards({ today, now, forecast, cash, order, invoices, signals = [], competitor = null, store }) {
  const cards = [];
  const cushion = store.cushion_usd ?? 0;
  const invById = new Map(invoices.map((i) => [i.id, i]));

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
      title: `${soon.length} bill${soon.length > 1 ? "s" : ""} due this week`,
      body: `${suppliers} supplier${suppliers > 1 ? "s" : ""} · 30-day rule · mocked payments`,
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
      title: `${undercut.name.replace(/ 750ml$/, "")}: ${usd(undercut.diff)} cheaper at ${undercut.store.split(" ")[0]}`,
      body: `${usd2(undercut.their_price)} there vs ${usd2(undercut.our_price)} here.`,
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
      title: `Walk-ins −${Math.round((1 - rain.factors.weather_walkin) * 100)}%`,
      body: `Rain ${fmtDay(rain.date)}. Push delivery.`,
      actions: ["approve", "skip"], payload: { source: "open-meteo", forecast_day: rain },
    }, now));
  }
  return cards;
}
