// Home. Two jobs: never miss the 30-day rule (bills), and see what's moving in wine, with sources.
import { useEffect, useMemo, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { useFeed } from "../lib/feedStore.js";
import { usePay } from "../lib/pay.js";
import { usd, greeting } from "../lib/format.js";
import { useCountUp, stagger } from "../lib/anim.js";
import TrendCard, { EvidenceSheet } from "../components/TrendCard.jsx";
import { BillsCard, RainCard, PriceCard } from "../components/FeedCards.jsx";
import PromoCard, { PromoEmail, PromoEditor } from "../components/PromoCard.jsx";
import EmptyState, { notReady } from "../components/EmptyState.jsx";
import { navigate } from "../App.jsx";

const FILTERS = [["all", "All"], ["region", "Nearby"], ["press", "Press"], ["social", "Reddit"]];

export default function Feed() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState("all");
  const [all, setAll] = useState(false);
  const [toast, setToast] = useState(null);
  useEffect(() => { cellar.cash().then(setData); }, []);
  const blocked = data && notReady(data) ? data : null;
  const pay = usePay();
  const feed = useFeed(data && !blocked ? data.cards || [] : null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const isPaid = (inv) => !!pay.byInvoice[inv.id] && pay.byInvoice[inv.id].invoice_status !== "failed";
  const bills = feed.cards.find((c) => c.type === "payment" && c.payload?.invoices);
  const billsPaid = bills && (bills.status === "approved" || bills.payload.invoices.every(isPaid));
  const rain = feed.cards.find((c) => c.type === "info" && c.payload?.forecast_day && c.status === "pending");
  const price = feed.cards.find((c) => c.payload?.match && c.status === "pending");
  const promo = feed.cards.find((c) => c.type === "promo" && c.status !== "skipped");
  const [emailing, setEmailing] = useState(null);
  const [editingPromo, setEditingPromo] = useState(null);
  const bounced = Object.values(pay.byInvoice).filter((t) => t.invoice_status === "failed");
  const spent = Object.values(pay.byInvoice).filter((t) => t.invoice_status !== "failed").reduce((s, t) => s + t.amount, 0);
  const balance = useCountUp(data && !blocked ? data.starting_balance - spent : null);
  const trends = useMemo(() => (data?.trends || []).filter((t) => filter === "all" || t.kind === filter), [data, filter]);

  const payAll = async () => {
    const list = bills.payload.invoices.filter((i) => !isPaid(i));
    feed.approve(bills);
    for (const inv of list) await pay.approve(inv).catch(() => null);
    setToast(`Paying ${list.length} bills · ${usd(list.reduce((s, i) => s + i.amount, 0))}`);
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6">
      <header className="rise flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-wine-800 font-display text-lg text-cream-50">C</span>
        <span className="font-display text-xl text-wine-900">Cellar Agent</span>
      </header>
      <h1 className="rise mt-6 font-display text-4xl leading-tight text-wine-950" style={stagger(1)}>{greeting()}</h1>

      {!data && <p className="mt-8 text-muted">Loading…</p>}
      {blocked && <EmptyState data={blocked} />}

      {data && !blocked && (
        <>
          <button onClick={() => navigate("/balance")} className="rise press mt-5 flex w-full items-center justify-between rounded-3xl border border-cream-300 bg-cream-50 px-5 py-4 text-left shadow-sm" style={stagger(2)}>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Balance</div>
              <div className="text-3xl font-bold tabular-nums text-ink">{usd(balance)}</div>
            </div>
            <span className="text-sm font-semibold text-wine-700">Activity ›</span>
          </button>

          {bounced.length > 0 && (
            <button onClick={() => navigate("/pay")} className="rise mt-3 w-full rounded-2xl bg-red-600 px-4 py-3 text-left font-semibold text-white">
              {bounced.length} payment{bounced.length > 1 ? "s" : ""} bounced · fix now ›
            </button>
          )}

          <div className="mt-4 space-y-4">
            {bills && <BillsCard card={bills} paid={billsPaid} onPayAll={payAll} onOpen={() => navigate("/pay")} />}
            {!bills && (
              <div className="rise flex items-center gap-3 rounded-3xl bg-emerald-50 p-5 text-emerald-900">
                <span className="pop grid h-10 w-10 place-items-center rounded-full bg-emerald-600 text-xl font-bold text-white">✓</span>
                <span className="text-lg font-semibold">No bills due this week</span>
              </div>
            )}
            {rain && <RainCard card={rain} onDismiss={() => feed.skip(rain)} i={1} />}
            {promo && <PromoCard card={promo} onPush={setEmailing} onEdit={setEditingPromo} onSkip={feed.skip} i={2} />}
          </div>

          <section className="mt-10">
            <div className="rise flex items-end justify-between" style={stagger(3)}>
              <h2 className="font-display text-3xl text-wine-950">What's moving</h2>
              <span className="text-xs font-semibold text-muted">every trend cited</span>
            </div>
            <div className="rise mt-3 flex gap-2 overflow-x-auto pb-1" style={stagger(4)}>
              {FILTERS.map(([k, label]) => (
                <button key={k} onClick={() => { setFilter(k); setAll(false); }}
                  className={`press shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${filter === k ? "bg-wine-800 text-cream-50" : "bg-cream-200 text-ink"}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-4 space-y-4">
              {(all ? trends : trends.slice(0, 6)).map((t, i) => <TrendCard key={`${filter}-${t.id}`} trend={t} i={i % 6} onOpen={setOpen} />)}
              {!all && trends.length > 6 && (
                <button onClick={() => setAll(true)} className="press h-12 w-full rounded-2xl border border-cream-300 font-semibold text-wine-800">Show all {trends.length}</button>
              )}
              {price && (filter === "all" || filter === "region") && (
                <PriceCard card={price} i={trends.length}
                  onMatch={() => { feed.approve(price); setToast("Shelf tag updated (mock)"); }}
                  onSkip={() => feed.skip(price)} />
              )}
              {!trends.length && <p className="text-muted">Nothing here yet.</p>}
            </div>
          </section>

          <footer className="mt-12 space-y-1 text-center text-xs text-muted">
            <p>Payments are mocked. Trends: String scrapes of nearby shops, trade press and Reddit.</p>
            <button onClick={() => navigate("/activity")} className="underline">What the agent checked</button>
            <span aria-hidden> · </span>
            <button onClick={() => navigate("/onboarding")} className="underline">Your data</button>
          </footer>
        </>
      )}

      <EvidenceSheet trend={open} onClose={() => setOpen(null)} />
      {editingPromo && (
        <PromoEditor card={editingPromo} onClose={() => setEditingPromo(null)}
          onSave={(changes) => { feed.edit(editingPromo, changes); setEditingPromo(null); setToast("Discounts updated"); }} />
      )}
      {emailing && (
        <PromoEmail card={emailing} onClose={() => setEmailing(null)}
          onSend={() => { feed.approve(emailing); setEmailing(null); setToast("Sale email queued · demo, nothing was sent"); }} />
      )}
      {toast && (
        <div role="status" className="rise fixed inset-x-4 bottom-20 z-50 mx-auto max-w-lg rounded-2xl bg-wine-950 px-5 py-4 text-center text-base font-semibold text-cream-50 shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
