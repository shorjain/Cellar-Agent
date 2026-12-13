// The home screen's building blocks: the agent's three jobs as tiles (Sell / Buy / Afford), their detail
// cards, and agent messages tagged with the job they belong to. Numbers do the explaining, not help text.
import { useEffect, useState } from "react";
import { usd, fmtDay } from "../lib/format.js";
import { useCountUp, stagger } from "../lib/anim.js";

export const GOALS = {
  sell: { label: "Sell", verb: "Predicting", tone: "emerald", bg: "bg-emerald-600", soft: "bg-emerald-50 text-emerald-900", ring: "ring-emerald-600", text: "text-emerald-700", icon: "M3 17l5-5 4 4 8-8M15 8h5v5" },
  buy: { label: "Buy", verb: "Picking bottles", tone: "wine", bg: "bg-wine-800", soft: "bg-wine-50 text-wine-900", ring: "ring-wine-800", text: "text-wine-800", icon: "M9 3h6M10 3v4l-2 3v10a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V10l-2-3V3" },
  afford: { label: "Afford", verb: "Checking bills", tone: "sky", bg: "bg-sky-700", soft: "bg-sky-50 text-sky-900", ring: "ring-sky-700", text: "text-sky-800", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5" },
};
const kk = (n) => (Math.abs(n) >= 1000 ? `$${(n / 1000).toFixed(Math.abs(n) >= 100000 ? 0 : 1).replace(/\.0$/, "")}k` : usd(n));

export function GoalIcon({ goal, className = "h-4 w-4" }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={GOALS[goal].icon} /></svg>;
}

/** Three tiles that fill in one after another, so opening the app shows the agent doing its three jobs. */
export function GoalTiles({ data, open, onOpen }) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (!data) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setStage(3);
    const t = [setTimeout(() => setStage(1), 500), setTimeout(() => setStage(2), 1100), setTimeout(() => setStage(3), 1700)];
    return () => t.forEach(clearTimeout);
  }, [data]);
  const tiles = data && [
    { goal: "sell", big: kk(data.sell.next7), sub: "next 7 days", extra: <Spark days={data.sell.days.slice(0, 7)} /> },
    { goal: "buy", big: `${data.buy.items}`, sub: `items · ${kk(data.buy.total)}`, extra: <Bottles n={Math.min(8, data.buy.items)} /> },
    { goal: "afford", big: data.afford.ok ? "✓" : "!", sub: data.afford.ok ? "bills covered" : "short", extra: <Ring ok={data.afford.ok} value={data.afford.ok ? 1 : 0.35} /> },
  ];
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {(tiles || ["sell", "buy", "afford"].map((goal) => ({ goal }))).map((t, i) => {
        const g = GOALS[t.goal], done = data && stage > i, active = open === t.goal;
        return (
          <button key={t.goal} onClick={() => done && onOpen(active ? null : t.goal)} aria-expanded={active}
            className={`rise press relative flex h-36 flex-col overflow-hidden rounded-3xl p-3 text-left shadow-sm transition-all ${done ? `${g.bg} text-white` : "bg-cream-50 text-ink ring-1 ring-cream-300"} ${active ? "ring-4 ring-offset-2 ring-offset-cream-100 " + g.ring : ""}`}
            style={stagger(i, 100)}>
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider opacity-90"><GoalIcon goal={t.goal} className="h-3.5 w-3.5" />{g.label}</span>
            {done ? (
              <>
                <span className="pop mt-2 text-[28px] font-bold leading-none tabular-nums">{t.big}</span>
                <span className="mt-1 text-[11px] font-medium leading-tight opacity-90">{t.sub}</span>
                <span className="mt-auto">{t.extra}</span>
              </>
            ) : (
              <span className="mt-auto">
                <span className="block text-[11px] font-medium text-muted">{g.verb}…</span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-cream-200"><span className={`block h-full w-1/2 animate-pulse rounded-full ${g.bg}`} /></span>
              </span>
            )}
            {done && <span className={`absolute right-2 top-2 text-xs transition-transform ${active ? "rotate-180" : ""}`}>▾</span>}
          </button>
        );
      })}
    </div>
  );
}

function Spark({ days }) {
  const max = Math.max(...days.map((d) => d.revenue), 1);
  return (
    <span className="flex h-7 items-end gap-0.5">
      {days.map((d, i) => <span key={d.date} className="grow-bar w-full rounded-sm bg-white/80" style={{ height: `${Math.max(8, (d.revenue / max) * 100)}%`, animationDelay: `${i * 40}ms` }} />)}
    </span>
  );
}
function Bottles({ n }) {
  return <span className="flex gap-0.5">{Array.from({ length: n }, (_, i) => <svg key={i} viewBox="0 0 8 20" className="pop h-6 w-2.5" style={{ animationDelay: `${i * 50}ms` }}><path d="M3 0h2v5l2 3v11H1V8l2-3z" fill="currentColor" opacity=".85" /></svg>)}</span>;
}
function Ring({ value, ok }) {
  const c = 2 * Math.PI * 11;
  return (
    <svg viewBox="0 0 28 28" className="h-8 w-8 -rotate-90">
      <circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="4" />
      <circle cx="14" cy="14" r="11" fill="none" stroke={ok ? "white" : "#fecaca"} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className="ring-fill" />
    </svg>
  );
}

