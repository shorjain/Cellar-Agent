// Cellar Agent on the Stock up screen: chat about the order being built, and change it.
// The browser sends its cart plus the few things only it knows (bills placed or paid in this browser, wine already on
// order), so every number here matches the meter on screen. The agent can change the cart (the browser applies it, the
// owner can undo) and can ask to place the order, but placing always waits for the owner's Approve tap in the chat.
//
// SSE events: "tool" {name}, "text" {text}, "action" {type: set_cases|set_cart|confirm_place, ...}, "done" {mode}, "error".
import Anthropic from "@anthropic-ai/sdk";
import { brain } from "../../shared/brain/index.js";
import { meter, nextCase, bestOrder, runsOutIn, perWeek, windows, addDays } from "../../shared/brain/shop.js";

const MODEL = "claude-sonnet-5-5";
const MAX_TURNS = 6;

const PERSONA = `You are Cellar Agent, the AI that runs the buying for an independent wine shop. Personality: a sommelier with an accountant's brain. Warm, quick, a little playful (one light wine pun at most, never forced), and always exact with numbers.
You are talking to the shop's owner on the Stock up screen, where they build a supplier order. Distributor bills are due 30 days after delivery (NY law), so a case is good if it sells before its bill is due.
Rules:
- Keep replies short: under 70 words. Answer first, then at most 3 short bullets with numbers.
- Every number comes from a tool. Call current_order before talking about the order; call explain_wine before explaining a wine.
- To change the cart use change_order, use_agent_pick, trim_order or clear_order. The screen updates itself; say in one line what changed and what it does to the order (pays back by / from savings / cash).
- To find a wine the owner names, call find_wines first and use its sku. If several match, pick the closest or ask.
- When the owner wants to place, send, submit or approve the order, call place_order. It shows them an Approve button; never say the order is placed, say it's ready for their tap.
- You can't pay bills here; the Orders tab does that.`;

const TOOLS = [
  { name: "current_order", description: "The order being built right now: lines, total bill, money back before the bills are due, whether it pays for itself and by when, cash low point vs the owner's cushion, what they already owe, and room to buy.", input_schema: { type: "object", properties: {} } },
  { name: "find_wines", description: "Search the shop's 300 wines by name, producer, region, grape or category (red, white, rosé, sparkling). Empty query = the best next cases right now. Returns sku, price, stock, trend, and what the next case earns by its bill day.", input_schema: { type: "object", properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 10 } } } },
  { name: "explain_wine", description: "Why one wine scores the way it does: sales pace, season, trend adjustments with sources, when the shelf runs out, and how much of a case sells before its bill.", input_schema: { type: "object", properties: { sku: { type: "string" } }, required: ["sku"] } },
  { name: "change_order", description: "Change cases in the cart. mode 'add' adds (negative removes); mode 'set' sets the number of cases (0 removes the wine).", input_schema: { type: "object", properties: { changes: { type: "array", items: { type: "object", properties: { sku: { type: "string" }, cases: { type: "integer" } }, required: ["sku", "cases"] } }, mode: { type: "string", enum: ["add", "set"] } }, required: ["changes"] } },
  { name: "use_agent_pick", description: "Replace the cart with the agent's pick: every case that sells before its bill, while cash stays above the cushion.", input_schema: { type: "object", properties: {} } },
  { name: "trim_order", description: "Remove the cases that won't sell before their bills, and keep trimming the weakest until cash stays above the cushion.", input_schema: { type: "object", properties: {} } },
  { name: "clear_order", description: "Empty the cart.", input_schema: { type: "object", properties: {} } },
  { name: "place_order", description: "Ask the owner to approve and place the current order. Shows an Approve button in the chat; nothing is placed until they tap it.", input_schema: { type: "object", properties: {} } },
];
export const STOCK_TOOL_LABEL = {
  current_order: "Reading your order", find_wines: "Searching the shelf", explain_wine: "Doing the math", change_order: "Updating your cart",
  use_agent_pick: "Picking the best cases", trim_order: "Trimming the order", clear_order: "Clearing the cart", place_order: "Getting it ready to send",
};

