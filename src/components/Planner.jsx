// Order planner: we advise, the owner decides. The shelf as it stands (fastest sellers first), the model's plan as
// a starting point, and any quantity the owner wants. "Finalize plan" runs his plan through the same forecast and
// cash model (shared/brain/planner.js) and shows what it does: a health score, one plain sentence, the
// numbers vs the recommended plan, and the weekly cash picture.
import { useMemo, useState } from "react";
import { scorePlan, clonePlan } from "../../shared/brain/planner.js";
import WineGlass from "./WineGlass.jsx";
import PlanChart from "./PlanChart.jsx";
import { photoOf, categoryOf, CAT_COLOR } from "../lib/picks.js";

const usd = (n) => (n < 0 ? "−" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const SPEED = { Fast: "bg-emerald-100 text-emerald-900", Steady: "bg-amber-100 text-amber-900", Slow: "bg-cream-200 text-ink/70" };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function Bottle({ name, sku }) {
  const photo = photoOf(name);
  if (photo) return <img src={photo} alt="" className="h-12 w-8 shrink-0 object-contain" />;
  return (
    <svg viewBox="0 0 40 96" className="h-12 w-5 shrink-0" aria-hidden="true">
      <path d="M15 2h10v24c0 8 10 10 10 22v41a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V48c0-12 10-14 10-22z" fill={CAT_COLOR[categoryOf(name, sku)] || "#6b1028"} />
    </svg>
  );
}

export default function Planner({ ctx }) {
  const rec = ctx.recommended;
  const recScore = useMemo(() => scorePlan(ctx, rec), [ctx]);
  const [draft, setDraft] = useState(() => clonePlan(rec));
  const [final, setFinal] = useState(() => clonePlan(rec));
  const [result, setResult] = useState(recScore);
  const [busy, setBusy] = useState(false);
  const dirty = !same(draft, final);
  const isRec = same(draft, rec);

  const set = (sku, patch) => setDraft((d) => ({ ...d, [sku]: { ...d[sku], ...patch } }));
  const finalize = () => {
    setBusy(true);
    const plan = clonePlan(draft);
    setTimeout(() => { setFinal(plan); setResult(scorePlan(ctx, plan)); setBusy(false); }, 1100);
  };
  const shelf = [...ctx.items].sort((a, b) => b.per_week - a.per_week);
  const draftCost = ctx.items.reduce((s, i) => s + (draft[i.sku]?.include ? (draft[i.sku].cases || 0) * i.case_size * i.unit_cost : 0), 0);

  const chips = [
    { label: "Order cost", v: result.order_cost, d: result.order_cost - recScore.order_cost, good: "down" },
    { label: "Expected profit", v: result.profit, d: result.profit - recScore.profit, good: "up" },
    { label: "Lowest cash point", v: result.low_point.balance, d: result.low_point.balance - recScore.low_point.balance, good: "up" },
    { label: "Unsold stock", v: result.unsold_usd, d: result.unsold_usd - recScore.unsold_usd, good: "down" },
  ];

  return (
    <div className="pb-2">
      {/* ---- what's on the shelf now ---- */}
      <section className="px-5 pt-5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="font-display text-lg text-ink">On your shelf now</h3>
          <span className="text-xs font-semibold text-muted">fastest-selling first</span>
        </div>
        <div className="no-scrollbar -mx-5 mt-3 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1">
          {shelf.map((i, n) => {
            const wl = i.weeks_left;
            return (
              <div key={i.sku} className="rise w-40 shrink-0 snap-start rounded-2xl bg-white p-3 ring-1 ring-cream-300" style={{ animationDelay: `${n * 40}ms` }}>
                <div className="flex items-start justify-between gap-1">
                  <Bottle name={i.name} sku={i.sku} />
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SPEED[i.speed]}`}>{i.speed}</span>
                </div>
                <div className="mt-2 line-clamp-2 min-h-[2.25rem] text-[13px] font-bold leading-snug text-ink">{i.name}</div>
                <dl className="mt-2 grid grid-cols-3 gap-1 text-center">
                  {[["on hand", i.stock], ["sells/wk", Math.round(i.per_week)], ["wks left", wl >= 20 ? "20+" : wl.toFixed(1)]].map(([l, v]) => (
                    <div key={l} className="rounded-lg bg-cream-50 py-1"><dd className={`text-sm font-extrabold tabular-nums ${l === "wks left" && wl < 1.5 ? "text-red-700" : "text-ink"}`}>{v}</dd><dt className="text-[9.5px] font-semibold text-muted">{l}</dt></div>
                  ))}
                </dl>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-cream-100">
                  <div className={`grow-x h-full rounded-full ${wl < 1.5 ? "bg-red-500" : wl < 4 ? "bg-amber-400" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, (wl / 6) * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---- the plan ---- */}
      <section className="mt-6 px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="font-display text-lg text-ink">{isRec ? "Recommended plan" : "Your plan"}</h3>
            {dirty ? <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">Unsaved changes</span>
              : <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">Finalized</span>}
          </div>
          <button onClick={() => setDraft(clonePlan(rec))} disabled={isRec}
            className="press rounded-full px-3 py-1.5 text-xs font-semibold text-wine-800 ring-1 ring-cream-300 hover:bg-cream-100 disabled:opacity-40">Reset to recommended</button>
        </div>
        <p className="mt-1 text-sm text-muted">On top of what's on the shelf. The model suggests; you set any amount.</p>
        <ul className="mt-3 divide-y divide-cream-200 overflow-hidden rounded-2xl bg-white ring-1 ring-cream-300">
          {ctx.items.map((i) => {
            const p = draft[i.sku] || { cases: 0, include: false };
            const on = p.include;
            const btl = (p.cases || 0) * i.case_size;
            const changed = p.cases !== rec[i.sku].cases || p.include !== rec[i.sku].include;
            const cover = i.per_week > 0 ? (i.stock + (on ? btl : 0)) / i.per_week : 99;
            return (
              <li key={i.sku} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 transition-colors sm:flex-nowrap sm:px-4 ${on ? "" : "bg-cream-50/70"} ${changed ? "bg-amber-50/40" : ""}`}>
                <label className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                  <input type="checkbox" checked={on} onChange={(e) => set(i.sku, { include: e.target.checked, cases: e.target.checked && !p.cases ? Math.max(1, i.model_cases) : p.cases })}
                    className="h-5 w-5 shrink-0 accent-wine-800" aria-label={`Include ${i.name}`} />
                  <Bottle name={i.name} sku={i.sku} />
                  <span className={`min-w-0 ${on ? "" : "opacity-50"}`}>
                    <span className="block truncate text-sm font-bold text-ink">{i.name}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {i.tags.map((t, n) => <span key={n} className={`max-w-full truncate rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${n ? "bg-cream-100 text-ink/70" : "bg-wine-50 text-wine-800"}`}>{t}</span>)}
                    </span>
                  </span>
                </label>
                <div className={`ml-auto flex items-center gap-3 ${on ? "" : "opacity-40"}`}>
                  <span className="hidden text-right text-[11px] leading-tight text-muted sm:block">
                    <span className="block font-semibold tabular-nums text-ink">{btl} btl</span>
                    covers {cover >= 20 ? "20+" : cover.toFixed(1)} wks
                  </span>
                  <div className="flex items-center rounded-full bg-cream-100 ring-1 ring-cream-300">
                    <button aria-label={`One fewer case of ${i.name}`} disabled={!on || !p.cases} onClick={() => set(i.sku, { cases: Math.max(0, p.cases - 1) })}
                      className="press grid h-9 w-9 place-items-center rounded-full text-lg font-bold text-wine-800 disabled:opacity-30">−</button>
                    <span className="min-w-[4.2rem] text-center text-xs font-bold tabular-nums text-ink">{p.cases} cs <span className="font-medium text-muted">×{i.case_size}</span></span>
                    <button aria-label={`One more case of ${i.name}`} onClick={() => set(i.sku, { cases: (p.cases || 0) + 1, include: true })}
                      className="press grid h-9 w-9 place-items-center rounded-full text-lg font-bold text-wine-800">+</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- finalize ---- */}
      <div className="sticky bottom-0 z-10 mt-4 border-t border-cream-200 bg-white/95 px-4 py-3 backdrop-blur md:px-5">
        <button onClick={finalize} disabled={busy || !dirty}
          className={`press flex h-14 w-full items-center justify-between rounded-2xl px-5 shadow-lg transition-colors disabled:cursor-default ${dirty ? "bg-wine-800 text-cream-50" : "bg-cream-100 text-ink/60 shadow-none"}`}>
          <span className="text-sm font-semibold opacity-85">Order {usd(draftCost)}</span>
          <span className="text-lg font-bold">{busy ? "Analyzing your plan…" : dirty ? "Finalize plan" : "Plan finalized ✓"}</span>
        </button>
      </div>

      {/* ---- what the plan does ---- */}
      <section className={`relative px-5 pt-5 transition-opacity duration-300 ${busy ? "opacity-40" : ""}`} aria-live="polite">
        {busy && (
          <div className="absolute inset-x-0 top-10 z-10 flex justify-center">
            <span className="flex items-center gap-2 rounded-full bg-wine-900 px-4 py-2 text-sm font-semibold text-cream-50 shadow-xl">
              <span className="flex gap-1">{[0, 1, 2].map((d) => <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-cream-50" style={{ animationDelay: `${d * 120}ms` }} />)}</span>
              Analyzing your plan… forecast, cash, every invoice
            </span>
          </div>
        )}
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
          <WineGlass score={result.score} />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold leading-snug text-ink">{result.verdict}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {chips.map((c) => {
                const better = c.good === "up" ? c.d > 0 : c.d < 0;
                const tiny = Math.abs(c.d) < 50;
                return (
                  <div key={c.label} className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-cream-300">
                    <div className="text-[11px] font-semibold text-muted">{c.label}</div>
                    <div className="font-display text-lg tabular-nums text-ink">{usd(c.v)}</div>
                    <div className={`text-[11px] font-bold tabular-nums ${tiny ? "text-muted" : better ? "text-emerald-700" : "text-red-700"}`}>
                      {tiny ? "same as recommended" : `${c.d > 0 ? "+" : "−"}${usd(Math.abs(c.d)).replace("−", "")} vs recommended`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-lg text-ink">Can you afford it?</h3>
            <span className="text-xs font-semibold text-muted">next {result.weeks.length} weeks · invoices on their 30-day due dates</span>
          </div>
          <div className="mt-2 rounded-2xl bg-white p-3 ring-1 ring-cream-300"><PlanChart result={result} recommended={recScore} /></div>
          <p className="mt-2 text-xs text-muted">Forecast from your sales history, weather and trends. Week {result.weeks.findIndex((w) => w.plan_bills > 0) + 1 || "—"} is when this order's invoices come due. Sample data; payments are mocked.</p>
        </div>
      </section>
    </div>
  );
}
