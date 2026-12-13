// What the chat can put on the owner's screen: real app cards (same as the Feed, with Approve/Edit/Skip)
// and buttons that open a screen. Claude asks for them with the show_in_app tool; the offline fallback uses
// the same helpers.
import { brain, dataSources, DATA } from "../../shared/brain/index.js";

export const SCREENS = {
  trends: { path: "/activity#trends", label: "See the trends" },
  competitors: { path: "/activity#competitors", label: "See competitor prices" },
  agent: { path: "/activity", label: "Watch the agent check prices" },
  cash: { path: "/cash", label: "Open the cash plan" },
  pay: { path: "/pay", label: "Open bills" },
  feed: { path: "/feed", label: "Open the feed" },
  your_data: { path: "/your-data", label: "Upload invoices or sales" },
};

export const SHOW_TOOL = {
  name: "show_in_app",
  description:
    "Put something the owner can act on under your reply. view 'order' shows the agent's suggested order as a card with Approve / Edit / Skip (pass coverage_days, e.g. 28 for 'next month', and any exclude_skus the owner asked to drop). view 'bills' shows this week's supplier bills with a Pay button. view 'link' adds a button that opens a screen of the app. Use it whenever the owner asks what to order, wants to pay or see bills, or would benefit from opening a screen; then keep your text short and don't repeat what the card shows.",
  input_schema: {
    type: "object",
    properties: {
      view: { type: "string", enum: ["order", "bills", "link"] },
      coverage_days: { type: "integer", minimum: 3, maximum: 28, description: "order: days of sales to stock for." },
      exclude_skus: { type: "array", items: { type: "string" }, description: "order: SKUs to leave out." },
      screen: { type: "string", enum: Object.keys(SCREENS), description: "link: which screen to open." },
    },
    required: ["view"],
    additionalProperties: false,
  },
};

function orderSources(b) {
  const ds = dataSources(b);
  const suppliers = new Set(DATA.supplierPrices.map((p) => p.supplier)).size;
  return [
    `Sales history (${ds.sales_history === "Sample data" ? "sample data" : ds.sales_history})`,
    `Prices from ${suppliers} NYC distributors via String (estimated from market prices)`,
    `${DATA.trendSignals.length} trend signals via String`,
    "Your bills and cash plan, so nothing comes due when cash is short",
  ];
}

/**
 * Build the UI for a show_in_app call.
 * @returns {Promise<{events: Array<[string, object]>, result: object}>} events to stream to the phone, result for the model
 */
export async function showInApp(input = {}) {
  const view = input.view;
  if (view === "link") {
    const s = SCREENS[input.screen];
    if (!s) return { events: [], result: { error: `unknown screen ${input.screen}` } };
    return { events: [["link", s]], result: { shown: `button: ${s.label}` } };
  }
  if (view === "order") {
    const opts = {};
    if (input.coverage_days) opts.coverage_days = input.coverage_days;
    if (input.exclude_skus?.length) opts.exclude_skus = input.exclude_skus;
    const b = await brain(opts);
    const card = b.cards.find((c) => c.type === "order");
    if (!card) return { events: [], result: { shown: false, reason: "nothing needs ordering right now" } };
    const sources = orderSources(b);
    // Same card as the Feed keeps the Feed's id (approve once, counts everywhere); a custom version gets its own.
    const id = Object.keys(opts).length ? `${card.id}-${opts.coverage_days || "d"}d${opts.exclude_skus ? "-x" + opts.exclude_skus.join(".") : ""}` : card.id;
    return {
      events: [["card", { card: { ...card, id }, sources }], ["link", { ...SCREENS.trends, label: "See the trends behind this order" }]],
      result: {
        shown: "order card with Approve / Edit / Skip, a sources line and a trends link",
        title: card.title, total: card.amount, items: card.payload.lines.length,
        top_lines: card.payload.lines.slice(0, 4).map((l) => ({ name: l.name, cases: l.cases, supplier: l.supplier, reason: l.reason })),
        held_back: card.payload.deferred?.length || 0, capped_by_cash: card.payload.capped_by_cash, sources,
      },
    };
  }
  if (view === "bills") {
    const b = await brain();
    const card = b.cards.find((c) => c.type === "payment");
    if (!card) return { events: [["link", SCREENS.pay]], result: { shown: "bills link", note: "no bills due this week" } };
    return {
      events: [["card", { card }]],
      result: { shown: "this week's bills card with a Pay button", title: card.title, total: card.amount },
    };
  }
  return { events: [], result: { error: `unknown view ${view}` } };
}
