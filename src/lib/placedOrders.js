// Orders the owner approved on Restock. Kept in the same browser store as feed approvals (cellar.feed.v1), so an
// order's bills land on Pay with no extra wiring, and "Reset demo" / Start over clears them together.
//   state.orders   = [{ id, placed_at, placed_on, lines[{sku,name,cases,units,case_size,unit_cost,total,supplier,arrives}], invoice_ids, total, cases }]
//   state.invoices = [... Invoice + { source_order }]   one per supplier, due 30 days after it arrives
// Demo: approving "places" the order here only. Nothing is sent to a distributor and no money moves.
import { loadFeedState } from "./feedStore.js";
import { mergeInvoices } from "./invoices.js";
import { todayNY } from "./format.js";

const KEY = "cellar.feed.v1";
export const ORDERS_EVENT = "cellar:orders";

function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: lives until reload */ }
  window.dispatchEvent(new Event(ORDERS_EVENT));
}

export const placedOrders = () => loadFeedState().orders || [];

/** Place the order a Restock meter describes (m from shared/brain/shop.js meter). Returns the saved order. */
export function placeOrder(m) {
  const s = loadFeedState();
  const id = `ORD-${Date.now().toString(36).toUpperCase()}`;
  const invoices = m.invoices.map((inv, i) => ({ ...inv, id: `${id}-${i + 1}`, status: "scheduled", source_order: id }));
  const order = {
    id, placed_at: new Date().toISOString(), placed_on: todayNY(),
    lines: m.lines.map(({ sku, name, cases, units, case_size, unit_cost, total, supplier, arrives }) => ({ sku, name, cases, units, case_size, unit_cost, total, supplier, arrives })),
    invoice_ids: invoices.map((i) => i.id), total: m.bill, cases: m.cases,
  };
  save({ ...s, invoices: [...(s.invoices || []), ...invoices], orders: [...(s.orders || []), order] });
  return order;
}

/**
 * Restock's picture of the shop with what happened in this browser folded in:
 *  - bills from placed orders (and feed approvals) are owed, on their due dates
 *  - bills paid or being paid from the app leave cash now instead of on their due date
 *  - wine from placed orders counts as stock (the shelf snapshot from the upload doesn't know about it)
 */
export function withPlaced(ctx, byInvoice = {}) {
  const feed = loadFeedState();
  const today = ctx.today;
  const all = mergeInvoices(ctx.invoices, feed, byInvoice);
  const leaving = all.filter((i) => (i.transfer || feed.invoiceStatus?.[i.id]) && i.status !== "failed" && i.status !== "scheduled");
  const gone = new Set(leaving.map((i) => i.id));
  const open = all.filter((i) => !gone.has(i.id) && i.status !== "paid")
    .map(({ id, supplier, amount, delivered_on, due_on, status, source_order }) => ({ id, supplier, amount, delivered_on, due_on, status: status === "failed" ? "scheduled" : status, source_order }));
  const paidEarly = leaving.filter((i) => i.due_on >= today).reduce((a, i) => a + i.amount, 0);

  const incoming = new Map();
  for (const o of feed.orders || []) for (const l of o.lines) {
    const x = incoming.get(l.sku) || { units: 0, arrives: l.arrives };
    x.units += l.units; if (l.arrives > x.arrives) x.arrives = l.arrives;
    incoming.set(l.sku, x);
  }
  // fresh item objects: shop.js memoizes per-item windows on the object, and stock changes them
  const items = ctx.items.map((it) => {
    const inc = incoming.get(it.sku);
    return inc ? { ...it, stock: it.stock + inc.units, incoming: inc.units, incoming_on: inc.arrives } : { ...it };
  });
  return { ...ctx, items, invoices: open, starting_cash: ctx.starting_cash - paidEarly, paid_early: Math.round(paidEarly) };
}

/** What's owed right now: total, count, and the next bill. */
export function owedSummary(invoices) {
  const open = [...invoices].sort((a, b) => a.due_on.localeCompare(b.due_on));
  return { total: Math.round(open.reduce((a, i) => a + i.amount, 0)), count: open.length, next: open[0] || null };
}
