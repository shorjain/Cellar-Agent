// POST|GET /.netlify/functions/suggest-order   body/query (all optional): {coverage_days, exclude_skus:[], today}
//   -> { sample, generated_at, today, lines: OrderLine[] (+ arrives, runs_out, stock, demand_per_day, price_basis),
//        total, by_supplier:[{supplier,total,min_order_usd,meets_min,arrives}], deferred[], capped_by_cash, cash_after, cutoff_time, card }
// demand - stock -> whole cases -> cheapest distributor that delivers before the shelf runs out (cutoff aware)
// -> distributor minimums -> trimmed so projected cash never goes below $0, including when these invoices come due.
import { brain, emptyState } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";

export default async (req) => {
  const empty = await emptyState();
  if (empty) return json(empty);
  const url = new URL(req.url);
  let body = {};
  if (req.method === "POST") body = await req.json().catch(() => ({}));
  const opts = {
    today: body.today || url.searchParams.get("today") || undefined,
    coverage_days: body.coverage_days || url.searchParams.get("coverage_days") || undefined,
    exclude_skus: body.exclude_skus || (url.searchParams.get("exclude_skus") || "").split(",").filter(Boolean),
  };
  if (!opts.exclude_skus.length) delete opts.exclude_skus;
  const b = await brain(opts);
  const card = b.cards.find((c) => c.type === "order") || null;
  return json({ sample: b.data.sample, generated_at: new Date().toISOString(), today: b.today, ...b.order, card });
};
