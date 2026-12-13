// Next Pour: what's about to sell and what to pour into the order, in one place. The trend web on top; under it
// every suggested bottle as a card with − / + and Learn more (the trends, seasonality and citations behind it).
// Hovering a card lights its trends in the web; clicking a bottle in the web opens its card.
import { useMemo, useRef, useState } from "react";
import TrendWeb from "./TrendWeb.jsx";
import SourceCard from "./SourceCard.jsx";
import { picksFrom, seasonalTrend, CAT_COLOR } from "../lib/picks.js";
import { editOrderQuantity } from "../lib/orders.js";
import { usd } from "../lib/format.js";
import { kk } from "./Today.jsx";

const ICON = { seasonal: "🗓", nearby: "🏪", mention: "📰", trend: "📈", stock: "📦" };
const FIRST = 9;

function BigBottle({ color }) {
  return (
    <svg viewBox="0 0 40 96" className="h-28 w-12 drop-shadow-sm" aria-hidden="true">
      <path d="M15 2h10v24c0 8 10 10 10 22v41a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V48c0-12 10-14 10-22z" fill={color} />
      <path d="M7 54h26v22H7z" fill="#fffaf1" opacity="0.92" />
      <path d="M11 60h18M11 66h12" stroke={color} strokeWidth="2" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}

export default function NextPour({ today, order, notes, onApprove, onUpdate, onUndo, onTrend }) {
  const lines = order?.payload?.lines || [];
  const trends = useMemo(() => [seasonalTrend(lines), ...(today.trends || [])].filter(Boolean), [today.trends, lines]);
  const picks = useMemo(() => picksFrom(order, trends), [order, trends]);
  const [hot, setHot] = useState(null); // node id lit in the web ("p:SKU" or a trend id)
  const [open, setOpen] = useState(null); // sku with Learn more open
  const [all, setAll] = useState(false);
  const cardRefs = useRef({});
  const approved = order?.status === "approved";

  const live = picks.filter((p) => p.cases > 0).sort((a, b) => b.total - a.total);
  const removed = picks.filter((p) => p.cases === 0);
  const list = [...live, ...removed];
  const shown = all ? list : list.slice(0, FIRST);
  const total = live.reduce((s, p) => s + p.total, 0);
  const backing = new Set(live.flatMap((p) => p.trendIds)).size;

  const setCases = (p, cases) => { const c = editOrderQuantity(order, p.sku, Math.max(0, cases)); if (c) onUpdate(order, c); };
  const openPick = (p) => {
    setAll(true); setOpen(p.sku);
    setTimeout(() => cardRefs.current[p.sku]?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };
  const litPick = (p) => hot && (hot === "p:" + p.sku || p.trendIds.includes(hot));

  if (!order) return <p className="p-5 text-muted">No order to suggest right now.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cream-200 bg-cream-50/60 px-5 py-3">
        <p className="text-sm font-semibold text-ink">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500 live-dot" />
          {backing} trends behind {live.length} bottles
        </p>
        <p className="text-xs font-medium text-muted">Drag the web · tap a trend for its sources</p>
      </div>

      <TrendWeb trends={trends} picks={picks} hot={hot} onHot={setHot} onTrend={onTrend} onPick={openPick} />

      <div className="grid grid-cols-2 gap-3 px-4 pb-4 pt-2 md:grid-cols-3 md:px-5">
        {shown.map((p, i) => {
          const on = open === p.sku;
          const out = p.cases === 0;
          const tags = p.reasons.filter((r) => r.kind !== "stock").slice(0, 2);
          return (
            <article key={p.sku} ref={(el) => (cardRefs.current[p.sku] = el)}
              onPointerEnter={() => setHot("p:" + p.sku)} onPointerLeave={() => setHot(null)}
              className={`rise relative overflow-hidden rounded-2xl bg-white ring-1 transition-all duration-200 ${on ? "col-span-2 md:col-span-3" : ""} ${litPick(p) ? "-translate-y-0.5 shadow-lg ring-2 ring-amber-400" : "ring-cream-300 shadow-sm"} ${out ? "opacity-55" : ""}`}
              style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
              <div className={on ? "md:flex" : ""}>
                <div className={`relative grid place-items-center bg-gradient-to-b from-cream-50 to-cream-100 ${on ? "h-44 md:sticky md:top-4 md:h-64 md:w-52 md:shrink-0 md:self-start md:rounded-br-2xl" : "h-36"}`}>
                  {p.photo ? <img src={p.photo} alt="" loading="lazy" className="h-32 max-w-[70%] object-contain drop-shadow-md" /> : <BigBottle color={CAT_COLOR[p.cat]} />}
                  {p.is_new && <span className="absolute left-2 top-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">New</span>}
                </div>
                <div className="min-w-0 flex-1 p-3 md:p-4">
                  <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-snug text-ink">{p.name}</h3>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {tags.map((r, j) => (
                      <span key={j} className="max-w-full truncate rounded-full bg-cream-100 px-2 py-0.5 text-[11px] font-semibold text-ink">
                        {ICON[r.kind]} {r.kind === "seasonal" ? "Seasonal" : r.kind === "nearby" ? "New nearby" : r.kind === "mention" ? "In the news" : r.trend?.name}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center rounded-full bg-cream-100 ring-1 ring-cream-300">
                      <button aria-label={`One fewer case of ${p.name}`} disabled={approved || out} onClick={() => setCases(p, p.cases - 1)}
                        className="press grid h-8 w-8 place-items-center rounded-full text-lg font-bold text-wine-800 disabled:opacity-30">−</button>
                      <span className="min-w-[3.2rem] text-center text-xs font-bold tabular-nums text-ink">{p.cases} cs</span>
                      <button aria-label={`One more case of ${p.name}`} disabled={approved} onClick={() => setCases(p, p.cases + 1)}
                        className="press grid h-8 w-8 place-items-center rounded-full text-lg font-bold text-wine-800 disabled:opacity-30">+</button>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-ink">{out ? "Removed" : kk(p.total)}</span>
                  </div>
                  <button onClick={() => setOpen(on ? null : p.sku)} aria-expanded={on}
                    className="mt-2 flex w-full items-center justify-between text-xs font-semibold text-wine-800">
                    {on ? "Less" : "Learn more"}<span className={`transition-transform ${on ? "rotate-180" : ""}`}>▾</span>
                  </button>
                  {on && <WhyPanel p={p} onTrend={onTrend} />}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {list.length > FIRST && (
        <button onClick={() => setAll(!all)} className="mx-auto mb-4 block rounded-full px-4 py-2 text-sm font-semibold text-wine-800 ring-1 ring-cream-300 hover:bg-cream-100">
          {all ? "Show fewer" : `Show all ${list.length} bottles`}
        </button>
      )}

      <div className="sticky bottom-[5.5rem] z-10 border-t border-cream-200 bg-white/95 px-4 py-3 backdrop-blur md:px-5 lg:bottom-0">
        {approved ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-900">
            <span className="min-w-0 text-sm font-semibold">✓ Ordered · {notes?.[order.id] || "sent to your distributors (sandbox)"}</span>
            <button onClick={() => onUndo(order)} className="shrink-0 text-sm font-semibold text-wine-800">Undo</button>
          </div>
        ) : (
          <button onClick={() => onApprove(order)} disabled={!live.length}
            className="press flex h-14 w-full items-center justify-between rounded-2xl bg-wine-800 px-5 text-cream-50 shadow-lg disabled:opacity-40">
            <span className="text-sm font-semibold opacity-85">{live.length} bottles · {live.reduce((s, p) => s + p.cases, 0)} cases</span>
            <span className="text-lg font-bold">Approve order · {usd(total)}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Learn more: each reason in plain words, with the page behind it shown as the page. */
function WhyPanel({ p, onTrend }) {
  const w = p.why || {};
  const seen = new Set();
  return (
    <div className="fade mt-3 space-y-3 border-t border-cream-200 pt-3">
      {p.reasons.map((r, i) => (
        <div key={i}>
          <div className="flex items-start gap-2 text-sm font-semibold leading-snug text-ink"><span>{ICON[r.kind]}</span><span>{r.text}</span></div>
          {r.kind === "seasonal" && w.last_year_per_day != null && (
            <div className="ml-6 mt-2 space-y-1.5 text-xs font-semibold text-muted">
              {[["Last year, these weeks", w.last_year_per_day, "bg-emerald-600"], ["Your pace now", w.recent_per_day, "bg-emerald-300"]].map(([label, v, tone]) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="w-36 shrink-0">{label}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded-full bg-cream-100"><span className={`grow-x block h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, (v / Math.max(w.last_year_per_day, w.recent_per_day, 0.01)) * 100)}%` }} /></span>
                  <span className="w-16 text-right tabular-nums text-ink">{v.toFixed(1)}/day</span>
                </div>
              ))}
            </div>
          )}
          {r.url && !seen.has(r.url) && seen.add(r.url) && <div className="ml-6 mt-2"><SourceCard source={{ url: r.url, publisher: hostName(r.url) }} compact /></div>}
          {r.trend && (
            <div className="ml-6 mt-2 space-y-2">
              {r.trend.sources.filter((s) => s.url && !seen.has(s.url) && seen.add(s.url)).slice(0, 2).map((s) => <SourceCard key={s.url} source={s} compact />)}
              <button onClick={() => onTrend(r.trend)} className="text-xs font-semibold text-wine-800 underline">All {r.trend.sources.length} sources for {r.trend.name}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
const hostName = (u) => { try { return new URL(u).hostname.replace(/^(www|nyc)\./, ""); } catch { return ""; } };
