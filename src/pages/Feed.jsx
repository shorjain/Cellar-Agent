// Home = the agent feed. The agent proposes, the owner approves.
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { useFeed } from "../lib/feedStore.js";
import { usd, fmtDay, greeting, daysBetween, todayNY } from "../lib/format.js";
import AgentCard from "../components/AgentCard.jsx";
import OrderEditor from "../components/OrderEditor.jsx";
import DateEditor from "../components/DateEditor.jsx";

const NEEDS_YOU = ["cash_warning", "order", "payment"];
const RANK = { cash_warning: 0, order: 1, payment: 2, trend: 3, info: 4 };
const byRank = (a, b) => RANK[a.type] - RANK[b.type];

export default function Feed() {
  const [source, setSource] = useState(null);
  const [editing, setEditing] = useState(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    cellar.cash().then((c) => setSource({ cards: c.cards?.length ? c.cards : cellar.cards(), sample: c.sample !== false }));
  }, []);
  const feed = useFeed(source?.cards);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const pending = feed.cards.filter((c) => c.status === "pending").sort(byRank);
  const needs = pending.filter((c) => NEEDS_YOU.includes(c.type));
  const fyi = pending.filter((c) => !NEEDS_YOU.includes(c.type));
  const done = feed.cards.filter((c) => c.status !== "pending");

  const approve = (card) => {
    const invoices = feed.approve(card);
    if (card.type === "order") {
      const last = invoices.map((i) => i.due_on).sort().at(-1);
      setToast(`Order sent to ${invoices.length} supplier${invoices.length > 1 ? "s" : ""} (mock). ${invoices.length} invoice${invoices.length > 1 ? "s" : ""} scheduled, last due ${fmtDay(last)}.`);
    } else if (card.type === "payment") {
      const inv = card.payload.invoice;
      setToast(`Payment of ${usd(inv.amount)} to ${inv.supplier} scheduled for ${fmtDay(card.payload.pay_on || inv.due_on)} (mock).`);
    }
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-24 pt-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-wine-800 font-display text-lg text-cream-50">C</span>
          <span className="font-display text-xl text-wine-900">Cellar Agent</span>
        </div>
        {source?.sample && (
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Sample data</span>
        )}
      </header>

      <section className="mt-8">
        <h1 className="font-display text-4xl leading-tight text-wine-950">
          {greeting()}
          {source && (
            <>
              :{" "}
              <span className="text-wine-700">
                {needs.length === 0 ? "you're all caught up." : `${needs.length} ${needs.length === 1 ? "thing needs" : "things need"} you.`}
              </span>
            </>
          )}
        </h1>
        {source && needs.length === 0 && (
          <p className="mt-2 text-lg text-muted">I'll keep watching prices, weather and cash, and ping you when something needs a yes.</p>
        )}
      </section>

      {!source && <p className="mt-8 text-muted">Loading what the agent found…</p>}

      <div className="mt-6 space-y-4">
        {needs.map((c) => (
          <AgentCard key={c.id} card={c} onApprove={approve} onEdit={setEditing} onSkip={feed.skip} />
        ))}
      </div>

      {fyi.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">For your information</h2>
          <div className="mt-3 space-y-4">
            {fyi.map((c) => (
              <AgentCard key={c.id} card={c} onApprove={approve} onEdit={setEditing} onSkip={feed.skip} />
            ))}
          </div>
        </section>
      )}

      {feed.invoices.length > 0 && <ScheduledInvoices invoices={feed.invoices} />}

      {done.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Handled</h2>
          <ul className="mt-3 divide-y divide-cream-300 rounded-2xl border border-cream-300 bg-cream-50">
            {done.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{c.title}</div>
                  <div className={`text-sm ${c.status === "approved" ? "text-emerald-800" : "text-muted"}`}>
                    {c.status === "approved" ? "Approved" : "Skipped"}
                  </div>
                </div>
                <button onClick={() => feed.undo(c)} className="h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-wine-700 active:bg-cream-200">
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="mt-12 space-y-2 text-center text-sm text-muted">
        <p>Payments are mocked in this demo. No money moves.</p>
        <button onClick={feed.reset} className="underline">Reset demo</button>
      </footer>

      {editing?.type === "order" && (
        <OrderEditor card={editing} onClose={() => setEditing(null)}
          onSave={(changes) => { feed.edit(editing, changes); setEditing(null); setToast("Order updated. Approve it when it looks right."); }} />
      )}
      {(editing?.type === "payment" || editing?.type === "cash_warning") && (
        <DateEditor card={editing} onClose={() => setEditing(null)}
          onSave={(changes) => { feed.edit(editing, changes); setEditing(null); }} />
      )}

      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-6 z-50 mx-auto max-w-lg rounded-2xl bg-wine-950 px-5 py-4 text-base text-cream-50 shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}

function ScheduledInvoices({ invoices }) {
  const today = todayNY();
  const sorted = [...invoices].sort((a, b) => a.due_on.localeCompare(b.due_on));
  return (
    <section className="mt-10">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">New invoices from your approvals</h2>
      <p className="mt-1 text-sm text-muted">Due 30 days after delivery (NY SLA). I'll pay each one on its due date.</p>
      <ul className="mt-3 divide-y divide-cream-300 rounded-2xl border border-cream-300 bg-cream-50">
        {sorted.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate font-medium">{i.supplier}</div>
              <div className="text-sm text-muted">
                Delivers {fmtDay(i.delivered_on)} · due {fmtDay(i.due_on)} ({daysBetween(today, i.due_on)}d)
              </div>
            </div>
            <div className="shrink-0 font-semibold tabular-nums">{usd(i.amount)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
