// What the chat can put on the owner's screen: real app cards (same as the Feed, with Approve/Edit/Skip),
// an invoice read from a photo for the owner to approve, and buttons that open a screen. Claude asks for
// them with show_in_app; get_sales_history answers questions about the store's own past sales.
import { brain, dataSources, DATA } from "../../shared/brain/index.js";
import { getOwnerData, saveOwnerData } from "../../shared/owner-data.js";
import { CATEGORIES, dueOn } from "../../shared/schema.js";
import suppliers from "../../data/suppliers.json" with { type: "json" };

export const SCREENS = {
  trends: { path: "/activity#trends", label: "See the trends" },
  competitors: { path: "/activity#competitors", label: "See competitor prices" },
  agent: { path: "/activity", label: "Watch the agent check prices" },
  cash: { path: "/cash", label: "Open the cash plan" },
  pay: { path: "/pay", label: "Open bills" },
  feed: { path: "/feed", label: "Open the feed" },
  upload: { path: "/onboarding", label: "Add invoices or sales" },
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const r2 = (n) => Math.round(n * 100) / 100;

export const SHOW_TOOL = {
  name: "show_in_app",
  description:
    "Put something the owner can act on under your reply.\n" +
    "- view 'order': the agent's suggested order as a card with Approve / Edit / Skip. Pass coverage_days (28 for 'next month') and, when the owner asks to change the order, `changes` listing EVERY change they asked for in this conversation so far ({sku, cases}; cases 0 removes an item; a SKU not in the order is added from its cheapest distributor). Look up SKUs with lookup_product first.\n" +
    "- view 'bills': this week's supplier bills with a Pay button.\n" +
    "- view 'invoice': a supplier invoice you read from a photo, shown for the owner to approve before it is added to their bills. Fill supplier, invoice_number, amount (total due) and delivered_on (delivery or invoice date, YYYY-MM-DD); only include values you can read.\n" +
    "- view 'promo': wines that need to move (slow for their stock, category trending down, or cheaper nearby), each with a suggested sale price, and a 'Push via email' button that drafts a newsletter blast.\n" +
    "- view 'link': a button that opens a screen of the app.\n" +
    "After showing a card keep your text very short and never repeat what the card shows.",
  input_schema: {
    type: "object",
    properties: {
      view: { type: "string", enum: ["order", "bills", "promo", "invoice", "link"] },
      coverage_days: { type: "integer", minimum: 3, maximum: 28, description: "order: days of sales to stock for." },
      changes: {
        type: "array",
        description: "order: owner's changes, cumulative.",
        items: {
          type: "object",
          properties: { sku: { type: "string" }, cases: { type: "integer", minimum: 0, maximum: 200 } },
          required: ["sku", "cases"],
          additionalProperties: false,
        },
      },
      supplier: { type: "string", description: "invoice: distributor name as printed." },
      invoice_number: { type: "string", description: "invoice: invoice / bill number." },
      amount: { type: "number", description: "invoice: total amount due in USD." },
      delivered_on: { type: "string", description: "invoice: delivery date (or invoice date), YYYY-MM-DD." },
      screen: { type: "string", enum: Object.keys(SCREENS), description: "link: which screen to open." },
    },
    required: ["view"],
    additionalProperties: false,
  },
};

export const SALES_TOOL = {
  name: "get_sales_history",
  description:
    "The store's own past sales from the owner's uploaded sales file. Returns revenue and bottles for a period, revenue by category, the best-selling products for that calendar month, and monthly revenue for the last 13 months. Use for 'what sold best last December', 'how was November vs last year', 'top whiskies'. For 'last December' pass month 12 and the year before the current one.",
  input_schema: {
    type: "object",
    properties: {
      month: { type: "integer", minimum: 1, maximum: 12 },
      year: { type: "integer", minimum: 2015, maximum: 2030 },
      category: { type: "string", enum: CATEGORIES },
      top: { type: "integer", minimum: 1, maximum: 20, description: "How many products. Default 8." },
    },
    additionalProperties: false,
  },
};

// ---------- sales history ----------
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS_IN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export async function salesHistory({ month, year, category, top = 8 } = {}) {
  const b = await brain();
  const daily = b.data.daily || [];
  const skus = b.data.skus || [];
  const inPeriod = (d) => (!month || Number(d.date.slice(5, 7)) === month) && (!year || Number(d.date.slice(0, 4)) === year);
  const days = daily.filter(inPeriod);
  const byCat = {};
  for (const d of days) for (const [c, v] of Object.entries(d.cat || {})) byCat[c] = (byCat[c] || 0) + v;
  const monthly = {};
  for (const d of daily) monthly[d.date.slice(0, 7)] = (monthly[d.date.slice(0, 7)] || 0) + d.revenue;
  const products = skus
    .filter((s) => !category || s.category === category)
    .map((s) => {
      const perDay = month ? s.per_day_by_month?.[month - 1] || 0 : (s.total_bottles || 0) / Math.max(1, daily.length);
      const bottles = Math.round(perDay * (month ? DAYS_IN[month - 1] : 30));
      return { sku: s.sku, name: s.name, category: s.category, bottles, revenue: Math.round(bottles * (s.price || 0)) };
    })
    .filter((p) => p.bottles > 0)
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, top);
  return {
    period: `${month ? MONTH[month - 1] : "All months"}${year ? ` ${year}` : ""}`,
    days_with_sales: days.length,
    revenue: Math.round(days.reduce((s, d) => s + d.revenue, 0)),
    bottles: days.reduce((s, d) => s + (d.bottles || 0), 0),
    by_category: Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ category: c, revenue: Math.round(v) })),
    top_products: products,
    top_by_bottles: [...products].sort((a, b) => b.bottles - a.bottles).map((p) => `${p.name} (${p.bottles} btl)`),
    top_products_basis: month ? `typical ${MONTH[month - 1]} (average per day in that month across the uploaded history x days in month)` : "average month",
    monthly_revenue: Object.entries(monthly).slice(-13).map(([m, v]) => ({ month: m, revenue: Math.round(v) })),
    history: { first_day: daily[0]?.date, last_day: daily.at(-1)?.date },
    source: dataSources(b).sales_history,
  };
}

