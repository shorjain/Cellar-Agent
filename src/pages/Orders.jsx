// Orders: everything bought from suppliers, one row per order, filtered by Due / Completed.
//  - orders approved on Restock (src/lib/placedOrders.js): their wines, cases, and one bill per supplier
//  - every other supplier bill (from the owner's bills file, or approved from the Home feed) as its own row
// An order is completed when all its bills are paid. Paying happens on Pay (sandbox: no money moves).
import { useEffect, useMemo, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { navigate } from "../App.jsx";
import { usePay } from "../lib/pay.js";
import { loadFeedState } from "../lib/feedStore.js";
import { mergeInvoices } from "../lib/invoices.js";
import { ORDERS_EVENT } from "../lib/placedOrders.js";
import { photoOf } from "../lib/picks.js";
import { usd, fmtDay, todayNY } from "../lib/format.js";
import EmptyState, { notReady } from "../components/EmptyState.jsx";

const FILTERS = [{ id: "due", label: "Due" }, { id: "done", label: "Completed" }, { id: "all", label: "All" }];
const short = (s = "") => s.replace(/ \(NY\)$/, "");

/** Where an order stands, from its bills: bounced > being paid > on its way > due > paid. */
function statusOf(bills, today) {
  if (bills.every((b) => b.status === "paid")) return { done: true, tone: "bg-emerald-100 text-emerald-900", text: "✓ Paid" };
  if (bills.some((b) => b.status === "failed")) return { tone: "bg-red-100 text-red-900", text: "Payment bounced" };
  if (bills.some((b) => b.transfer && b.status !== "paid")) return { tone: "bg-sky-100 text-sky-900", text: "Paying…" };
  const open = bills.filter((b) => b.status !== "paid");
  const arrives = open.reduce((a, b) => (b.delivered_on > a ? b.delivered_on : a), "");
  if (arrives > today) return { tone: "bg-cream-200 text-ink", text: `On its way · arrives ${fmtDay(arrives)}` };
  const next = open.reduce((a, b) => (!a || b.due_on < a.due_on ? b : a), null);
  if (next.left < 0) return { tone: "bg-red-100 text-red-900", text: `${-next.left}d overdue` };
  if (next.left === 0) return { tone: "bg-amber-100 text-amber-900", text: "Bill due today" };
  return { tone: next.left <= 7 ? "bg-amber-100 text-amber-900" : "bg-cream-200 text-ink", text: `Bill due in ${next.left}d · ${fmtDay(next.due_on)}` };
}

export default function Orders() {
  const [cash, setCash] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [filter, setFilter] = useState("due");
  const [v, setV] = useState(0);
  const pay = usePay();
  useEffect(() => { cellar.cash().then((c) => (notReady(c) ? setBlocked(c) : setCash(c))); }, []);
  useEffect(() => {
    const on = () => setV((x) => x + 1);
    window.addEventListener(ORDERS_EVENT, on); window.addEventListener("storage", on);
    return () => { window.removeEventListener(ORDERS_EVENT, on); window.removeEventListener("storage", on); };
  }, []);

  const today = cash?.today || todayNY();
  const rows = useMemo(() => {
    if (!cash) return [];
    const feed = loadFeedState();
    const bills = mergeInvoices(cash.invoices, feed, pay.byInvoice);
    const byId = new Map(bills.map((b) => [b.id, b]));
    const used = new Set();
    const out = [];
    for (const o of feed.orders || []) {
      const ob = o.invoice_ids.map((id) => byId.get(id)).filter(Boolean);
      ob.forEach((b) => used.add(b.id));
      if (ob.length) out.push({ kind: "placed", id: o.id, date: o.placed_on, at: o.placed_at, title: [...new Set(o.lines.map((l) => short(l.supplier)))].join(", "), total: o.total, cases: o.cases, lines: o.lines, bills: ob });
    }
    for (const b of bills) {
      if (used.has(b.id)) continue;
      out.push({ kind: "bill", id: b.id, date: b.delivered_on, title: short(b.supplier), total: b.amount, bills: [b], from: b.source_card ? "Approved from Home" : "From your bills file" });
    }
    for (const r of out) {
      r.status = statusOf(r.bills, today);
      r.owed = r.bills.filter((b) => b.status !== "paid").reduce((a, b) => a + b.amount, 0);
      r.nextDue = r.bills.filter((b) => b.status !== "paid").map((b) => b.due_on).sort()[0] || null;
    }
    return out;
  }, [cash, pay.byInvoice, v, today]);

  const due = rows.filter((r) => !r.status.done).sort((a, b) => (a.kind !== b.kind ? (a.kind === "placed" ? -1 : 1) : a.nextDue.localeCompare(b.nextDue)));
  const done = rows.filter((r) => r.status.done).sort((a, b) => b.date.localeCompare(a.date));
  const shown = filter === "due" ? due : filter === "done" ? done : [...due, ...done];
  const owed = due.reduce((a, r) => a + r.owed, 0);
  const week = due.flatMap((r) => r.bills).filter((b) => b.status !== "paid" && b.left <= 7).reduce((a, b) => a + b.amount, 0);
  const count = { due: due.length, done: done.length, all: rows.length };

  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-4 pb-16 pt-6">
      <header className="flex items-center justify-between gap-2">
        <div>
          <button onClick={() => navigate("/restock")} className="text-sm font-semibold text-wine-700">‹ Stock up</button>
          <h1 className="font-display text-3xl text-wine-950">Orders</h1>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900">Demo · nothing sent, no money moves</span>
          {cash?.sample && <span className="rounded-full bg-cream-200 px-2 py-0.5 text-[11px] font-semibold text-muted">Sample data</span>}
        </div>
      </header>
      {blocked && <EmptyState data={blocked} />}

      {cash && (
        <section className="mt-6 flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-cream-300">
          <div>
            <div className="text-sm font-medium text-muted">You owe</div>
            <div className="text-4xl font-bold tabular-nums">{usd(owed)}</div>
            <div className="mt-1 text-sm text-muted">{usd(week)} due in the next 7 days · {due.length} open order{due.length === 1 ? "" : "s"}</div>
          </div>
          <button onClick={() => navigate("/pay")} className="press h-12 rounded-2xl bg-wine-800 px-5 text-base font-bold text-cream-50 hover:bg-wine-900">Pay bills →</button>
        </section>
      )}

      {cash && (
        <div className="mt-5 flex gap-2" role="tablist">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
              className={`press h-9 rounded-full px-4 text-sm font-semibold ${filter === f.id ? "bg-wine-800 text-white" : "bg-white text-ink ring-1 ring-cream-300 hover:bg-cream-200"}`}>
              {f.label} <span className="ml-0.5 opacity-70 tabular-nums">{count[f.id]}</span>
            </button>
          ))}
        </div>
      )}

      <ul className="mt-4 space-y-3">
        {shown.map((r) => <OrderRow key={r.id} r={r} />)}
      </ul>
      {cash && !shown.length && (
        <p className="mt-6 rounded-2xl bg-cream-50 p-5 text-center text-muted">
          {filter === "done" ? "No paid orders yet." : "Nothing owed."}{" "}
          <button onClick={() => navigate("/restock")} className="font-semibold text-wine-800 underline">Stock up</button>
        </p>
      )}
    </main>
  );
}

