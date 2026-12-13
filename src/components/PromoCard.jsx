// Promotions: wines that need to move, each with a suggested sale price and why (with sources),
// and a "Push via email" CTA that opens an editable newsletter draft. Sending is a demo no-op for now.
import { useState } from "react";
import { usd, fmtDay } from "../lib/format.js";
import { stagger } from "../lib/anim.js";
import { Sheet } from "./OrderEditor.jsx";

const TAG = {
  slow: "bg-amber-100 text-amber-900",
  trend: "bg-sky-100 text-sky-900",
  price: "bg-stone-200 text-stone-800",
};

export default function PromoCard({ card, onPush, onSkip, i = 0 }) {
  const p = card.payload;
  const [open, setOpen] = useState(null);
  if (card.status === "approved") {
    return (
      <section className="rise flex items-center gap-3 rounded-3xl bg-emerald-50 p-5 text-emerald-900" style={stagger(i, 80)}>
        <span className="pop grid h-10 w-10 place-items-center rounded-full bg-emerald-600 text-xl font-bold text-white">✓</span>
        <div>
          <div className="text-lg font-semibold">Sale email queued</div>
          <div className="text-sm">{p.lines.length} wines on sale through {fmtDay(p.until)} · demo, nothing was sent</div>
        </div>
      </section>
    );
  }
  return (
    <section className="rise rounded-3xl border border-cream-300 bg-cream-50 p-5 shadow-sm" style={stagger(i, 80)}>
      <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-900">Promotions</span>
      <h2 className="mt-3 font-display text-2xl leading-tight text-wine-950">{card.title}</h2>
      <p className="mt-1 text-base text-muted">Frees up to <strong className="text-ink">{usd(p.cash_tied)}</strong> tied up in stock · through {fmtDay(p.until)}</p>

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
                <li className="text-muted">Sale price keeps at least 20% over your cost ({usd(l.cost, true)}).</li>
              </ul>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-5 flex gap-2">
        <button onClick={() => onPush(card)} className="press inline-flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-wine-800 text-lg font-bold text-cream-50">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h18v12H3zM3 7l9 6 9-6" /></svg>
          Push via email
        </button>
        <button onClick={() => onSkip(card)} className="press h-14 rounded-2xl px-4 text-lg font-medium text-muted">Skip</button>
      </div>
    </section>
  );
}

/** Editable newsletter draft. "Send" is a demo no-op: it only confirms. */
export function PromoEmail({ card, onSend, onClose }) {
  const p = card.payload;
  const [subject, setSubject] = useState(p.email.subject);
  const [body, setBody] = useState(p.email.body);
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
