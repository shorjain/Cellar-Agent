// Promotions: wines that need to move, each with a sale price and why (with sources). The heading shows the
// impact of the whole sale: cash freed from stock, and the margin on those bottles before -> after.
// Push via email (primary) opens one newsletter draft for the whole sale (sending is a demo no-op);
// Edit (secondary) lets the owner drop wines or change the % off, never below the minimum margin.
import { useMemo, useState } from "react";
import { usd, fmtDay } from "../lib/format.js";
import { stagger } from "../lib/anim.js";
import { Sheet } from "./OrderEditor.jsx";

const TAG = {
  slow: "bg-amber-100 text-amber-900",
  trend: "bg-sky-100 text-sky-900",
  price: "bg-stone-200 text-stone-800",
};

// Same math as shared/brain/promos.js (kept in sync): .99 shelf prices, weighted margin, cash tied up
export const toShelf = (n) => { const f = Math.floor(n); return Math.round((n - f >= 0.99 ? f + 0.99 : f - 0.01) * 100) / 100; };
export function promoImpact(lines) {
  let cost = 0, regular = 0, sale = 0;
  for (const l of lines) { cost += l.stock * (l.cost || 0); regular += l.stock * l.price; sale += l.stock * l.sale_price; }
  const pct = (rev) => (rev > 0 ? Math.round(((rev - cost) / rev) * 1000) / 10 : null);
  return { cash_tied: Math.round(cost), margin_before: pct(regular), margin_after: pct(sale) };
}
/** Largest % off (in 5% steps) that keeps a wine's margin at or above the floor. */
export function maxPctOff(l, minMargin = 0.2) {
  let pct = 50;
  while (pct > 0 && toShelf(l.price * (1 - pct / 100)) < (l.cost || 0) / (1 - minMargin)) pct -= 5;
  return pct;
}
const pctLabel = (n) => (n == null ? "–" : `${Math.round(n)}%`);

function draftEmail(lines, until) {
  return {
    subject: `On sale this week: ${lines.length} bottle${lines.length === 1 ? "" : "s"} we love`,
    body: [
      "Hi there,", "",
      `A few bottles from our shelves are on sale through ${fmtDay(until)}:`, "",
      ...lines.map((l) => `• ${l.name}: ${usd(l.sale_price, true)} (was ${usd(l.price, true)})`), "",
      "Stop by, or reply to this email and we'll set a bottle aside for you.", "",
      "Cheers,", "The shop",
    ].join("\n"),
  };
}

function Impact({ p }) {
  const imp = p.margin_before != null ? p : { ...p, ...promoImpact(p.lines) };
  return (
    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
      <div><span className="text-2xl font-bold tabular-nums text-ink">{usd(imp.cash_tied)}</span> <span className="text-sm text-muted">freed from stock</span></div>
      <div><span className="text-2xl font-bold tabular-nums text-ink">{pctLabel(imp.margin_before)} → {pctLabel(imp.margin_after)}</span> <span className="text-sm text-muted">margin</span></div>
    </div>
  );
}

