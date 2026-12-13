// Home = the agent feed. The agent proposes, the owner approves.
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { useFeed } from "../lib/feedStore.js";
import { usePay } from "../lib/pay.js";
import { usd, fmtDay, greeting, daysBetween, todayNY } from "../lib/format.js";
import AgentCard from "../components/AgentCard.jsx";
import OrderEditor from "../components/OrderEditor.jsx";
import DateEditor from "../components/DateEditor.jsx";
import EmptyState, { notReady } from "../components/EmptyState.jsx";
import { navigate } from "../App.jsx";

const NEEDS_YOU = ["cash_warning", "order", "payment"];
const RANK = { cash_warning: 0, order: 1, payment: 2, trend: 3, info: 4 };
const byRank = (a, b) => RANK[a.type] - RANK[b.type];

export default function Feed() {
  const [source, setSource] = useState(null);
  const [editing, setEditing] = useState(null);
  const [toast, setToast] = useState(null);
  const [competitors, setCompetitors] = useState(null);
  useEffect(() => {
    cellar.competitors().then((c) => c?.headlines?.length && setCompetitors({
      id: "card-competitors",
      type: "trend",
      title: "What nearby shops are doing",
      body: `Checked ${Object.values(c.stores || {}).map((s) => s.store).join(", ")} with String.`,
      actions: ["approve"],
      payload: { headlines: c.headlines.slice(0, 3) },
      created_at: c.scraped_at,
      status: "pending",
    }));
  }, []);
  useEffect(() => {
    cellar.cash().then((c) => setSource(notReady(c) ? { blocked: c, cards: [] } : { cards: c.cards || [], status: c.status }));
  }, []);
  const pay = usePay();
  // A bounced supplier payment becomes a red card at the top of the feed.
  const bounced = Object.values(pay.byInvoice)
    .filter((t) => t.invoice_status === "failed")
    .map((t) => ({
      id: `card-bounced-${t.invoice_id}`,
      type: "cash_warning",
      title: `Payment to ${t.supplier} bounced`,
      body: `${t.return_reason || "Returned by the bank"}.${t.due_on ? ` Due ${fmtDay(t.due_on)}.` : ""} I can resend it by wire now.`,
      amount: t.amount,
      actions: ["approve", "skip"],
      payload: { retry: { id: t.invoice_id, supplier: t.supplier, amount: t.amount, due_on: t.due_on } },
      created_at: t.updated_at,
      status: "pending",
    }));
  const hasComp = source?.cards.some((c) => c.id.startsWith("comp-"));
  const feed = useFeed(source && !source.blocked ? [...bounced, ...source.cards, ...(competitors && !hasComp ? [competitors] : [])] : null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const isPaid = (inv) => pay.byInvoice[inv?.id]?.invoice_status === "paid";
  const paidElsewhere = (c) => c.type === "payment" && (c.payload?.invoices ? c.payload.invoices.every(isPaid) : isPaid(c.payload?.invoice));
  const pending = feed.cards.filter((c) => c.status === "pending" && !paidElsewhere(c)).sort(byRank);
  const needs = pending.filter((c) => NEEDS_YOU.includes(c.type));
  const fyi = pending.filter((c) => !NEEDS_YOU.includes(c.type));
  const done = feed.cards.filter((c) => c.status !== "pending");

  const approve = async (card) => {
    if (card.payload?.retry) {
      const inv = card.payload.retry;
      await pay.approve(inv, { rail: "wire" });
      setToast(`Resending ${usd(inv.amount)} to ${inv.supplier} by wire (sandbox).`);
      return;
    }
    const invoices = feed.approve(card);
    if (card.type === "order") {
      const last = invoices.map((i) => i.due_on).sort().at(-1);
      setToast(`Order sent to ${invoices.length} supplier${invoices.length > 1 ? "s" : ""} (mock). ${invoices.length} invoice${invoices.length > 1 ? "s" : ""} scheduled, last due ${fmtDay(last)}.`);
    } else if (card.type === "payment" && card.payload?.invoices) {
      const list = card.payload.invoices.filter((i) => !isPaid(i));
      for (const inv of list) await pay.approve(inv).catch(() => null);
      setToast(`Paying ${list.length} bill${list.length === 1 ? "" : "s"}, ${usd(list.reduce((s, i) => s + i.amount, 0))} (sandbox). Track them in Pay.`);
    } else if (card.type === "payment") {
      const inv = card.payload.invoice;
      const t = await pay.approve(inv).catch(() => null);
      setToast(t
        ? `Paying ${usd(inv.amount)} to ${inv.supplier} by ${t.rail === "wire" ? "wire" : "ACH"} (sandbox). Track it in Pay.`
        : `Payment of ${usd(inv.amount)} to ${inv.supplier} approved (sandbox).`);
    }
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-wine-800 font-display text-lg text-cream-50">C</span>
          <span className="font-display text-xl text-wine-900">Cellar Agent</span>
        </div>

      </header>

      <section className="mt-8">
        <h1 className="font-display text-4xl leading-tight text-wine-950">
          {greeting()}
          {source && !source.blocked && (
            <>
              :{" "}
              <span className="text-wine-700">
                {needs.length === 0 ? "you're all caught up." : `${needs.length} ${needs.length === 1 ? "thing needs" : "things need"} you.`}
              </span>
            </>
          )}
        </h1>
        {source?.status && <StatusLine status={source.status} />}
        {source && !source.blocked && needs.length === 0 && (
          <p className="mt-2 text-lg text-muted">I'll keep watching prices, weather and cash, and ping you when something needs a yes.</p>
        )}
      </section>

      {!source && <p className="mt-8 text-muted">Loading what the agent found…</p>}
      {source?.blocked && <EmptyState data={source.blocked} />}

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

      {source && !source.blocked && (
        <nav className="mt-10 grid grid-cols-2 gap-3">
          <button onClick={() => navigate("/cash")} className="h-12 rounded-xl border border-cream-300 bg-cream-50 font-semibold text-wine-800">Cash by day</button>
          <button onClick={() => navigate("/pay")} className="h-12 rounded-xl border border-cream-300 bg-cream-50 font-semibold text-wine-800">Track payments</button>
        </nav>
      )}

      <footer className="mt-10 space-y-2 text-center text-sm text-muted">
        <p>Payments are mocked in this demo. No money moves.</p>
        <button onClick={() => navigate("/activity")} className="underline">What the agent checked</button>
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
        <div role="status" className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-lg rounded-2xl bg-wine-950 px-5 py-4 text-base text-cream-50 shadow-lg">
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

/** One line: are supplier bills covered? Tap for the day-by-day view. */
function StatusLine({ status }) {
  const ok = status.ok;
  return (
    <button onClick={() => navigate("/cash")}
      className={`mt-4 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ${ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`}>
      <span className={`h-3 w-3 shrink-0 rounded-full ${ok ? "bg-emerald-600" : "bg-red-600"}`} aria-hidden />
      <span className="text-base">
        {ok
          ? <>Supplier bills are covered through <strong>{fmtDay(status.covered_through)}</strong>.</>
          : <>Bills covered through <strong>{fmtDay(status.covered_through)}</strong>, then {usd(status.short_by)} short of your cushion on <strong>{fmtDay(status.short_on)}</strong>.</>}
      </span>
    </button>
  );
}