/** Sell: the next 14 days as bars (last year as ticks); tap a day for the reason. */
export function ForecastCard({ sell }) {
  const days = sell.days;
  const [sel, setSel] = useState(days.find((d) => d.rain >= 60) || days[0]);
  const max = Math.max(...days.map((d) => Math.max(d.revenue, d.last_year || 0)), 1);
  const total = useCountUp(sell.next7);
  return (
    <div className="rise rounded-3xl border border-emerald-200 bg-white p-4 shadow-sm">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-3xl font-bold tabular-nums text-ink">{usd(total)}</div>
          <div className="text-xs font-medium text-muted">next 7 days{sell.vs_last_year != null && <> · <span className={sell.vs_last_year >= 0 ? "text-emerald-700" : "text-red-700"}>{sell.vs_last_year >= 0 ? "+" : "−"}{Math.abs(sell.vs_last_year)}% vs last year</span></>}</div>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-muted"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-600" />forecast</span><span className="flex items-center gap-1"><span className="h-0.5 w-3 bg-ink" />last year</span></div>
      </div>
      <div className="mt-4 flex h-32 items-end gap-1">
        {days.map((d, i) => (
          <button key={d.date} onClick={() => setSel(d)} className="relative flex h-full flex-1 flex-col justify-end" aria-label={`${fmtDay(d.date)} ${usd(d.revenue)}`}>
            {d.last_year != null && <span className="absolute inset-x-0 z-10 h-0.5 bg-ink/70" style={{ bottom: `${(d.last_year / max) * 100}%` }} />}
            <span className={`grow-bar w-full rounded-t-md ${sel?.date === d.date ? "bg-emerald-700" : i < 7 ? "bg-emerald-500" : "bg-emerald-200"}`} style={{ height: `${(d.revenue / max) * 100}%`, animationDelay: `${i * 35}ms` }} />
            {d.rain >= 60 && <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 text-[10px]">💧</span>}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted"><span>{fmtDay(days[0].date).slice(0, 3)}</span><span>{fmtDay(days.at(-1).date)}</span></div>
      {sel && (
        <div key={sel.date} className="fade mt-3 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-950">
          <span className="font-bold">{fmtDay(sel.date)} · {usd(sel.revenue)}</span>
          {sel.holiday && <span className="ml-1 rounded-full bg-emerald-200 px-2 py-0.5 text-[11px] font-semibold">{sel.holiday}</span>}
          <div className="mt-0.5 text-emerald-900/80">{sel.why}</div>
        </div>
      )}
    </div>
  );
}

/** Afford: balance, this week's bills, the lowest point with every bill and the order paid. */
export function AffordCard({ afford, spent = 0, onPayAll, billsPaid, onActivity }) {
  const bal = useCountUp(afford.balance - spent);
  const lw = afford.low_with_order;
  return (
    <div className="rise rounded-3xl border border-sky-200 bg-white p-4 shadow-sm">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Balance" value={usd(bal)} />
        <Stat label="Bills this week" value={billsPaid ? "Paid ✓" : usd(afford.due7)} tone={billsPaid ? "text-emerald-700" : ""} />
        <Stat label="Lowest ahead" value={lw ? kk(lw.balance) : "–"} sub={lw ? fmtDay(lw.date) : ""} tone={lw && lw.balance < 0 ? "text-red-700" : "text-sky-800"} />
      </div>
      <div className="mt-3 flex gap-2">
        {!billsPaid && afford.bills_this_week > 0 && <button onClick={onPayAll} className="press h-12 flex-1 rounded-2xl bg-sky-700 font-bold text-white">Pay all {afford.bills_this_week}</button>}
        <button onClick={onActivity} className="press h-12 flex-1 rounded-2xl border border-cream-300 font-semibold text-ink">Activity</button>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted">NY 30-day rule · payments mocked</p>
    </div>
  );
}
function Stat({ label, value, sub, tone = "" }) {
  return (
    <div className="rounded-2xl bg-cream-100 px-2 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-0.5 text-lg font-bold tabular-nums leading-tight ${tone}`}>{value}</div>
      {sub && <div className="text-[10px] text-muted">{sub}</div>}
    </div>
  );
}

/** One thing the agent says, tagged with the job it belongs to. */
export function AgentSays({ goal, i = 0, children, action }) {
  const g = goal ? GOALS[goal] : null;
  return (
    <div className="rise flex items-start gap-2.5" style={stagger(i, 60)}>
      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${g ? g.bg : "bg-wine-800"}`}>
        {g ? <GoalIcon goal={goal} /> : <span className="font-display text-sm">C</span>}
      </span>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-tl-md border border-cream-300 bg-cream-50 px-4 py-3 text-[15px] leading-snug text-ink shadow-sm">{children}</div>
        {action}
      </div>
    </div>
  );
}
