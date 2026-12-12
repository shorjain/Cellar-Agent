// Payment rail for supplier invoices. SIMULATED sandbox: no money moves, no keys needed.
// Shaped like a bank-API transfer (ACH or wire, submitted -> settled / returned) so a real
// provider (e.g. Increase sandbox) can be dropped in here without touching the server or UI.

export const MODE = "sandbox-simulated";

// Calendar days from today in New York (the store's time zone) to `day` (YYYY-MM-DD).
const todayNY = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const daysUntil = (day) => Math.round((Date.parse(day + "T00:00:00Z") - Date.parse(todayNY() + "T00:00:00Z")) / 864e5);

/** Wire when the invoice is due within 2 days (same-day settlement), otherwise ACH. */
export const pickRail = (inv) => (inv.due_on && daysUntil(inv.due_on) <= 2 ? "wire" : "ach");

/**
 * @param {{id:string, supplier:string, amount:number, due_on?:string}} inv
 * @param {{rail?:"ach"|"wire", simulate?:"fail"}} opts
 */
export function createTransfer(inv, { rail, simulate } = {}) {
  const r = rail === "wire" || rail === "ach" ? rail : pickRail(inv);
  const now = Date.now();
  const at = (s) => new Date(now + s * 1000).toISOString();
  // Demo-speed timeline: seconds instead of banking days.
  const timeline =
    simulate === "fail"
      ? [
          { status: "pending_submission", at: at(0) },
          { status: "submitted", at: at(2) },
          { status: "returned", at: at(7), return_reason: "R01 · Insufficient funds" },
        ]
      : [
          { status: "pending_submission", at: at(0) },
          { status: "submitted", at: at(r === "wire" ? 1.5 : 2.5) },
          { status: "settled", at: at(r === "wire" ? 4 : 7) },
        ];
  return {
    id: `sandbox_${r}_${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    rail: r,
    invoice_id: inv.id,
    supplier: inv.supplier,
    amount: inv.amount,
    due_on: inv.due_on || null,
    created_at: at(0),
    timeline,
    mode: MODE,
  };
}

/** Current status from the timeline. settled -> invoice "paid", returned -> invoice "failed". */
export function statusAt(t, now = Date.now()) {
  const reached = t.timeline.filter((s) => Date.parse(s.at) <= now);
  const cur = reached.at(-1) || t.timeline[0];
  const invoice_status = cur.status === "settled" ? "paid" : cur.status === "returned" ? "failed" : "approved";
  return { status: cur.status, return_reason: cur.return_reason || null, invoice_status, updated_at: cur.at };
}