function OrderRow({ r }) {
  const [open, setOpen] = useState(false);
  const lines = r.lines || [];
  return (
    <li className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-cream-300">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            {r.kind === "placed" ? `Placed ${fmtDay(r.date)} on Stock up` : `${r.from} · delivered ${fmtDay(r.date)}`}
          </p>
          <p className="mt-0.5 truncate font-display text-lg font-semibold text-ink">{r.title}</p>
          {r.kind === "placed" && <p className="text-sm text-muted">{r.cases} case{r.cases === 1 ? "" : "s"} · {lines.length} wine{lines.length === 1 ? "" : "s"}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-bold tabular-nums">{usd(r.total)}</p>
          <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.status.tone}`}>{r.status.text}</span>
        </div>
      </div>

      {r.kind === "placed" && (
        <>
          <div className="mt-3 flex items-center gap-1">
            {lines.slice(0, 8).map((l) => {
              const p = photoOf(l.name);
              return p ? <img key={l.sku} src={p} alt="" title={l.name} className="h-10 w-auto object-contain" /> : null;
            })}
            <button onClick={() => setOpen(!open)} aria-expanded={open} className="ml-auto text-sm font-semibold text-wine-800 underline">{open ? "Hide wines" : "Show wines"}</button>
          </div>
          {open && (
            <ul className="fade mt-2 divide-y divide-cream-200 text-sm">
              {lines.map((l) => (
                <li key={l.sku} className="flex justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate">{l.name}</span>
                  <span className="shrink-0 text-muted tabular-nums">{l.cases} cs · {usd(l.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* one bill per supplier: placed orders can have several */}
      {(r.kind === "placed" || r.bills[0].status !== "paid") && (
        <ul className="mt-3 space-y-1 border-t border-cream-200 pt-2 text-sm">
          {r.bills.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-muted">
                {r.kind === "placed" ? `${short(b.supplier)} · ` : ""}bill {b.id} · due {fmtDay(b.due_on)}
              </span>
              {b.status === "paid" ? <span className="shrink-0 text-xs font-semibold text-emerald-800">✓ Paid</span>
                : <button onClick={() => navigate("/pay")} className="shrink-0 text-xs font-bold text-wine-800 underline">{r.kind === "placed" ? `${usd(b.amount)} · ` : ""}Pay →</button>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
