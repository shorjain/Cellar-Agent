// Pay queue: every supplier invoice, soonest first. One tap pays it (sandbox), status updates live.
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { loadFeedState } from "../lib/feedStore.js";
import { usePay, RAIL_LABEL, STEP_LABEL } from "../lib/pay.js";
import { mergeInvoices } from "../lib/invoices.js";
import { pickRail } from "../../netlify/server/payments.mjs";
import { usd, fmtDay } from "../lib/format.js";
import EmptyState, { notReady } from "../components/EmptyState.jsx";
import { navigate } from "../App.jsx";

export default function Pay() {
  const [cash, setCash] = useState(null);
  const [bounceNext, setBounceNext] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const pay = usePay();
  const [blocked, setBlocked] = useState(null);
  useEffect(() => { cellar.cash().then((c) => (notReady(c) ? setBlocked(c) : setCash(c))); }, []);

  const invoices = cash ? mergeInvoices(cash.invoices, loadFeedState(), pay.byInvoice) : [];
  const failed = invoices.filter((i) => i.status === "failed");
  const queue = invoices.filter((i) => i.status !== "paid" && i.status !== "failed").sort((a, b) => a.due_on.localeCompare(b.due_on));
  const paid = invoices.filter((i) => i.status === "paid").sort((a, b) => b.due_on.localeCompare(a.due_on));
  const soon = queue.filter((i) => i.left <= 7 || i.transfer);
  const later = queue.filter((i) => !soon.includes(i));
  const dueSoon = soon.reduce((s, i) => s + i.amount, 0);

  const unpaidSoon = soon.filter((i) => !i.transfer);
  const [paying, setPaying] = useState(false);
  const payAll = async () => {
    setPaying(true);
    for (const inv of unpaidSoon) await pay.approve(inv).catch(() => null);
    setPaying(false);
  };
  const approve = async (inv, opts = {}) => {
    await pay.approve(inv, { ...opts, ...(bounceNext ? { simulate: "fail" } : {}) });
    setBounceNext(false);
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6">
      <header className="flex items-center justify-between gap-2">
        <div>
          <button onClick={() => navigate("/feed")} className="text-sm font-semibold text-wine-700">‹ Feed</button>
          <h1 className="font-display text-3xl text-wine-950">Bills</h1>
        </div>
        <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900">Sandbox · no money moves</span>
      </header>
      {blocked && <EmptyState data={blocked} />}

      {cash && (
        <section className="mt-6">
          <div className="text-sm font-medium text-muted">Due in the next 7 days</div>
          <div className="text-5xl font-bold">{usd(dueSoon)}</div>
          <div className="mt-1 text-base text-muted">{soon.length} invoice{soon.length === 1 ? "" : "s"} this week · {later.length} later</div>
          {unpaidSoon.length > 0 ? (
            <button onClick={payAll} disabled={paying}
              className="press mt-4 h-14 w-full rounded-2xl bg-wine-800 text-lg font-bold text-cream-50 disabled:opacity-60">
              {paying ? "Paying…" : `Pay all ${unpaidSoon.length} · ${usd(unpaidSoon.reduce((s, i) => s + i.amount, 0))}`}
            </button>
          ) : soon.length > 0 && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-emerald-50 p-3 text-emerald-900">
              <span className="pop grid h-9 w-9 place-items-center rounded-full bg-emerald-600 font-bold text-white">✓</span>
              <span className="font-semibold">All of this week's bills are on their way</span>
            </div>
          )}
        </section>
      )}

      {failed.map((i) => (
        <div key={i.id} role="alert" className="mt-5 rounded-2xl border-2 border-red-600 bg-red-50 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-red-800">Payment bounced</div>
          <div className="mt-1 font-display text-xl text-red-950">{i.supplier} · {usd(i.amount)}</div>
          <div className="mt-1 text-sm text-red-900">
            {i.transfer?.return_reason || "Returned by the bank"} · due {fmtDay(i.due_on)} ({i.left < 0 ? `${-i.left}d late` : `${i.left}d left`})
          </div>
          <button onClick={() => approve(i, { rail: "wire" })}
            className="mt-3 h-14 w-full rounded-xl bg-red-700 text-lg font-semibold text-white active:bg-red-800">
            Retry by wire
          </button>
        </div>
      ))}

      <section className="mt-6 space-y-3">
        {soon.map((i) => <InvoiceRow key={i.id} inv={i} onPay={() => approve(i)} />)}
        {cash && queue.length === 0 && failed.length === 0 && <p className="text-lg text-muted">Everything is paid.</p>}
      </section>

      {later.length > 0 && (
        <section className="mt-8">
          <button onClick={() => setShowLater(!showLater)} aria-expanded={showLater}
            className="flex h-12 w-full items-center justify-between text-sm font-semibold uppercase tracking-wide text-muted">
            <span>Later · {later.length} invoices · {usd(later.reduce((s, i) => s + i.amount, 0))}</span>
            <span aria-hidden>{showLater ? "−" : "+"}</span>
          </button>
          {showLater && (
            <ul className="divide-y divide-cream-300 rounded-2xl border border-cream-300 bg-cream-50">
              {later.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{i.supplier}</div>
                    <div className="text-sm text-muted">Due {fmtDay(i.due_on)} · {i.left}d{i.reminder ? ` · ${i.reminder.text}` : ""}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-semibold tabular-nums">{usd(i.amount)}</span>
                    <button onClick={() => approve(i)} className="h-11 rounded-lg border-2 border-wine-800 px-3 text-sm font-semibold text-wine-800 active:bg-wine-50">Pay</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {paid.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Paid</h2>
          <ul className="mt-3 divide-y divide-cream-300 rounded-2xl border border-cream-300 bg-cream-50">
            {(showPaid ? paid : paid.slice(0, 5)).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{i.supplier}</div>
                  <div className="text-sm text-muted">
                    {i.id}{i.transfer ? ` · ${RAIL_LABEL[i.transfer.rail]} ${i.transfer.id.slice(-6)}` : ""}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-semibold tabular-nums">{usd(i.amount)}</div>
                  <div className="text-xs font-semibold text-emerald-800">✓ Paid</div>
                </div>
              </li>
            ))}
          </ul>
          {paid.length > 5 && (
            <button onClick={() => setShowPaid(!showPaid)} className="mt-2 h-11 w-full rounded-xl text-sm font-semibold text-wine-800 active:bg-cream-200">
              {showPaid ? "Show fewer" : `Show all ${paid.length} paid`}
            </button>
          )}
        </section>
      )}

      <footer className="mt-12 space-y-3 text-center text-sm text-muted">
        <p>Payments run in a sandbox. No money moves.</p>
        <label className="flex items-center justify-center gap-2">
          <input type="checkbox" checked={bounceNext} onChange={(e) => setBounceNext(e.target.checked)} className="h-5 w-5 accent-red-700" />
          Demo: make the next payment bounce
        </label>
        <button onClick={pay.reset} className="underline">Reset payments</button>
        {pay.ready && <p className="text-xs">{pay.server ? "Live via Netlify Server" : "Offline demo mode"}</p>}
      </footer>
    </main>
  );
}

function InvoiceRow({ inv, onPay }) {
  const t = inv.transfer;
  const inFlight = t && !["settled", "returned"].includes(t.status);
  const rail = pickRail(inv);
  const urgent = inv.left <= 2;
  return (
    <article className={`rounded-2xl border bg-cream-50 p-4 shadow-sm ${urgent ? "border-red-300" : "border-cream-300"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display text-xl leading-tight text-wine-950">{inv.supplier}</div>
          <div className="text-sm text-muted">{inv.id} · delivered {fmtDay(inv.delivered_on)}</div>
        </div>
        <div className="shrink-0 text-2xl font-bold tabular-nums">{usd(inv.amount)}</div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className={`font-semibold ${urgent ? "text-red-700" : "text-ink"}`}>
          Due {fmtDay(inv.due_on)} · {inv.left < 0 ? `${-inv.left}d late` : inv.left === 0 ? "today" : `${inv.left}d left`}
        </span>
        {inv.reminder && (
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${inv.reminder.level >= 3 ? "bg-red-100 text-red-800" : inv.reminder.level === 2 ? "bg-amber-100 text-amber-900" : "bg-cream-200 text-ink"}`}>
            {inv.reminder.text}
          </span>
        )}
      </div>
      {inFlight ? (
        <Progress t={t} />
      ) : (
        <button onClick={onPay}
          className="mt-4 h-14 w-full rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 shadow-sm active:bg-wine-900">
          Pay {usd(inv.amount)} · {RAIL_LABEL[rail]}
        </button>
      )}
    </article>
  );
}

function Progress({ t }) {
  const steps = ["pending_submission", "submitted", "settled"];
  const at = steps.indexOf(t.status);
  return (
    <div className="mt-4" aria-live="polite">
      <div className="flex gap-1.5">
        {steps.map((s, i) => (
          <div key={s} className={`h-2 flex-1 rounded-full ${i <= at ? "bg-wine-800" : "bg-cream-300"} ${i === at ? "animate-pulse" : ""}`} />
        ))}
      </div>
      <div className="mt-2 text-sm font-medium text-wine-800">
        {STEP_LABEL[t.status]} {RAIL_LABEL[t.rail]} {t.id.slice(-6)}
      </div>
    </div>
  );
}
