// Tools the owner's chatbot can call (ENG2's netlify/functions/chat.js runs the loop via Netlify AI Gateway).
//
//   import { TOOLS, runTool, SYSTEM_PROMPT } from "../../shared/agent-tools.js";
//   const client = new Anthropic();               // AI Gateway injects ANTHROPIC_API_KEY + ANTHROPIC_BASE_URL
//   let msg = await client.messages.create({ model: "claude-sonnet-5-5", max_tokens: 16000,
//     system: SYSTEM_PROMPT, tools: TOOLS, messages });
//   while (msg.stop_reason === "tool_use") {
//     messages.push({ role: "assistant", content: msg.content });
//     const results = await Promise.all(msg.content.filter((b) => b.type === "tool_use").map(async (b) => {
//       const r = await runTool(b.name, b.input);
//       return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(r.result), is_error: r.is_error };
//     }));
//     messages.push({ role: "user", content: results });      // all results in ONE user message
//     msg = await client.messages.create({ ...same params, messages });
//   }
// Notes: claude-sonnet-5-5 rejects forced tool_choice ("any"/"tool"): leave tool_choice unset (auto).
// Check msg.stop_reason === "refusal" before reading content. Every tool is read-only: nothing is ordered or paid from chat.
import { brain, DATA, dataSources, ownerReady } from "./brain/index.js";
import { projectCash, orderInvoices } from "./brain/cash.js";
import { arrivalDate } from "./brain/order.js";
import { addDays, fmtDay, r2, sum, usd } from "./brain/util.js";

export const SYSTEM_PROMPT = `You are Cellar Agent, the assistant for an independent wine and liquor store near NYU in Manhattan.
You do three jobs for the owner: (1) predict what the store will sell, (2) decide what it has to buy, and (3) make sure it can afford it (every supplier bill paid within NY's 30-day rule). Tie answers back to whichever of these the question is about.
The owner is a wine expert with decades in the trade: skip basics, lead with what changed and the evidence. The owner asks about trends, bills, sales and competitors.
For trends call get_trends and always name the source (e.g. "Flatiron sold 11 of 23 Etna bottles in 3 days" or "VinePair: ..."). Never state a trend without a source.
You track two things: the sales the store receives and the money it owes suppliers in invoices. Rent, payroll and taxes are not tracked; say so if asked. "Balance" means money available for suppliers. Answer from the tools, not from memory: call a tool whenever a question touches numbers.
Key rule: New York's State Liquor Authority requires every distributor invoice to be paid within 30 days of delivery. A store that misses one is published on the delinquent list and can only buy cash-on-delivery, so protecting cash for invoice due dates comes first.
Rainy days cut walk-in sales roughly in half; online orders go up a little.
You can explain and run what-ifs, but you cannot place orders or pay bills from chat: the owner approves those as cards in the feed. Payments are mocked in this demo.
Sales and invoices come from the files the owner uploaded (get_cash_projection returns data_sources). Supplier prices are estimated from NYC market prices; competitor and trend data were scraped from the web. Say so if the owner asks where a number comes from.
Be brief and concrete: lead with the answer, use dollar amounts and dates (e.g. "Thu, Dec 17"), and keep replies to a few short sentences or a small list.`;

const obj = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