// ---------- order changes ----------
const supplierMin = (name) => suppliers.find((s) => s.supplier === name)?.min_order_usd ?? DATA.supplierPrices.find((p) => p.supplier === name)?.min_order_usd ?? 0;
const hash = (s) => [...s].reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 0).toString(36).replace("-", "n");

function applyChanges(card, changes) {
  let lines = card.payload.lines.map((l) => ({ ...l }));
  const unknown = [];
  for (const ch of changes) {
    const i = lines.findIndex((l) => l.sku === ch.sku);
    if (i >= 0) {
      if (ch.cases <= 0) lines.splice(i, 1);
      else lines[i] = { ...lines[i], cases: ch.cases, reason: `${lines[i].reason || ""} (you set ${ch.cases} cases)`.trim() };
      continue;
    }
    if (ch.cases <= 0) continue;
    const offer = DATA.supplierPrices.filter((p) => p.sku === ch.sku).sort((a, b) => a.price_per_btl - b.price_per_btl)[0];
    const prod = DATA.catalog.find((p) => p.sku === ch.sku);
    if (!offer || !prod) { unknown.push(ch.sku); continue; }
    lines.push({ sku: ch.sku, name: prod.name, supplier: offer.supplier, cases: ch.cases, case_size: offer.case_size, unit_price: offer.price_per_btl, total: 0, reason: "Added by you" });
  }
  lines = lines.map((l) => ({ ...l, total: r2(l.cases * l.case_size * l.unit_price) }));
  const groups = new Map();
  for (const l of lines) groups.set(l.supplier, r2((groups.get(l.supplier) || 0) + l.total));
  const old = Object.fromEntries((card.payload.by_supplier || []).map((s) => [s.supplier, s]));
  const by_supplier = [...groups].map(([supplier, total]) => {
    const min = supplierMin(supplier);
    return { ...(old[supplier] || {}), supplier, total, min_order_usd: min, meets_min: total >= min };
  });
  const total = r2(lines.reduce((s, l) => s + l.total, 0));
  const usd = `$${Math.round(total).toLocaleString("en-US")}`;
  const title = card.title.replace(/\d+ items?/, `${lines.length} item${lines.length === 1 ? "" : "s"}`).replace(/\$[\d,]+(\.\d+)?(?!.*\$)/, usd);
  return { card: { ...card, title, amount: total, edited: true, payload: { ...card.payload, lines, by_supplier } }, unknown };
}

// ---------- invoices from photos ----------
function invoiceFrom(input) {
  const delivered_on = DAY.test(input.delivered_on || "") ? input.delivered_on : null;
  return {
    id: String(input.invoice_number || "").trim().slice(0, 40) || `PHOTO-${Date.now().toString(36).toUpperCase()}`,
    supplier: String(input.supplier || "").trim().slice(0, 80),
    amount: Number.isFinite(input.amount) ? r2(input.amount) : null,
    delivered_on,
    due_on: delivered_on ? dueOn(delivered_on) : null,
    status: "scheduled",
  };
}

