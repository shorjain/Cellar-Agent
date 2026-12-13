// Answers without a language model: match the question to one of the store's tools and phrase the result.
// Covers the suggested questions on the Ask screen so the demo works with zero keys.
import { runTool } from "../../shared/agent-tools.js";

const usd = (n) => `${n < 0 ? "−" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const day = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function amountIn(q) {
  const m = q.replace(/,/g, "").match(/\$?\s*(\d+(?:\.\d+)?)\s*(k|thousand)?/i);
  if (!m) return null;
  return Number(m[1]) * (m[2] ? 1000 : 1);
}

const RULES = [
  {
    test: (q) => /afford|can i (buy|spend|order)|what if/i.test(q) && amountIn(q),
    tool: "what_if_order",
    run: async (q) => {
      const amount = amountIn(q);
      const { result: r } = await runTool("what_if_order", { amount_usd: amount });
      return `${r.stays_above_zero ? "Yes." : "Not right now."} ${r.verdict}\n\nToday your lowest point is ${usd(r.low_before.balance)} on ${day(r.low_before.date)}; with a ${usd(amount)} order it becomes ${usd(r.low_after.balance)} on ${day(r.low_after.date)}.`;
    },
  },
  {
    test: (q) => /cash|tight|money|balance|owe|bills?/i.test(q),
    tool: "get_cash_projection",
    run: async () => {
      const { result: r } = await runTool("get_cash_projection", { days: 28 });
      const low = r.low_point_45d || r.low_point_28d;
      const fixed = (r.fixed || []).slice().sort((a, b) => a.date.localeCompare(b.date)).map((f) => `- ${f.label}: ${usd(f.amount)} on ${day(f.date)}`).join("\n");
      return `Cash is tightest on **${day(low.date)}**: about ${usd(low.balance)} in the bank${low.balance < r.cushion ? `, under your ${usd(r.cushion)} cushion` : ""}.\n\nBig payments coming:\n${fixed}`;
    },
  },
  {
    test: (q) => /order|buy|stock|new year|nye|reorder/i.test(q),
    tool: "get_suggested_order",
    run: async () => {
      const { result: r } = await runTool("get_suggested_order", {});
      const lines = (r.lines || []).slice(0, 5).map((l) => `- ${l.cases} × ${l.name} (${l.supplier})`).join("\n");
      return `I'd order **${usd(r.total)}** today from ${r.by_supplier.length} distributors:\n${lines}${r.lines.length > 5 ? `\n- …and ${r.lines.length - 5} more` : ""}\n\n${r.capped_by_cash ? `I trimmed it so cash stays positive (low point ${usd(r.cash_low_after.balance)} on ${day(r.cash_low_after.date)}). ` : ""}Order by ${r.cutoff_time} for the next delivery. It's waiting for your OK in the Feed.`;
    },
  },
  {
    test: (q) => /rain|weather|forecast|weekend|sales this week|busy/i.test(q),
    tool: "get_forecast",
    run: async () => {
      const { result: r } = await runTool("get_forecast", { days: 7 });
      const wet = r.days.filter((d) => d.rain_chance >= 50);
      const best = r.days.reduce((a, b) => (b.revenue > a.revenue ? b : a));
      return `About **${usd(r.days.reduce((s, d) => s + d.revenue, 0))}** in sales over the next 7 days; best day ${best.day} (${usd(best.revenue)}).\n\n${wet.length ? `Rain likely on ${wet.map((d) => `${d.day} (${d.rain_chance}%)`).join(", ")}: walk-ins drop by about half those days, online picks up a little.` : "No rainy days expected this week."}`;
    },
  },
  {
    test: (q) => /compet|flatiron|chambers|union square|cheaper|price match/i.test(q),
    tool: "get_competitor_prices",
    run: async () => {
      const { result: r } = await runTool("get_competitor_prices", {});
      const under = (r.matches || []).filter((m) => m.diff > 0).slice(0, 4);
      const over = (r.matches || []).filter((m) => m.diff < 0).slice(0, 3);
      return `${under.length ? `They're cheaper on:\n${under.map((m) => `- ${m.name}: ${m.store} ${usd(m.theirs)} vs your ${usd(m.ours)}`).join("\n")}` : "Nobody nearby undercuts you on the bottles I matched."}${over.length ? `\n\nYou're cheaper on:\n${over.map((m) => `- ${m.name} (${usd(-m.diff)} less than ${m.store})`).join("\n")}` : ""}`;
    },
  },
];

export async function cannedAnswer(question) {
  const q = String(question || "");
  const rule = RULES.find((r) => r.test(q));
  if (!rule) {
    return {
      tool: null,
      text: "I can answer that once the AI model is connected. For now, ask me about cash, what to order, the weather and sales, competitors, or whether you can afford an order (e.g. \"Can I afford a $20k order?\").",
    };
  }
  try {
    return { tool: rule.tool, text: await rule.run(q) };
  } catch (e) {
    return { tool: rule.tool, text: `I couldn't pull that up just now (${e.message}).` };
  }
}
