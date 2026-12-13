// GET /.netlify/functions/cash[?today=YYYY-MM-DD]
//   -> { sample, generated_at, today, starting_balance, cushion, days (today..+28 or to the low point:
//        {date,inflow (sales received),outflow (invoices due),balance,invoices_due}), low_point, low_point_45, invoices (paid last 14 days + open through the window), later (open, due after), cards: AgentCard[] }
// Every unpaid invoice is paid ON its due date (delivery + 30 days, NY SLA). cards = the owner's whole feed.
import { brain, dataSources, emptyState } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";
import { addDays } from "../../shared/brain/util.js";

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
    cards: b.cards, data_sources: dataSources(b),
  });
};