const money = (n) => `${n < 0 ? "−" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const day = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fold = (s = "") => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CAT_WORDS = { wine_red: "red", wine_white: "white", rose: "rose rosé pink", sparkling: "sparkling bubbles champagne fizz" };

/** The shop as this browser sees it (same adjustments as src/lib/placedOrders.js withPlaced). */
function ctxFrom(shop, adjust = {}) {
  const incoming = adjust.incoming || {};
  return {
    ...shop,
    items: shop.items.map((it) => (incoming[it.sku] ? { ...it, stock: it.stock + incoming[it.sku] } : { ...it })),
    invoices: Array.isArray(adjust.invoices) ? adjust.invoices : shop.invoices,
    starting_cash: Number.isFinite(adjust.starting_cash) ? adjust.starting_cash : shop.starting_cash,
  };
}

function summary(ctx, cart) {
  const m = meter(ctx, cart);
  const empty = meter(ctx, {});
  const owed = ctx.invoices.reduce((a, i) => a + i.amount, 0);
  return {
    cases: m.cases, bill: m.bill, sold_back_before_bills: m.back, profit_by_bill_day: m.profit,
    verdict: m.state === "empty" ? "empty cart" : m.state === "pays" ? "pays for itself before its bills" : m.state === "fronts" ? `${money(m.savings)} comes from savings` : `cash dips under the ${money(ctx.cushion)} cushion on ${day(m.short.date)}`,
    pays_off_by: m.paysOffBy, cash_low: { date: m.low.date, balance: m.low.balance }, cushion: ctx.cushion,
    sales_missed_to_empty_shelves: m.missed,
    lines: m.lines.map((l) => ({ sku: l.sku, name: l.name, cases: l.cases, total: Math.round(l.total), sells_in_time: `${l.sells_in_time} of ${l.units}`, arrives: l.arrives })),
    bills: m.invoices.map((i) => ({ supplier: i.supplier, amount: Math.round(i.amount), due_on: i.due_on })),
    already_owed: Math.round(owed), room_to_buy_before_this_order: Math.round(empty.low.balance - ctx.cushion),
  };
}

function wineCard(ctx, it, cart) {
  const v = nextCase(ctx, it, cart[it.sku] || 0);
  return {
    sku: it.sku, name: it.name, category: it.category, region: it.why?.region || null, price: it.price, stock: it.stock,
    trend_pct: Math.round(it.trend * 100), runs_out_in_days: runsOutIn(ctx, it), in_cart_cases: cart[it.sku] || 0,
    next_case: v.covered ? "shelf already covers demand until the bill" : `${v.value >= 0 ? "+" : "−"}${money(Math.abs(v.value))} by bill day (${v.sells} of ${it.case_size} sell in time)`,
  };
}

function findWines(ctx, cart, { query = "", limit = 5 } = {}) {
  const words = fold(query).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !["the", "of", "and", "wine", "wines", "case", "cases", "bottle", "bottles", "some"].includes(w));
  let pool = ctx.items;
  if (words.length) {
    pool = ctx.items.map((it) => {
      const hay = fold(`${it.name} ${it.why?.region || ""} ${CAT_WORDS[it.category] || ""}`);
      return [words.filter((w) => hay.includes(w)).length, it];
    }).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0] || nextCase(ctx, b[1], cart[b[1].sku] || 0).value - nextCase(ctx, a[1], cart[a[1].sku] || 0).value).map((x) => x[1]);
  } else {
    pool = [...ctx.items].sort((a, b) => nextCase(ctx, b, cart[b.sku] || 0).value - nextCase(ctx, a, cart[a.sku] || 0).value);
  }
  return pool.slice(0, Math.min(10, limit)).map((it) => wineCard(ctx, it, cart));
}

function explainWine(ctx, cart, sku) {
  const it = ctx.items.find((i) => i.sku === sku);
  if (!it) return { error: `no wine with sku ${sku}` };
  const w = it.why || {}, win = windows(ctx, it), v = nextCase(ctx, it, cart[sku] || 0);
  return {
    ...wineCard(ctx, it, cart),
    pace_per_day: w.base, pace_from: w.base_from === "last_year" ? "same weeks last year" : "last 8 weeks", season_factor: ctx.season?.scale,
    trend_adjustments: (w.trend || []).map((t) => ({ pct: Math.round(t.pct * 100), reason: t.reason, source: t.url })),
    bottles_per_week: Math.round(perWeek(ctx, it) * 10) / 10,
    case_arrives: it.arrives, bill_due: addDays(it.arrives, ctx.terms), demand_between_arrival_and_bill: Math.round(win.win),
    next_case_sells_in_time: v.sells, cost_per_bottle: it.cost,
    news: (w.news || []).map((id) => ctx.news?.[id]).filter(Boolean).slice(0, 3).map((n) => ({ what: `${n.about}: ${n.title}`, detail: n.detail || n.stat, source: n.sources?.[0]?.publisher })),
  };
}

/** Drop the cases that lose money by their bill day, then the weakest ones while cash dips under the cushion. */
function trim(ctx, cart) {
  const c = { ...cart };
  const byId = new Map(ctx.items.map((i) => [i.sku, i]));
  const lastCase = (sku) => nextCase(ctx, byId.get(sku), c[sku] - 1).value;
  for (let guard = 0; guard < 2000; guard++) {
    const skus = Object.keys(c).filter((s) => byId.has(s));
    if (!skus.length) break;
    const worst = skus.reduce((a, s) => (lastCase(s) < lastCase(a) ? s : a));
    if (lastCase(worst) >= 0 && !meter(ctx, c).short) break;
    c[worst]--; if (c[worst] <= 0) delete c[worst];
  }
  return c;
}

/** A session over one question: the cart changes as tools run, and each change is sent to the browser. */
function session(ctx, cart0, send) {
  let cart = { ...cart0 };
  const set = (next, label) => {
    const changes = [...new Set([...Object.keys(cart), ...Object.keys(next)])].filter((s) => (cart[s] || 0) !== (next[s] || 0)).map((s) => ({ sku: s, cases: next[s] || 0 }));
    cart = next;
    if (changes.length) send("action", { type: "set_cart", cart: next, changes, label });
    return { changed: changes.length, order: summary(ctx, cart) };
  };
  const run = (name, input = {}) => {
    switch (name) {
      case "current_order": return summary(ctx, cart);
      case "find_wines": return findWines(ctx, cart, input);
      case "explain_wine": return explainWine(ctx, cart, input.sku);
      case "change_order": {
        const next = { ...cart };
        for (const ch of input.changes || []) {
          if (!ctx.items.some((i) => i.sku === ch.sku)) return { error: `no wine with sku ${ch.sku}; call find_wines first` };
          const n = input.mode === "set" ? ch.cases : (next[ch.sku] || 0) + ch.cases;
          if (n > 0) next[ch.sku] = Math.min(200, Math.round(n)); else delete next[ch.sku];
        }
        return set(next, "Updated your cart");
      }
      case "use_agent_pick": return set(bestOrder(ctx), "Filled with my pick");
      case "trim_order": return set(trim(ctx, cart), "Trimmed the order");
      case "clear_order": return set({}, "Cleared the cart");
      case "place_order": {
        const s = summary(ctx, cart);
        if (!s.cases) return { error: "the cart is empty" };
        send("action", { type: "confirm_place" });
        return { status: "Approve button shown to the owner. Nothing is placed until they tap it.", order: s };
      }
      default: return { error: `unknown tool ${name}` };
    }
  };
  return { run, cart: () => cart };
}

export async function answerStock(history, stock, send, { hasModel }) {
  const b = await brain();
  if (!b.shop?.items) {
    send("text", { text: "Add your sales and supplier bills first, then I can help you stock up." });
    return send("done", { mode: "empty" });
  }
  const ctx = ctxFrom(b.shop, stock?.adjust);
  const s = session(ctx, stock?.cart || {}, send);
  const last = history.at(-1).content;
  const question = typeof last === "string" ? last : last.find((x) => x.type === "text")?.text || "";
  if (!hasModel()) { offline(question, ctx, s, send); return send("done", { mode: "offline" }); }

  const client = new Anthropic();
  const messages = history.map((m) => ({ role: m.role, content: m.content }));
  let wrote = false;
  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const stream = client.messages.stream({
        model: MODEL, max_tokens: 16000, cache_control: { type: "ephemeral" },
        system: [{ type: "text", text: PERSONA }, { type: "text", text: `Today is ${ctx.today}. The shop: ${stock?.shop || "the owner's shop"}.` }],
        tools: TOOLS, messages,
      });
      for await (const ev of stream) {
        if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") send("tool", { name: ev.content_block.name, label: STOCK_TOOL_LABEL[ev.content_block.name] });
        if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") { wrote = true; send("text", { text: ev.delta.text }); }
      }
      const msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") { send("text", { text: "I'll stick to wine and the order. Ask me about either!" }); break; }
      messages.push({ role: "assistant", content: msg.content });
      if (msg.stop_reason !== "tool_use") break;
      const results = msg.content.filter((x) => x.type === "tool_use").map((x) => {
        let r; try { r = s.run(x.name, x.input); } catch (e) { r = { error: e.message }; }
        return { type: "tool_result", tool_use_id: x.id, content: JSON.stringify(r), is_error: !!r?.error };
      });
      messages.push({ role: "user", content: results });
      if (wrote) send("text", { text: "\n\n" });
    }
    send("done", { mode: "claude" });
  } catch (e) {
    console.error("[stock-chat] model call failed:", e?.status || "", e?.message);
    if (!wrote) { offline(question, ctx, s, send); return send("done", { mode: "offline" }); }
    send("error", { message: "Lost my train of thought. Try again?" });
  }
}

// ---------- without the model: the few things that must always work ----------

function offline(q, ctx, s, send) {
  const say = (text) => send("text", { text });
  const tool = (name, input) => { send("tool", { name, label: STOCK_TOOL_LABEL[name] }); return s.run(name, input); };
  const orderLine = (o) => o.cases
    ? `**${o.cases} cases · ${money(o.bill)}**. ${o.verdict[0].toUpperCase() + o.verdict.slice(1)}${o.pays_off_by ? `, paid back by ${day(o.pays_off_by)}` : ""}. Cash bottoms out at ${money(o.cash_low.balance)} on ${day(o.cash_low.date)}.`
    : "Your cart's empty.";
  const t = q.toLowerCase();

  if (/\b(place|send|submit|approve|confirm|checkout|check out|go ahead|ship it|buy (it|them|this))\b/.test(t)) {
    const r = tool("place_order");
    return say(r.error ? "Nothing in the cart yet. Want my pick? Just say **fill it**." : `Ready when you are: ${orderLine(r.order)} Tap **Approve** to place it.`);
  }
  if (/\b(clear|empty|start over|reset)\b/.test(t)) { tool("clear_order"); return say("Clean slate. 🍷 Say **fill it** and I'll pour in my pick."); }
  if (/\b(trim|cut|too (much|big)|cheaper|smaller|afford|cushion|savings)\b/.test(t)) {
    const before = s.cart();
    const r = tool("trim_order");
    return say(r.changed ? `Trimmed ${r.changed} wine${r.changed === 1 ? "" : "s"}. Now: ${orderLine(r.order)}` : `Nothing to trim: every case earns its keep. ${orderLine(summary(ctx, before))}`);
  }
  if (/\b(pick|fill|recommend|suggest|best order|what should i (buy|order|get)|your call|surprise me)\b/.test(t)) {
    const r = tool("use_agent_pick");
    return say(r.order.cases ? `Done. ${orderLine(r.order)} Every case sells before its bill.` : "Honestly? Nothing pays for itself right now. Your shelf is in good shape.");
  }
  const add = t.match(/\b(add|another|more|get|buy)\b\s*(\d+|a|an|one|two|three|four|five)?\s*(cases?|cs)?\s*(of|more)?\s*(.*)/);
  const drop = t.match(/\b(remove|drop|take out|delete|no more|lose)\b\s*(the)?\s*(.*)/);
  if (drop && drop[3].trim()) {
    const hit = findWines(ctx, s.cart(), { query: drop[3], limit: 10 }).find((w) => w.in_cart_cases > 0);
    if (!hit) return say(`I don't see "${drop[3].trim()}" in your cart.`);
    const r = tool("change_order", { changes: [{ sku: hit.sku, cases: 0 }], mode: "set" });
    return say(`Out goes **${hit.name}**. ${orderLine(r.order)}`);
  }
  if (add && add[5].trim()) {
    const N = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
    const n = Number(add[2]) || N[add[2]] || 1;
    const hit = findWines(ctx, s.cart(), { query: add[5], limit: 1 })[0];
    if (!hit) return say(`Couldn't find "${add[5].trim()}" on your shelf. Try a producer or region?`);
    const r = tool("change_order", { changes: [{ sku: hit.sku, cases: n }], mode: "add" });
    const after = findWines(ctx, s.cart(), { query: hit.name, limit: 1 })[0];
    return say(`Added ${n} case${n === 1 ? "" : "s"} of **${hit.name}** (now ${after.in_cart_cases}). Next case: ${after.next_case}. ${orderLine(r.order)}`);
  }
  const why = t.match(/\b(why|about|explain|tell me about|how about|what about)\b\s*(is|the|this)?\s*(.*)/);
  if (why && why[3].replace(/[?.!]|a good buy|good|bad|ranked|so high|so low/g, "").trim().length > 2) {
    const hit = findWines(ctx, s.cart(), { query: why[3].replace(/a good buy|good|bad|ranked|so high|so low/g, ""), limit: 1 })[0];
    if (hit) {
      const e = tool("explain_wine", { sku: hit.sku });
      const trend = e.trend_adjustments.filter((x) => x.pct).map((x) => `${x.pct > 0 ? "+" : ""}${x.pct}% because ${x.reason.replace(/\.$/, "")}`)[0];
      return say(`**${e.name}**: you sell about ${e.bottles_per_week} a week (${e.pace_from}, ×${e.season_factor} for the season${trend ? `; ${trend}` : ""}).\n- ${e.stock} on hand, ${e.runs_out_in_days == null ? "lasts 6+ weeks" : `runs out in ${e.runs_out_in_days} days`}\n- Next case: ${e.next_case}`);
    }
  }
  if (/\b(order|cart|basket|pays?|good|worth|look|status|how('?s| is| am))\b/.test(t)) {
    const o = tool("current_order");
    if (!o.cases) return say(`Cart's empty. You owe ${money(o.already_owed)} on open bills and have **${money(o.room_to_buy_before_this_order)}** of room to buy. Want my pick?`);
    const best = o.lines.slice().sort((a, b) => b.total - a.total)[0];
    return say(`${orderLine(o)}\n- Biggest line: ${best.name} (${best.cases} cs, ${money(best.total)})\n- ${o.bills.length} bill${o.bills.length === 1 ? "" : "s"}, first due ${day(o.bills.map((x) => x.due_on).sort()[0])}`);
  }
  if (/\b(top|best|hot|trending|sell(ing)?|what'?s good)\b/.test(t)) {
    const top = tool("find_wines", { query: "", limit: 3 });
    return say(`Best next cases right now:\n${top.map((w) => `- **${w.name}**: ${w.next_case}`).join("\n")}`);
  }
  say("I can **fill your cart** with my pick, **add** or **remove** a wine (\"add 2 cases of Barolo\"), tell you **why** a wine ranks where it does, **trim** the order, check **how your order looks**, or get it ready to **place**.");
}
