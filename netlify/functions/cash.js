// GET /.netlify/functions/cash[?today=YYYY-MM-DD]
//   -> { sample, generated_at, today, starting_balance, daily_opex, cushion, fixed_outflows, days (today..+28:
//        {date,inflow,outflow,balance,invoices_due,fixed}), low_point, low_point_45, invoices (paid last 14 days + open through the window), later (open, due after), cards: AgentCard[] }
// Every unpaid invoice is paid ON its due date (delivery + 30 days, NY SLA). cards = the owner's whole feed.
import { brain, dataSources } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";
import { addDays } from "../../shared/brain/util.js";

export default async (req) => {
  const today = new URL(req.url).searchParams.get("today") || undefined;
  const b = await brain({ today });
  const end = b.cash.end;
  const open = b.invoices.filter((i) => i.status !== "paid");
  return json({
    sample: true, generated_at: new Date().toISOString(), today: b.today,
    starting_balance: b.startingCash, daily_opex: b.store.daily_opex, cushion: b.store.daily_opex * b.store.cushion_days,
    fixed_outflows: b.fixed.filter((f) => f.date <= end),
    days: b.cash.days, low_point: b.cash.low_point, low_point_45: b.cash.low_point_45,
    invoices: [...b.invoices.filter((i) => i.status === "paid" && i.due_on >= addDays(b.today, -14)), ...open.filter((i) => i.due_on <= end)], later: open.filter((i) => i.due_on > end),
    cards: b.cards, data_sources: dataSources(b),
  });
};