export const TOOLS = [
  {
    name: "get_trends",
    description: "What is changing in wine right now, each with its sources: nearby shops (Flatiron sell-through, Chambers St. new arrivals), trade press, Reddit, plus the owner's own sales in that region vs last year and how many bottles they carry. Always cite the source (publisher + title) when you mention a trend.",
    input_schema: obj({ query: { type: "string", description: "Optional region or theme filter, e.g. Etna, Champagne, non-alcoholic." } }),
  },
  {
    name: "get_forecast",
    description: "Daily sales forecast (walk-in, online, private) for the next 1-28 days, with weather (rain chance), holidays and a plain-English reason for each day. Use for 'how will this weekend look', 'what about NYE', 'will rain hurt sales'.",
    input_schema: obj({
      days: { type: "integer", minimum: 1, maximum: 28, description: "How many days ahead, starting tomorrow. Default 14." },
      date: { type: "string", description: "Only this day, YYYY-MM-DD (within 28 days)." },
    }),
  },
  {
    name: "get_cash_projection",
    description: "Money available for suppliers day by day for the next 4+ weeks (and the lowest point over 45 days): sales coming in vs supplier invoices coming due. Use for 'can I afford', 'when is cash tight', 'what do I owe this week'.",
    input_schema: obj({
      days: { type: "integer", minimum: 1, maximum: 28, description: "Days of the daily table to return. Default 14." },
    }),
  },
  {
    name: "list_invoices",
    description: "Unpaid distributor invoices with delivery date, amount and 30-day due date. Filter by distributor name or how soon they are due.",
    input_schema: obj({
      supplier: { type: "string", description: "Part of the distributor name, e.g. 'Skurnik'." },
      due_within_days: { type: "integer", minimum: 0, maximum: 60, description: "Only invoices due within this many days." },
    }),
  },
  {
    name: "get_suggested_order",
    description: "The order the agent recommends right now: which items, how many cases, from which distributor (cheapest that delivers before the item runs out), each with a reason; plus items held back to protect cash. Use for 'what should I order', 'why are you ordering X'.",
    input_schema: obj({
      coverage_days: { type: "integer", minimum: 3, maximum: 28, description: "Days of sales to stock for. Default 14." },
      exclude_skus: { type: "array", items: { type: "string" }, description: "SKUs to leave out." },
    }),
  },
  {
    name: "what_if_order",
    description: "Test an extra purchase before the owner approves it: adds the cases to an invoice due 30 days after delivery and returns the new lowest projected balance and whether it stays above $0. Use for 'what if I buy 10 more cases of X', 'can I afford a $5,000 order from Y'.",
    input_schema: obj({
      sku: { type: "string", description: "Product SKU (use lookup_product first if you only have a name)." },
      cases: { type: "integer", minimum: 1, maximum: 500, description: "Cases to add." },
      supplier: { type: "string", description: "Distributor to buy from. Default: the cheapest listed for the SKU." },
      amount_usd: { type: "number", description: "Instead of sku/cases: a generic order of this many dollars." },
    }),
  },
  {
    name: "lookup_product",
    description: "Find products in the store's catalog by name, SKU or category: price, cost, stock on hand, recent sales per day, distributor prices and competitor prices when known.",
    input_schema: obj({
      query: { type: "string", description: "Name words, SKU or category (wine_red, wine_white, rose, sparkling, spirits, aperitif, beer)." },
      limit: { type: "integer", minimum: 1, maximum: 20, description: "Max results. Default 5." },
    }, ["query"]),
  },
  {
    name: "get_competitor_prices",
    description: "What nearby stores (Chambers Street Wines, Flatiron Wines & Spirits, Union Square Wines) charge for the same bottles, typical price by category, and what is selling there. Scraped from their websites.",
    input_schema: obj({
      query: { type: "string", description: "Optional product name to filter matches." },
    }),
  },
  {
    name: "get_trends",
    description: "Category and product trend signals scraped from NYC bar, retailer and forum pages and competitor best-seller lists (score -1..1 with the reason and source).",
    input_schema: obj({
      category: { type: "string", description: "Optional category filter." },
    }),
  },
];

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const fcDay = (d) => ({ date: d.date, day: fmtDay(d.date), revenue: d.revenue, walkin: d.walkin, online: d.online, private: d.private, rain_chance: d.weather.precip_prob, temp_f: d.weather.temp, holiday: d.holiday || undefined, last_year: d.last_year?.revenue, why: d.why });

