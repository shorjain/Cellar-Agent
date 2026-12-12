// Shape the /cash response for the Cash screen, folding in what the owner approved in the feed
// (new order invoices lower the balance from their due date on; approved payments update status).

/** Cushion: two days of operating expenses. Below it a day is "short". */
export const cushionOf = (cash) => cash.cushion ?? Math.round((cash.daily_opex || 0) * 2);

export function projectCash(cash, feed = { invoices: [], invoiceStatus: {} }) {
  const statusOf = (inv) => feed.invoiceStatus?.[inv.id] || inv.status;
  const byId = Object.fromEntries((cash.invoices || []).map((i) => [i.id, { ...i, status: statusOf(i) }]));
  const created = feed.invoices || [];
  const fixedOn = (date, label) => (cash.fixed_outflows || []).find((f) => f.date === date && f.label === label);
  const last = cash.days.at(-1)?.date;

  let extra = 0;
  const days = cash.days.map((d) => {
    const fresh = created.filter((i) => i.due_on === d.date);
    extra += fresh.reduce((s, i) => s + i.amount, 0);
    const payments = [
      ...d.invoices_due.map((id) => byId[id]).filter(Boolean).map((i) => ({ kind: "invoice", ...i })),
      ...fresh.map((i) => ({ kind: "invoice", ...i, fromApproval: true })),
      ...d.fixed.map((label) => ({ kind: "fixed", label, amount: fixedOn(d.date, label)?.amount ?? 0 })),
    ];
    return { ...d, balance: d.balance - extra, payments, due: payments.reduce((s, p) => s + p.amount, 0) };
  });

  const low = days.reduce((m, d) => (d.balance < m.balance ? d : m), days[0]);
  const later = [...(cash.later || []), ...created.filter((i) => last && i.due_on > last)].sort((a, b) => a.due_on.localeCompare(b.due_on));
  return { days, low, cushion: cushionOf(cash), later };
}

/** "$8.4k" style for tight spaces */
export const kusd = (n) => {
  const a = Math.abs(n);
  const s = a >= 1000 ? `$${(a / 1000).toFixed(a >= 10000 ? 0 : 1)}k` : `$${Math.round(a)}`;
  return n < 0 ? `−${s}` : s;
};
