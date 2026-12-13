// GET /.netlify/functions/today -> the home screen in one call, built around the agent's three jobs:
//   sell   : predict what you'll sell (next 7 days, vs last year, the days that stand out)
//   buy    : what you have to buy (the suggested order, why)
//   afford : make sure you can pay for it (this week's bills under the 30-day rule, balance after them + the order)
//   findings: what the agent noticed, in that order, each pointing at a card or a trend
// { empty, missing } until both files are uploaded (same as the other endpoints).
import { brain, emptyState } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";
import { addDays, fmtDay } from "../../shared/brain/util.js";


export default async (req) => {
  const empty = await emptyState();
  if (empty) return json(empty);
  const today = new URL(req.url).searchParams.get("today") || undefined;
  const b = await brain({ today });
  const days = b.forecast.days;

  // ---- sell ----
  const week = days.slice(0, 7);
  const next7 = week.reduce((s, d) => s + d.revenue, 0);
  const ly7 = week.reduce((s, d) => s + (d.last_year?.revenue || 0), 0);
  const peak = [...days.slice(0, 21)].sort((a, b2) => b2.revenue - a.revenue)[0];
  const rainy = week.filter((d) => d.weather?.precip_prob >= 60 && d.factors?.weather_walkin < 0.8);
  const sell = {
    next7: Math.round(next7), vs_last_year: ly7 ? Math.round((next7 / ly7 - 1) * 100) : null,
    days: days.slice(0, 14).map((d) => ({ date: d.date, revenue: d.revenue, last_year: d.last_year?.revenue ?? null, rain: d.weather?.precip_prob ?? null, holiday: d.holiday || null, why: d.why })),
    peak: peak && { date: peak.date, revenue: peak.revenue, holiday: peak.holiday || null },
    rain_days: rainy.map((d) => ({ date: d.date, walkin_drop: Math.round((1 - d.factors.weather_walkin) * 100) })),
  };

  // ---- buy ----
  const o = b.order, lines = o.lines.filter((l) => l.cases > 0);
  const buy = {
    items: lines.length, bottles: lines.reduce((s, l) => s + l.cases * l.case_size, 0), total: Math.round(o.total),
    top: [...lines].sort((a, b2) => b2.total - a.total).slice(0, 3).map((l) => ({ name: l.name, cases: l.cases, case_size: l.case_size, total: l.total, runs_out: l.runs_out })),
    runs_out_this_week: lines.filter((l) => l.runs_out && l.runs_out <= addDays(b.today, 7)).length,
    cutoff_time: o.cutoff_time, arrives: o.meta?.arrives_first || null, why: o.why_summary || null,
  };

  // ---- afford ----
  const open = b.invoices.filter((i) => i.status !== "paid");
  const dueWeek = open.filter((i) => i.due_on >= b.today && i.due_on <= addDays(b.today, 7));
  const due7 = dueWeek.reduce((s, i) => s + i.amount, 0);
  const balance = b.startingCash;
  const late = open.filter((i) => i.due_on < b.today).length;
  const afford = {
    balance, bills_this_week: dueWeek.length, due7: Math.round(due7), late,
    after_bills: Math.round(balance - due7),
    // lowest balance over the next 45 days with every bill paid on its due date, incoming sales, AND this order's bills
    low_with_order: o.cash_after ? { date: o.cash_after.date, balance: Math.round(o.cash_after.balance) } : null,
    ok: late === 0 && (o.cash_after ? o.cash_after.balance >= 0 : b.cash.status.ok !== false),
    covered_through: b.cash.status.covered_through, low: b.cash.status.low,
    next_due: dueWeek.sort((a, c) => (a.due_on < c.due_on ? -1 : 1))[0]?.due_on || null,
  };

  // ---- what the agent noticed, in job order ----
  const card = (pred) => b.cards.find(pred);
  const findings = [];
  const rain = card((c) => c.type === "info" && c.payload?.forecast_day);
  const wd = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  if (sell.peak?.revenue) findings.push({ goal: "sell", id: "peak", text: `${wd(sell.peak.date)} ${fmtDay(sell.peak.date).slice(5)} will be your busiest day${sell.peak.holiday ? ` (${sell.peak.holiday})` : ""}.` });
  if (rain) findings.push({ goal: "sell", id: rain.id, text: `Rain ${wd(rain.payload.forecast_day.date)}: fewer walk-ins, more online orders.`, card_id: rain.id });
  const hot = b.trends.find((t) => t.kind === "region" && t.you?.carry <= 3) || b.trends.find((t) => t.kind === "region");
  if (hot) findings.push({ goal: "sell", id: hot.id, text: `${hot.name} is selling fast nearby. You only carry ${hot.you?.carry ?? 0}.`, trend_id: hot.id });
  const orderCard = card((c) => c.type === "order");
  if (orderCard) findings.push({ goal: "buy", id: orderCard.id, text: buy.runs_out_this_week ? `${buy.runs_out_this_week} items run out this week. Order before ${buy.cutoff_time?.replace(/^(\d+):00$/, (_, h) => `${h % 12 || 12}${h >= 12 ? "pm" : "am"}`)} to restock tomorrow.` : `${buy.items} items are running low.`, card_id: orderCard.id });
  const price = card((c) => c.payload?.match);
  if (price) findings.push({ goal: "buy", id: price.id, text: `${price.payload.match.name.replace(/ 750ml$/, "")} is cheaper at ${price.payload.match.store.split(" ")[0]}.`, card_id: price.id });
  const bills = card((c) => c.type === "payment" && c.payload?.invoices);
  if (bills) findings.push({ goal: "afford", id: bills.id, text: `${bills.payload.invoices.length} bills are due this week. Paying now keeps you off the state's late list.`, card_id: bills.id });
  const lw = afford.low_with_order;
  if (lw) findings.push({ goal: "afford", id: "after", text: lw.balance >= 0 ? "You can pay every bill on time, even with this order." : "This order would leave you short next month. Trim it.", show: "balance" });

  return json({ sample: false, generated_at: new Date().toISOString(), today: b.today, sell, buy, afford, findings, cards: b.cards, trends: b.trends, planner: b.planner, starting_balance: balance });
};