export default function PromoCard({ card, onPush, onEdit, onSkip, i = 0 }) {
  const p = card.payload;
  const [open, setOpen] = useState(null);
  if (card.status === "approved") {
    return (
      <section className="rise rounded-3xl bg-emerald-50 p-5 text-emerald-900" style={stagger(i, 80)}>
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-900">Promotions</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />Running
          </span>
        </div>
        <div className="mt-3 text-lg font-semibold">{p.lines.length} wine{p.lines.length === 1 ? "" : "s"} on sale through {fmtDay(p.until)}</div>
        <div className="text-sm">Sale email queued · demo, nothing was sent</div>
      </section>
    );
  }
  return (
    <section className="rise rounded-3xl border border-cream-300 bg-cream-50 p-5 shadow-sm" style={stagger(i, 80)}>
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-900">Promotions</span>
        <span className="rounded-full bg-cream-200 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Suggested</span>
      </div>
      <h2 className="mt-3 font-display text-2xl leading-tight text-wine-950">Put {p.lines.length} wine{p.lines.length === 1 ? "" : "s"} on sale</h2>
      <Impact p={p} />
      <p className="mt-1 text-sm text-muted">Through {fmtDay(p.until)}</p>

      <ul className="mt-4 divide-y divide-cream-200 rounded-2xl bg-cream-100">
        {p.lines.map((l) => (
          <li key={l.sku}>
            <button onClick={() => setOpen(open === l.sku ? null : l.sku)} aria-expanded={open === l.sku} className="w-full px-3 py-3 text-left">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{l.name}</div>
                  <div className="text-sm text-muted">{l.stock} on hand</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-bold tabular-nums text-emerald-800">{usd(l.sale_price, true)}</div>
                  <div className="text-xs text-muted"><s>{usd(l.price, true)}</s> · {l.discount_pct}% off</div>
                </div>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {l.tags.map((t) => (
                  <span key={t.kind} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TAG[t.kind] || TAG.price}`}>
                    {t.kind === "slow" ? "▼ " : ""}{t.text}
                  </span>
                ))}
              </div>
            </button>
            {open === l.sku && (
              <ul className="space-y-1.5 border-t border-cream-200 bg-cream-50 px-3 py-2.5 text-sm">
                {l.tags.map((t) => (
                  <li key={t.kind} className="leading-snug">
                    {t.detail || t.text}{" "}
                    {t.url
                      ? <a href={t.url} target="_blank" rel="noreferrer" className="ml-1 whitespace-nowrap rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-cream-300">{t.source} ↗</a>
                      : <span className="ml-1 whitespace-nowrap rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-cream-300">{t.source}</span>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-5 flex gap-2">
        <button onClick={() => onPush(card)} className="press inline-flex h-14 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-wine-800 px-3 text-base font-bold text-cream-50">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h18v12H3zM3 7l9 6 9-6" /></svg>
          Push via email
        </button>
        {onEdit && (
          <button onClick={() => onEdit(card)} className="press h-14 rounded-2xl border-2 border-wine-800 px-4 text-base font-semibold text-wine-800">Edit</button>
        )}
        <button onClick={() => onSkip(card)} className="press h-14 rounded-2xl px-3 text-base font-medium text-muted">Skip</button>
      </div>
    </section>
  );
}

/** Edit discounts: include/exclude wines, change % off (5% steps). Live impact; never below the minimum margin. */
export function PromoEditor({ card, onSave, onClose }) {
  const p = card.payload;
  const minMargin = p.min_margin ?? 0.2;
  const [rows, setRows] = useState(p.lines.map((l) => ({ ...l, on: true })));
  const floorPct = (l) => maxPctOff(l, minMargin);
  const setPct = (sku, pct) => setRows((rs) => rs.map((r) => {
    if (r.sku !== sku) return r;
    const capped = Math.max(5, Math.min(pct, floorPct(r)));
    return { ...r, discount_pct: capped, sale_price: toShelf(r.price * (1 - capped / 100)) };
  }));
  const kept = rows.filter((r) => r.on);
  const imp = useMemo(() => promoImpact(kept), [kept]);
  const save = () => {
    const lines = kept.map(({ on, ...l }) => l);
    onSave({ payload: { ...p, lines, ...promoImpact(lines), email: draftEmail(lines, p.until) }, amount: promoImpact(lines).cash_tied });
  };

  return (
    <Sheet title="Edit discounts" onClose={onClose}>
      <div className="rounded-2xl bg-cream-200 p-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">Impact</div>
        <div className="mt-1 flex flex-wrap gap-x-5">
          <div><span className="text-2xl font-bold tabular-nums">{usd(imp.cash_tied)}</span> <span className="text-sm text-muted">freed from stock</span></div>
          <div><span className="text-2xl font-bold tabular-nums">{pctLabel(imp.margin_before)} → {pctLabel(imp.margin_after)}</span> <span className="text-sm text-muted">margin</span></div>
        </div>
        <p className="mt-1 text-xs text-muted">No wine goes below a {Math.round(minMargin * 100)}% margin.</p>
      </div>
      <ul className="mt-4 space-y-3">
        {rows.map((r) => {
          const max = floorPct(r);
          return (
            <li key={r.sku} className={`rounded-2xl border border-cream-300 bg-cream-50 p-4 ${r.on ? "" : "opacity-50"}`}>
              <label className="flex items-start gap-3">
                <input type="checkbox" checked={r.on} onChange={(e) => setRows((rs) => rs.map((x) => (x.sku === r.sku ? { ...x, on: e.target.checked } : x)))}
                  className="mt-1 h-5 w-5 accent-wine-800" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{r.name}</span>
                  <span className="text-sm text-muted">{r.stock} on hand · regular {usd(r.price, true)}</span>
                </span>
              </label>
              {r.on && (
                <div className="mt-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <button aria-label="Less off" onClick={() => setPct(r.sku, r.discount_pct - 5)} disabled={r.discount_pct <= 5}
                      className="h-11 w-11 rounded-full border-2 border-wine-800 text-xl font-semibold text-wine-800 disabled:opacity-30">−</button>
                    <div className="w-16 text-center text-xl font-bold tabular-nums">{r.discount_pct}%</div>
                    <button aria-label="More off" onClick={() => setPct(r.sku, r.discount_pct + 5)} disabled={r.discount_pct >= max}
                      className="h-11 w-11 rounded-full border-2 border-wine-800 text-xl font-semibold text-wine-800 disabled:opacity-30">+</button>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold tabular-nums text-emerald-800">{usd(r.sale_price, true)}</div>
                    {r.discount_pct >= max && <div className="text-xs text-muted">max at {Math.round(minMargin * 100)}% margin</div>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-0 -mx-4 mt-4 flex gap-2 bg-cream-100/95 px-4 py-4 backdrop-blur">
        <button onClick={onClose} className="h-14 rounded-xl px-5 text-lg font-medium text-muted">Cancel</button>
        <button onClick={save} disabled={!kept.length} className="press h-14 flex-1 rounded-xl bg-wine-800 text-lg font-bold text-cream-50 disabled:opacity-40">Save changes</button>
      </div>
    </Sheet>
  );
}

/** One newsletter draft for the whole sale, built from the current lines. "Send" is a demo no-op. */
export function PromoEmail({ card, onSend, onClose }) {
  const p = card.payload;
  const initial = draftEmail(p.lines, p.until);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const field = "mt-1 w-full rounded-xl border border-cream-300 bg-white px-3 text-base";
  return (
    <Sheet title="Email to your newsletter" onClose={onClose}>
      <p className="text-sm text-muted">The agent drafted this from the sale. Edit anything, then send.</p>
      <label className="mt-4 block text-xs font-semibold uppercase tracking-wide text-muted">To
        <div className={`${field} flex h-12 items-center normal-case tracking-normal text-ink`}>Newsletter subscribers</div>
      </label>
      <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-muted">Subject
        <input className={`${field} h-12`} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-muted">Message
        <textarea className={`${field} min-h-72 py-3 font-sans leading-relaxed normal-case tracking-normal`} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Demo: sending is not connected yet, so no email goes out.</p>
      <div className="sticky bottom-0 -mx-4 mt-4 flex gap-2 bg-cream-100/95 px-4 py-4 backdrop-blur">
        <button onClick={onClose} className="h-14 rounded-xl px-5 text-lg font-medium text-muted">Cancel</button>
        <button onClick={() => onSend({ subject, body })} disabled={!subject.trim() || !body.trim()}
          className="press h-14 flex-1 rounded-xl bg-wine-800 text-lg font-bold text-cream-50 disabled:opacity-40">
          Send to newsletter
        </button>
      </div>
    </Sheet>
  );
}
