// The non-trend cards: this week's bills (30-day rule), the rain alert, and a competitor price match.
import { useState } from "react";
import { usd, fmtDay, daysBetween, todayNY } from "../lib/format.js";
import { useCountUp, stagger } from "../lib/anim.js";

/** Bills due this week under NY's 30-day rule. One tap pays them all (sandbox). */
export function BillsCard({ card, paid, onPayAll, onOpen }) {
  const invoices = card.payload.invoices;
  const total = useCountUp(card.amount);
  const today = todayNY();
  const urgent = invoices.filter((i) => daysBetween(today, i.due_on) <= 1).length;
  return (
    <section className="rise relative overflow-hidden rounded-3xl bg-wine-900 p-5 text-cream-50 shadow-lg" style={stagger(0, 80)}>
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide">30-day rule</span>
        {urgent > 0 && !paid && <span className="rounded-full bg-red-500 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">{urgent} due by tomorrow</span>}
      </div>
      <div className="mt-4 text-5xl font-bold tabular-nums">{usd(total)}</div>
      <div className="mt-1 text-lg text-cream-200">{card.title}</div>
      <div className="mt-4 flex -space-x-2">
        {invoices.slice(0, 7).map((i) => (
          <span key={i.id} title={i.supplier} className="grid h-9 w-9 place-items-center rounded-full border-2 border-wine-900 bg-cream-200 text-xs font-bold text-wine-900">
            {i.supplier.replace(/[^A-Za-z ]/g, "").split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("")}
          </span>
        ))}
        {invoices.length > 7 && <span className="grid h-9 w-9 place-items-center rounded-full border-2 border-wine-900 bg-wine-700 text-xs font-bold">+{invoices.length - 7}</span>}
      </div>
      {paid ? (
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-emerald-500/20 p-3">
          <span className="pop grid h-10 w-10 place-items-center rounded-full bg-emerald-500 text-xl font-bold">✓</span>
          <span className="text-lg font-semibold">Paying all {invoices.length}</span>
          <button onClick={onOpen} className="ml-auto text-sm font-semibold underline">Track</button>
        </div>
      ) : (
        <div className="mt-5 flex gap-2">
          <button onClick={onPayAll} className="press h-14 flex-1 rounded-2xl bg-cream-50 text-lg font-bold text-wine-900">Pay all</button>
          <button onClick={onOpen} className="press h-14 rounded-2xl border-2 border-white/30 px-5 text-lg font-semibold">See bills</button>
        </div>
      )}
      <p className="mt-3 text-center text-[11px] text-cream-200/80">Sandbox · no real money moves</p>
    </section>
  );
}

/** Rain alert: a big number over falling rain. */
export function RainCard({ card, onDismiss, i = 0 }) {
  const d = card.payload.forecast_day;
  const [drops] = useState(() => Array.from({ length: 28 }, () => ({ left: Math.random() * 100, delay: Math.random() * 1.2, dur: 0.6 + Math.random() * 0.5, o: 0.3 + Math.random() * 0.6 })));
  return (
    <section className="rise relative overflow-hidden rounded-3xl bg-gradient-to-b from-slate-600 via-slate-700 to-slate-800 p-5 text-white shadow-lg" style={stagger(i, 120)}>
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {drops.map((r, k) => <span key={k} className="rain-drop" style={{ left: `${r.left}%`, animationDelay: `${r.delay}s`, animationDuration: `${r.dur}s`, opacity: r.o }} />)}
      </div>
      <div className="relative">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide">{fmtDay(d.date)}</span>
          <span className="text-sm font-semibold">🌧 {d.weather.precip_prob}%</span>
        </div>
        <div className="mt-6 text-6xl font-bold tracking-tight">{card.title.replace("Walk-ins ", "")}</div>
        <div className="text-xl font-semibold">walk-ins</div>
        <div className="mt-4 flex items-center justify-between">
          <span className="text-sm text-white/80">Push delivery</span>
          <button onClick={onDismiss} className="press rounded-full bg-white/20 px-4 py-2 text-sm font-semibold">Got it</button>
        </div>
      </div>
    </section>
  );
}

/** A nearby shop is cheaper on something you stock. */
export function PriceCard({ card, onMatch, onSkip, i = 0 }) {
  const m = card.payload.match;
  return (
    <section className="rise rounded-3xl border border-cream-300 bg-cream-50 p-5 shadow-sm" style={stagger(i, 150)}>
      <span className="rounded-full bg-wine-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-wine-800">Price check</span>
      <h3 className="mt-3 font-display text-2xl leading-tight text-wine-950">{m.name.replace(/ 750ml$/, "")}</h3>
      <div className="mt-3 flex items-end gap-6">
        <div><div className="text-xs uppercase tracking-wide text-muted">{m.store.split(" ")[0]}</div><div className="text-3xl font-bold tabular-nums text-emerald-700">{usd(m.their_price, true)}</div></div>
        <div><div className="text-xs uppercase tracking-wide text-muted">{m.our_url ? <a href={m.our_url} target="_blank" rel="noreferrer" className="underline">You</a> : "You"}</div><div className="text-3xl font-bold tabular-nums text-ink">{usd(m.our_price, true)}</div></div>
        {m.url && <a href={m.url} target="_blank" rel="noreferrer" className="mb-1 ml-auto text-xs font-semibold text-wine-700 underline">Their listing</a>}
      </div>
      <div className="mt-4 flex gap-2">
        <button onClick={onMatch} className="press h-12 flex-1 rounded-2xl bg-wine-800 font-semibold text-cream-50">Match price</button>
        <button onClick={onSkip} className="press h-12 rounded-2xl px-5 font-medium text-muted">Skip</button>
      </div>
    </section>
  );
}
