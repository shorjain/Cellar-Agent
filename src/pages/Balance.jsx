// Balance: one number, then what moved it. Replaces the day-by-day cash chart.
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { usePay } from "../lib/pay.js";
import { usd, fmtDay, todayNY } from "../lib/format.js";
import { useCountUp, stagger } from "../lib/anim.js";
import EmptyState, { notReady } from "../components/EmptyState.jsx";
import { navigate } from "../App.jsx";

const ICON = { sales: ["↓", "bg-emerald-100 text-emerald-800"], bill: ["＋", "bg-cream-200 text-ink"], paid: ["↑", "bg-wine-100 text-wine-800"], paying: ["↑", "bg-sky-100 text-sky-800"] };
const STEP = { pending_submission: "Sending", submitted: "At the bank", settled: "Paid", returned: "Bounced" };

export default function Balance() {
  const [data, setData] = useState(null);
  useEffect(() => { cellar.cash().then(setData); }, []);
  const pay = usePay();
  const blocked = data && notReady(data) ? data : null;
  const transfers = Object.values(pay.byInvoice);
  const spent = transfers.filter((t) => t.invoice_status !== "failed").reduce((s, t) => s + t.amount, 0);
  const balance = useCountUp(data && !blocked ? data.starting_balance - spent : null, 1100);
  const dueWeek = data && !blocked ? (data.invoices || []).filter((i) => i.status !== "paid" && !pay.byInvoice[i.id] && i.due_on <= addDays(todayNY(), 7)).reduce((s, i) => s + i.amount, 0) : 0;

  const activity = data && !blocked ? [
    ...transfers.map((t) => ({ date: (t.created_at || "").slice(0, 10) || todayNY(), kind: "paying", label: t.supplier, amount: -t.amount, note: STEP[t.status] || t.status, key: t.id })),
    ...(data.recent || []).map((r, i) => ({ ...r, key: `${r.kind}-${r.id || r.date}-${i}`, note: r.kind === "sales" ? "Sales" : r.kind === "bill" ? "Bill received" : "Paid" })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) : [];

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-12 pt-6">
      <button onClick={() => navigate("/home")} className="text-sm font-semibold text-wine-700">‹ Home</button>
      {blocked && <EmptyState data={blocked} />}
      {!data && <p className="mt-8 text-muted">Loading…</p>}
      {data && !blocked && (
        <>
          <section className="rise mt-3 rounded-3xl bg-wine-900 p-6 text-cream-50 shadow-lg">
            <div className="text-xs font-semibold uppercase tracking-wide text-cream-200">Balance</div>
            <div className="mt-1 text-5xl font-bold tabular-nums">{usd(balance)}</div>
            <div className="mt-4 flex gap-3">
              <div className="flex-1 rounded-2xl bg-white/10 p-3">
                <div className="text-[11px] uppercase tracking-wide text-cream-200">Due in 7 days</div>
                <div className="text-xl font-bold tabular-nums">{usd(dueWeek)}</div>
              </div>
              <div className="flex-1 rounded-2xl bg-white/10 p-3">
                <div className="text-[11px] uppercase tracking-wide text-cream-200">After that</div>
                <div className="text-xl font-bold tabular-nums">{usd(data.starting_balance - spent - dueWeek)}</div>
              </div>
            </div>
            <button onClick={() => navigate("/pay")} className="press mt-4 h-12 w-full rounded-2xl bg-cream-50 font-bold text-wine-900">Bills</button>
          </section>

          <h2 className="rise mt-8 text-xs font-semibold uppercase tracking-wide text-muted" style={stagger(1)}>Recent activity</h2>
          <ul className="mt-2 divide-y divide-cream-200 overflow-hidden rounded-3xl border border-cream-300 bg-cream-50">
            {activity.map((a, i) => {
              const [icon, tone] = ICON[a.kind] || ICON.bill;
              return (
                <li key={a.key} className="rise flex items-center gap-3 px-4 py-3" style={stagger(i, 120)}>
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg font-bold ${tone}`}>{icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{a.label}</div>
                    <div className="text-xs text-muted">{a.note} · {fmtDay(a.date)}</div>
                  </div>
                  <div className={`shrink-0 font-bold tabular-nums ${a.kind === "sales" ? "text-emerald-700" : "text-ink"}`}>
                    {a.amount > 0 ? "+" : "−"}{usd(Math.abs(a.amount))}
                  </div>
                </li>
              );
            })}
            {!activity.length && <li className="px-4 py-6 text-center text-muted">No activity yet</li>}
          </ul>
          <p className="mt-4 text-center text-xs text-muted">Payments are mocked. Sales from your uploaded file.</p>
        </>
      )}
    </main>
  );
}

const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
