// Answers without a language model: match the question to one of the store's tools and phrase the result.
// Covers the suggested questions on the Ask screen so the demo works with zero keys.
import { runTool } from "../../shared/agent-tools.js";
import { showInApp, salesHistory } from "./chat-ui.mjs";

const usd = (n) => `${n < 0 ? "−" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const day = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

function amountIn(q) {
  const m = q.replace(/,/g, "").match(/\$?\s*(\d+(?:\.\d+)?)\s*(k|thousand)?/i);
  if (!m) return null;
  return Number(m[1]) * (m[2] ? 1000 : 1);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const RULES = [
  {
    test: (q) => /on sale|discount|promo|slow|not selling|move (stock|wine|bottles)|clear/i.test(q),
    tool: "get_suggested_order",
    run: async () => {
      const ui = await showInApp({ view: "promo" });
      if (!ui.result.title) return "Nothing needs a discount right now. Stock is moving at a healthy pace.";
      return { text: `${ui.result.title}: frees up to ${usd(ui.result.cash_tied)} tied up in stock. Tap Push via email to send the sale to your newsletter.`, ui: ui.events };
    },
  },
  {
    test: (q) => /sold|best.?sell|top sell|sales (in|last)|selling/i.test(q),
    tool: "get_sales_history",
    run: async (q) => {
      const m = MONTHS.findIndex((x) => q.toLowerCase().includes(x));
      const month = m >= 0 ? m + 1 : undefined;
      const now = new Date();
      const year = month && /last/i.test(q) ? (month >= now.getMonth() + 1 ? now.getFullYear() - 1 : now.getFullYear()) : undefined;
      const r = await salesHistory({ month, year, top: 5 });
      const lines = r.top_products.map((p) => `- ${p.name}: ${usd(p.revenue)} (${p.bottles} btl)`).join("\n");
      return `**${r.period}**: ${usd(r.revenue)} in sales${r.by_category[0] ? `, led by ${r.by_category[0].category.replace("wine_", "").replace("_", " ")}` : ""}.\n\nBest sellers:\n${lines}`;
    },
  },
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
    test: (q) => /bills?|pay|invoices?|owe/i.test(q) && /week|due|pay|owe/i.test(q),
    tool: "list_invoices",
    run: async () => {
      const ui = await showInApp({ view: "bills" });
      return { text: ui.result.title ? `${ui.result.title}, ${usd(ui.result.total)} in total. Tap Pay to send them (sandbox).` : "No supplier bills are due this week.", ui: ui.events };
    },
  },
  {
    test: (q) => /cash|tight|money|balance/i.test(q),
    tool: "get_cash_projection",
    run: async () => {
      const { result: r } = await runTool("get_cash_projection", { days: 28 });
      const low = r.low_point_45d || r.low_point_28d;
      const fixed = (r.fixed || []).slice().sort((a, b) => a.date.localeCompare(b.date)).map((f) => `- ${f.label}: ${usd(f.amount)} on ${day(f.date)}`).join("\n");
      return `Money for suppliers is tightest on **${day(low.date)}**: about ${usd(low.balance)}${low.balance < r.cushion ? `, under your ${usd(r.cushion)} cushion` : ""}.${fixed ? `\n\nBig payments coming:\n${fixed}` : ""}`;
    },
  },
  {
    test: (q) => /order|buy|stock|new year|nye|reorder/i.test(q),
    tool: "get_suggested_order",
    run: async (q) => {
      const month = /month|30 days|4 weeks/i.test(q);
      const ui = await showInApp({ view: "order", ...(month && { coverage_days: 28 }) });
      const r = ui.result;
      if (!r.title) return "Nothing needs ordering right now.";
      return {
        text: `Here's what I'd order${month ? " to cover the next month" : ""}: **${usd(r.total)}**, ${r.items} items.${r.capped_by_cash ? ` I held ${r.held_back} items back so bills stay covered.` : ""} Based on your sales history, distributor prices and trends the agent scraped with String.`,
        ui: ui.events,
      };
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
    const out = await rule.run(q);
    return typeof out === "string" ? { tool: rule.tool, text: out } : { tool: rule.tool, ...out };
  } catch (e) {
    return { tool: rule.tool, text: `I couldn't pull that up just now (${e.message}).` };
  }
}
