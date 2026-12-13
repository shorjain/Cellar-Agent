// GET /.netlify/functions/cash[?today=YYYY-MM-DD]
//   -> { sample, generated_at, today, starting_balance, cushion, days (today..+28 or to the low point:
//        {date,inflow (sales received),outflow (invoices due),balance,invoices_due}), low_point, low_point_45, invoices (paid last 14 days + open through the window), later (open, due after), cards: AgentCard[],
//        net_share (part of each $ of sales that lands as inflow), band {low,high,weeks} (slow / strong week vs forecast, from history) }
// Every unpaid invoice is paid ON its due date (delivery + 30 days, NY SLA). cards = the owner's whole feed.
import { brain, dataSources, emptyState } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";
import { addDays } from "../../shared/brain/util.js";
import { salesBand } from "../../shared/brain/cash.js";

export default async (req) => {
  const empty = await emptyState();
  if (empty) return json(empty);
  const today = new URL(req.url).searchParams.get("today") || undefined;
  const b = await brain({ today });
  const end = b.cash.end;
  const open = b.invoices.filter((i) => i.status !== "paid");
  return json({
    sample: b.data.sample, generated_at: new Date().toISOString(), today: b.today,
    starting_balance: b.startingCash, daily_opex: 0, cushion: b.store.cushion_usd, fixed_outflows: [],
    status: b.cash.status, days: b.cash.days, low_point: b.cash.low_point, low_point_45: b.cash.low_point_45,
    invoices: [...b.invoices.filter((i) => i.status === "paid" && i.due_on >= addDays(b.today, -14)), ...open.filter((i) => i.due_on <= end)], later: open.filter((i) => i.due_on > end),
    net_share: (1 - (b.store.card_fee_rate || 0)) * (b.store.supplier_share ?? 1), band: salesBand(b.data.daily),
    cards: b.cards, data_sources: dataSources(b),
    trends: b.trends,
    // recent activity for the Balance screen: sales in, bills received, bills paid (newest first)
    recent: [
      ...b.data.daily.slice(-5).map((d) => ({ date: d.date, kind: "sales", label: "Sales", amount: Math.round(d.revenue) })),
      ...b.invoices.filter((i) => i.delivered_on <= b.today && i.delivered_on >= addDays(b.today, -10)).map((i) => ({ date: i.delivered_on, kind: "bill", label: i.supplier, amount: -i.amount, id: i.id })),
      ...b.invoices.filter((i) => i.status === "paid" && i.due_on < b.today && i.due_on >= addDays(b.today, -10)).map((i) => ({ date: i.due_on, kind: "paid", label: i.supplier, amount: -i.amount, id: i.id })),
    ].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)).slice(0, 20),
  });
};