/** Owner approved an invoice read from a photo: add it to their invoices (same store the Upload screen writes). */
export async function addInvoice(raw) {
  const inv = invoiceFrom({ ...raw, invoice_number: raw.id ?? raw.invoice_number });
  if (!inv.supplier || !(inv.amount > 0) || !inv.delivered_on) throw new Error("supplier, amount and delivery date are required");
  const owner = await getOwnerData({ fresh: true });
  const current = owner.invoices || { list: [], file_name: "Added from photos" };
  if (current.list.some((i) => i.id === inv.id)) inv.id = `${inv.id}-${Date.now().toString(36).slice(-4)}`;
  await saveOwnerData("invoices", { ...current, list: [...current.list, { ...inv, source: "photo" }] });
  return inv;
}

/** Undo: remove an invoice that was added from a photo. */
export async function removeInvoice(id) {
  const owner = await getOwnerData({ fresh: true });
  const current = owner.invoices;
  if (!current) return false;
  const list = current.list.filter((i) => !(i.id === id && i.source === "photo"));
  if (list.length === current.list.length) return false;
  if (!list.length) return false; // keep at least one invoice (the store needs its file)
  await saveOwnerData("invoices", { ...current, list });
  return true;
}

// ---------- show_in_app ----------
function orderSources(b) {
  const ds = dataSources(b);
  const n = new Set(DATA.supplierPrices.map((p) => p.supplier)).size;
  return [
    `Your sales history (${ds.sales_history})`,
    `Prices from ${n} NYC distributors via String (estimated from market prices)`,
    `${DATA.trendSignals.length} trend signals via String`,
    "Your supplier bills, so nothing comes due when money is short",
  ];
}

/**
 * Build the UI for a show_in_app call.
 * @returns {Promise<{events: Array<[string, object]>, result: object}>} events for the phone, result for the model
 */
export async function showInApp(input = {}) {
  const view = input.view;
  if (view === "link") {
    const s = SCREENS[input.screen];
    if (!s) return { events: [], result: { error: `unknown screen ${input.screen}` } };
    return { events: [["link", s]], result: { shown: `button: ${s.label}` } };
  }
  if (view === "order") {
    const opts = input.coverage_days ? { coverage_days: input.coverage_days } : {};
    const b = await brain(opts);
    const base = b.cards.find((c) => c.type === "order");
    if (!base) return { events: [], result: { shown: false, reason: "nothing needs ordering right now" } };
    const changes = (input.changes || []).filter((c) => c?.sku);
    const { card, unknown } = changes.length ? applyChanges(base, changes) : { card: base, unknown: [] };
    // The Feed's card keeps its id (approve once, counts everywhere); a custom version gets its own.
    const tag = [input.coverage_days && `${input.coverage_days}d`, changes.length && `c${hash(JSON.stringify(changes))}`].filter(Boolean).join("-");
    const id = tag ? `${base.id}-${tag}` : base.id;
    const sources = orderSources(b);
    return {
      events: [["card", { card: { ...card, id }, sources }], ["link", { ...SCREENS.trends, label: "See the trends behind this order" }]],
      result: {
        shown: "order card with Approve / Edit / Skip, a sources list and a trends link",
        title: card.title, total: card.amount, items: card.payload.lines.length,
        changes_applied: changes.length, unknown_skus: unknown,
        below_minimum: card.payload.by_supplier.filter((s) => !s.meets_min).map((s) => s.supplier),
        top_lines: card.payload.lines.slice(0, 4).map((l) => ({ name: l.name, cases: l.cases, supplier: l.supplier, reason: l.reason })),
      },
    };
  }
  if (view === "promo") {
    const b = await brain();
    const card = b.cards.find((c) => c.type === "promo");
    if (!card) return { events: [], result: { shown: false, reason: "no wines need a discount right now" } };
    return {
      events: [["card", { card }]],
      result: {
        shown: "promotions card with sale prices, reasons and a Push via email button",
        title: card.title, cash_tied: card.amount,
        wines: card.payload.lines.map((l) => ({ name: l.name, sale_price: l.sale_price, discount_pct: l.discount_pct, why: l.tags.map((t) => t.text) })),
      },
    };
  }
  if (view === "bills") {
    const b = await brain();
    const card = b.cards.find((c) => c.type === "payment");
    if (!card) return { events: [["link", SCREENS.pay]], result: { shown: "bills link", note: "no bills due this week" } };
    return { events: [["card", { card }]], result: { shown: "this week's bills card with a Pay button", title: card.title, total: card.amount } };
  }
  if (view === "invoice") {
    const inv = invoiceFrom(input);
    const missing = ["supplier", "amount", "delivered_on"].filter((k) => !inv[k]);
    return {
      events: [["invoice", { invoice: inv, missing }]],
      result: { shown: "invoice for the owner to check and approve", invoice: inv, missing },
    };
  }
  return { events: [], result: { error: `unknown view ${view}` } };
}
