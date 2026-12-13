// One trend: name, one big number, who says so (chips), and the sources one tap away.
import { useState } from "react";
import { stagger } from "../lib/anim.js";

const KIND = {
  region: { label: "Nearby", tone: "bg-wine-800 text-cream-50", icon: "M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
  press: { label: "Trade press", tone: "bg-ink text-cream-50", icon: "M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5" },
  social: { label: "Reddit", tone: "bg-orange-600 text-white", icon: "M4 5h16v11H8l-4 4z" },
};
const ARROW = { up: "↑", down: "↓" };

export default function TrendCard({ trend, i, onOpen }) {
  const k = KIND[trend.kind] || KIND.press;
  const publishers = [...new Set(trend.sources.filter((s) => s.publisher !== "You").map((s) => s.publisher))];
  const up = trend.direction === "up", down = trend.direction === "down";
  return (
    <button onClick={() => onOpen(trend)} style={stagger(i, 150)}
      className={`rise press block w-full overflow-hidden rounded-3xl border border-cream-300 bg-cream-50 p-5 text-left shadow-sm ${trend.fit?.level === "off" ? "opacity-70" : ""}`}>
      <div className="flex items-center justify-between">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${k.tone}`}>
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={k.icon} /></svg>
          {k.label}
        </span>
        <span className="text-xs font-semibold text-wine-700">{trend.sources.length} source{trend.sources.length === 1 ? "" : "s"} ›</span>
      </div>

      <div className="mt-3 flex items-end justify-between gap-3">
        <h3 className="font-display text-2xl leading-tight text-wine-950">{trend.name}</h3>
        <div className={`shrink-0 text-right ${up ? "text-emerald-700" : down ? "text-red-700" : "text-wine-800"}`}>
          <div className="flex items-center justify-end gap-1 text-3xl font-bold tabular-nums">
            <span className={up ? "nudge inline-block" : ""}>{ARROW[trend.direction] || ""}</span>{trend.stat}
          </div>
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{trend.statLabel}</div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {trend.evidence.map((e) => (
          <span key={e.who} className={`rounded-full px-2.5 py-1 text-xs ${e.who === "You" ? (e.gap ? "bg-amber-100 font-semibold text-amber-900" : "bg-cream-200 font-semibold text-ink") : "bg-cream-200 text-ink"}`}>
            <span className="font-semibold">{e.who}</span>{e.similar ? <span className="text-muted"> (similar shop)</span> : null} {e.text}
          </span>
        ))}
      </div>
      {trend.fit?.level === "fits" && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">✓ Fits your shop · {trend.fit.reason}</p>
      )}
      {trend.fit?.level === "off" && (
        <p className="mt-3 inline-flex rounded-full bg-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-700">Not your focus</p>
      )}
      {publishers.length > 0 && (
        <p className="mt-3 truncate text-xs text-muted">{publishers.slice(0, 3).join(" · ")}{publishers.length > 3 ? ` +${publishers.length - 3}` : ""}</p>
      )}
    </button>
  );
}

/** Bottom sheet with every citation: publisher, headline (links out), the sentence that backs it. */
export function EvidenceSheet({ trend, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!trend) return null;
  return (
    <div className="fade fixed inset-0 z-50 flex items-end bg-black/40" onClick={onClose}>
      <div className="sheet mx-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-cream-50 p-5 pb-10" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Sources for ${trend.name}`}>
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-cream-300" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl leading-tight text-wine-950">{trend.name}</h2>
            <p className="mt-1 text-lg font-semibold text-wine-800">{trend.stat} <span className="text-sm font-medium text-muted">{trend.statLabel}</span></p>
          </div>
          <button onClick={onClose} className="h-10 w-10 shrink-0 rounded-full bg-cream-200 text-xl text-ink" aria-label="Close">×</button>
        </div>
        <h3 className="mt-6 text-xs font-semibold uppercase tracking-wide text-muted">Evidence</h3>
        <ol className="mt-2 space-y-3">
          {trend.sources.map((s, i) => {
            const body = (
              <>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-wine-700">{s.publisher}</div>
                <div className="mt-0.5 font-semibold leading-snug text-ink">{s.title}</div>
                {s.quote && <p className="mt-1.5 border-l-2 border-wine-600 pl-3 text-sm italic leading-snug text-muted">“{s.quote}”</p>}
                {s.url && <div className="mt-1.5 truncate text-xs text-wine-700 underline">{s.url.replace(/^https?:\/\/(www\.)?/, "")}</div>}
              </>
            );
            return (
              <li key={i} className="rise" style={stagger(i)}>
                {s.url
                  ? <a href={s.url} target="_blank" rel="noreferrer" className="press block rounded-2xl bg-white p-4 shadow-sm">{body}</a>
                  : <div className="rounded-2xl bg-amber-50 p-4">{body}</div>}
              </li>
            );
          })}
        </ol>
        <button onClick={() => { navigator.clipboard?.writeText(trend.sources.filter((s) => s.url).map((s) => `${s.publisher}: ${s.title} ${s.url}`).join("\n")); setCopied(true); }}
          className="mt-5 w-full rounded-xl border border-cream-300 py-3 text-sm font-semibold text-wine-800">
          {copied ? "Copied ✓" : "Copy sources"}
        </button>
      </div>
    </div>
  );
}
