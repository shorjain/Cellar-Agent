// All supplier invoices the owner may need to pay: the /cash list plus invoices created by
// approving orders in the feed, with statuses folded in from feed approvals and live transfers.
import { daysBetween, todayNY } from "./format.js";

export function mergeInvoices(cashInvoices = [], feed = { invoices: [], invoiceStatus: {} }, byInvoice = {}) {
  const map = new Map();
  for (const i of [...cashInvoices, ...(feed.invoices || [])]) map.set(i.id, { ...i });
  const today = todayNY();
  return [...map.values()].map((i) => {
    const t = byInvoice[i.id];
    const status = t?.invoice_status || feed.invoiceStatus?.[i.id] || i.status;
    const day = daysBetween(i.delivered_on, today); // days since delivery
    const left = daysBetween(today, i.due_on);
    return { ...i, status, transfer: t || null, day, left, reminder: reminderFor(day, status) };
  });
}

/** Day 20 / 25 / 28 after delivery reminders for unpaid invoices. */
export function reminderFor(day, status) {
  if (status === "paid") return null;
  if (day >= 28) return { level: 3, text: `Day ${day}: pay now` };
  if (day >= 25) return { level: 2, text: `Day ${day} reminder` };
  if (day >= 20) return { level: 1, text: `Day ${day} reminder` };
  return null;
}