const handlers = {
  async get_forecast({ days = 14, date } = {}) {
    const b = await brain();
    const all = b.forecast.days;
    const list = date ? all.filter((d) => d.date === date) : all.slice(0, days);
    if (date && !list.length) throw new Error(`No forecast for ${date}: forecast covers ${all[0].date} to ${all.at(-1).date}`);
    return {
      today: b.today, total: Math.round(sum(list.map((d) => d.revenue))), days: list.map(fcDay),
      trend_vs_last_year: b.forecast.trend_vs_last_year, rain_effect_walkin: r2(b.forecast.rain_effect.heavy.walkin), weather_source: b.weatherSource,
    };
  },

  async get_cash_projection({ days = 14 } = {}) {
    const b = await brain();
    return {
      today: b.today, starting_balance: b.startingCash, cushion: b.store.cushion_usd,
      status: b.cash.status, low_point_28d: b.cash.low_point, low_point_45d: b.cash.low_point_45,
      days: b.cash.days.slice(0, days + 1).map((d) => ({ date: d.date, in: d.inflow, out: Math.round(d.outflow), balance: Math.round(d.balance), invoices_due: d.invoices_due.length })),
      data_sources: dataSources(b),
      note: "in = sales received (after card fees), out = supplier invoices paid on their due date (delivery + 30 days). Rent, payroll and taxes are not tracked. The starting balance is a demo figure.",
    };
  },

  async list_invoices({ supplier, due_within_days } = {}) {
    const b = await brain();
    let inv = b.invoices.filter((i) => i.status !== "paid");
    if (supplier) inv = inv.filter((i) => fold(i.supplier).includes(fold(supplier)));
    if (due_within_days != null) inv = inv.filter((i) => i.due_on <= addDays(b.today, due_within_days));
    inv.sort((a, b2) => (a.due_on < b2.due_on ? -1 : 1));
    return { count: inv.length, total: r2(sum(inv.map((i) => i.amount))), invoices: inv.slice(0, 40) };
  },

  async get_suggested_order({ coverage_days, exclude_skus } = {}) {
    const b = await brain({ ...(coverage_days && { coverage_days }), ...(exclude_skus?.length && { exclude_skus }) });
    const o = b.order;
    return {
      total: o.total, cutoff_time: o.cutoff_time, capped_by_cash: o.capped_by_cash, cash_low_after: o.cash_after,
      by_supplier: o.by_supplier,
      lines: o.lines.map((l) => ({ sku: l.sku, name: l.name, supplier: l.supplier, cases: l.cases, case_size: l.case_size, unit_price: l.unit_price, total: l.total, stock: l.stock, runs_out: l.runs_out, arrives: l.arrives, reason: l.reason })),
      held_back: o.deferred.slice(0, 15).map((l) => ({ sku: l.sku, name: l.name, supplier: l.supplier, total: l.total, why: l.why })),
      held_back_count: o.deferred.length,
    };
  },

  async what_if_order({ sku, cases, supplier, amount_usd } = {}) {
    const b = await brain();
    let inv;
    if (amount_usd) {
      inv = { id: "WHATIF", supplier: supplier || "Distributor", amount: r2(amount_usd), delivered_on: addDays(b.today, 1), due_on: addDays(b.today, 31), status: "scheduled" };
    } else {
      if (!sku || !cases) throw new Error("Give sku and cases, or amount_usd");
      const offers = DATA.supplierPrices.filter((s) => s.sku === sku.toUpperCase());
      if (!offers.length) throw new Error(`No distributor price for ${sku}. Use lookup_product to find the SKU.`);
      const s = supplier ? offers.find((o) => fold(o.supplier).includes(fold(supplier))) : [...offers].sort((a, c) => a.price_per_btl - c.price_per_btl)[0];
      if (!s) throw new Error(`${supplier} doesn't list ${sku}; options: ${offers.map((o) => o.supplier).join(", ")}`);
      const arrives = arrivalDate(b.today, 11 * 60, s);
      const line = { supplier: s.supplier, total: r2(cases * s.case_size * s.price_per_btl) };
      [inv] = orderInvoices([line], { [s.supplier]: arrives }, b.store.payment_terms_days);
      inv.id = "WHATIF";
    }
    const base = { today: b.today, startingCash: b.startingCash, forecastDays: b.forecast.extended, invoices: b.invoices, store: b.store, horizon: 45 };
    const before = projectCash(base).low_point;
    const after = projectCash({ ...base, extraInvoices: [inv] }).low_point;
    const floor = b.store.cash_floor;
    return {
      invoice: inv, low_before: before, low_after: after, stays_above_zero: after.balance >= floor,
      verdict: after.balance >= floor
        ? `OK: lowest balance goes from ${usd(before.balance)} to ${usd(after.balance)} (${fmtDay(after.date)}).`
        : `Too much: balance would drop to ${usd(after.balance)} on ${fmtDay(after.date)}, risking a missed 30-day invoice.`,
    };
  },

  async get_trends({ query } = {}) {
    const b = await brain();
    let t = b.trends;
    if (query) t = t.filter((x) => fold(x.name).includes(fold(query)) || x.sources.some((s) => fold(s.title).includes(fold(query))));
    return { count: t.length, trends: t.slice(0, 10).map((x) => ({ name: x.name, kind: x.kind, stat: `${x.stat} ${x.statLabel}`, evidence: x.evidence, you: x.you, sources: x.sources.slice(0, 5).map((s) => ({ publisher: s.publisher, title: s.title, url: s.url, quote: s.quote })) })) };
  },

  async lookup_product({ query, limit = 5 } = {}) {
    const q = fold(query).split(/\s+/).filter(Boolean);
    const b = await brain();
    const vel = new Map(b.data.skus.map((s) => [s.sku, s]));
    const hits = DATA.catalog
      .map((p) => ({ p, score: q.filter((w) => fold(`${p.sku} ${p.name} ${p.category}`).includes(w)).length }))
      .filter((x) => x.score === q.length)
      .slice(0, limit);
    return {
      count: hits.length,
      products: hits.map(({ p }) => ({
        ...p, margin_pct: Math.round((1 - p.cost / p.price) * 100),
        sells_per_day: vel.get(p.sku)?.per_day_last_8w, last_sold: vel.get(p.sku)?.last_sold,
        distributors: DATA.supplierPrices.filter((s) => s.sku === p.sku).map((s) => ({ supplier: s.supplier, price_per_btl: s.price_per_btl, case_size: s.case_size, min_order_usd: s.min_order_usd, delivery_days: s.delivery_days })),
        competitors: (DATA.competitor.price_matches || []).filter((m) => m.sku === p.sku).map((m) => ({ store: m.store, price: m.their_price, on_sale: m.on_sale })),
      })),
    };
  },

  async get_competitor_prices({ query } = {}) {
    const c = DATA.competitor;
    let matches = c.price_matches || [];
    if (query) matches = matches.filter((m) => fold(`${m.name} ${m.their_name}`).includes(fold(query)));
    return {
      scraped_at: c.scraped_at, matches: matches.slice(0, 15).map((m) => ({ sku: m.sku, name: m.name, ours: m.our_price, store: m.store, theirs: m.their_price, diff: m.diff, on_sale: m.on_sale })),
      price_by_category: c.price_positioning, headlines: (c.headlines || []).slice(0, 8),
      stores: Object.values(c.stores || {}).map((s) => ({ store: s.store, area: s.area, products: s.products })),
    };
  },

  async get_trends({ category } = {}) {
    let s = DATA.trendSignals;
    if (category) s = s.filter((x) => x.category === category);
    return { signals: [...s].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 15).map((x) => ({ category: x.category, sku: x.sku, score: x.score, reason: x.reason, source: x.source, url: x.source_url })) };
  },
};

/** Run a tool by name. Never throws: returns {result, is_error} ready for a tool_result block. */
export async function runTool(name, input = {}) {
  const h = handlers[name];
  if (!h) return { result: { error: `Unknown tool ${name}` }, is_error: true };
  const r = await ownerReady();
  if (!r.ready) return { result: { error: `No data yet: the owner hasn't uploaded ${r.missing.join(" and ")}. Tell them to tap Upload and add their files.` }, is_error: true };
  try { return { result: await h(input || {}), is_error: false }; }
  catch (e) { return { result: { error: e.message }, is_error: true }; }
}
