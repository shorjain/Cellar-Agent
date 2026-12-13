// The home screen's left side: the agent's three jobs as tabs (Sell / Buy / Afford). Each tab fills in as
// the agent works; the open tab's panel sits right under it and holds what the agent found for that job,
// one picture, and the one button that matters. Few numbers: the words carry it.
import { useEffect, useState } from "react";
import { usd, fmtDay } from "../lib/format.js";
import { stagger } from "../lib/anim.js";

export const GOALS = {
  trends: { label: "Trends", verb: "Reading the market", bg: "bg-emerald-700", border: "border-emerald-700", text: "text-emerald-800", soft: "bg-emerald-50", icon: "M3 17l5-5 4 4 8-8M15 8h5v5" },
  buy: { label: "Buy", verb: "Picking bottles", bg: "bg-wine-800", border: "border-wine-800", text: "text-wine-800", soft: "bg-wine-50", icon: "M9 3h6M10 3v4l-2 3v10a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V10l-2-3V3" },
  afford: { label: "Afford", verb: "Checking bills", bg: "bg-sky-800", border: "border-sky-800", text: "text-sky-800", soft: "bg-sky-50", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5" },
};
export const kk = (n) => (Math.abs(n) >= 1000 ? `$${(n / 1000).toFixed(Math.abs(n) >= 100000 ? 0 : 1).replace(/\.0$/, "")}k` : usd(n));
const ACT = ["Stock up", "Win it back", "Try it", "Lean in", "Heads up"];
const RANK = [...ACT, "Keep it stocked", "Listen in", "Watch"];
/** Trends the agent would act on, most urgent first. */
export const moves = (trends = []) => trends.filter((t) => ACT.includes(t.advice?.verb));
const ranked = (trends = []) => [...trends].filter((t) => t.advice).sort((a, b) => RANK.indexOf(a.advice.verb) - RANK.indexOf(b.advice.verb));
const weekday = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

export function GoalIcon({ goal, className = "h-4 w-4" }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={GOALS[goal].icon} /></svg>;
}

/** Three tabs. They fill in one after another on open, so the first thing you see is the agent doing its jobs. */
export function GoalTabs({ data, sel, onSel, badges = {} }) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (!data) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setStage(3);
    const t = [400, 900, 1400].map((ms, i) => setTimeout(() => setStage(i + 1), ms));
    return () => t.forEach(clearTimeout);
  }, [data]);
  const v = data && {
    trends: { big: String(moves(data.trends).length), sub: "moves to make" },
    buy: { big: String(data.buy.items), sub: "items to restock" },
    afford: { big: data.afford.ok ? "Covered" : "Short", sub: data.afford.ok ? "every bill on time" : "trim the order" },
  };
  return (
    <div role="tablist" className="grid grid-cols-3 gap-2.5 md:gap-4">
      {["trends", "buy", "afford"].map((goal, i) => {
        const g = GOALS[goal], done = data && stage > i, on = sel === goal;
        return (
          <button key={goal} role="tab" aria-selected={on} onClick={() => done && onSel(goal)}
            className={`rise press relative flex h-32 flex-col rounded-3xl p-3.5 text-left transition-colors md:h-40 md:p-5 ${on && done ? `${g.bg} text-white shadow-lg` : "bg-white text-ink shadow-sm ring-1 ring-cream-300"}`}
            style={stagger(i, 90)}>
            <span className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] ${on && done ? "text-white/90" : g.text}`}>
              <GoalIcon goal={goal} className="h-4 w-4" />{g.label}
            </span>
            {done ? (
              <span className="mt-auto">
                <span className={`pop block font-extrabold leading-none tracking-tight tabular-nums md:text-4xl ${goal === "afford" ? "text-[21px]" : "text-[26px]"}`}>{v[goal].big}</span>
                <span className={`mt-1.5 block text-xs font-medium leading-tight md:text-sm ${on ? "text-white/85" : "text-muted"}`}>{v[goal].sub}</span>
              </span>
            ) : (
              <span className="mt-auto">
                <span className="block text-xs font-medium text-muted">{g.verb}…</span>
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-cream-200"><span className={`block h-full w-1/2 animate-pulse rounded-full ${g.bg}`} /></span>
              </span>
            )}
            {done && badges[goal] > 0 && (
              <span className="pop absolute -right-1.5 -top-1.5 grid h-6 min-w-6 ring-2 ring-cream-100 place-items-center rounded-full bg-amber-400 px-1.5 text-xs font-bold text-ink">{badges[goal]}</span>
            )}
            {on && done && <span className={`absolute -bottom-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 ${g.bg}`} />}
          </button>
        );
      })}
    </div>
  );
}

/** The open tab's panel: a coloured top edge matching the tab, the agent's findings, then the picture/action. */
export function GoalPanel({ goal, children }) {
  const g = GOALS[goal];
  return <section key={goal} role="tabpanel" className={`fade mt-4 overflow-hidden rounded-3xl border-t-4 bg-white shadow-sm ring-1 ring-cream-300 ${g.border}`}>{children}</section>;
}

/** One thing the agent found: a sentence and, at most, one small action. */
export function Finding({ goal, i = 0, children, action }) {
  return (
    <li className="rise flex items-center gap-3 px-5 py-4" style={stagger(i, 70)}>
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${GOALS[goal].soft} ${GOALS[goal].text}`}><GoalIcon goal={goal} className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1 text-[15px] font-medium leading-snug text-ink md:text-base">{children}</span>
      {action}
    </li>
  );
}
export const smallBtn = "press shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold";

/** Sell: two weeks as bars. One number shows at a time: the day you tap. */
export function SellChart({ sell }) {
  const days = sell.days;
  const [sel, setSel] = useState(days.find((d) => d.date === sell.peak?.date) || days[0]);
  const max = Math.max(...days.map((d) => d.revenue), 1);
  const tags = (d) => [
    d.holiday,
    d.rain >= 60 && "Rain: fewer walk-ins",
    d.last_year != null && (d.revenue >= d.last_year ? "Up on last year" : "Down on last year"),
  ].filter(Boolean);
  return (
    <div className="px-5 pb-5 pt-2">
      <div className="flex h-36 items-end gap-1.5 md:h-44">
        {days.map((d, i) => (
          <button key={d.date} onClick={() => setSel(d)} className="flex h-full flex-1 flex-col items-center justify-end gap-1" aria-label={fmtDay(d.date)}>
            {d.rain >= 60 && <svg viewBox="0 0 10 14" className="h-3 w-2.5 text-sky-500"><path d="M5 0C5 0 0 6 0 9a5 5 0 0 0 10 0C10 6 5 0 5 0z" fill="currentColor" /></svg>}
            <span className={`grow-bar w-full rounded-lg ${sel?.date === d.date ? "bg-emerald-700" : i < 7 ? "bg-emerald-400" : "bg-emerald-200"}`}
              style={{ height: `${Math.max(6, (d.revenue / max) * 100)}%`, animationDelay: `${i * 30}ms` }} />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {days.map((d) => <span key={d.date} className={`flex-1 text-center text-[10px] font-semibold ${sel?.date === d.date ? "text-emerald-800" : "text-muted"}`}>{weekday(d.date)[0]}</span>)}
      </div>
      {sel && (
        <div key={sel.date} className="fade mt-4 flex flex-wrap items-center gap-2">
          <span className="text-lg font-bold text-ink">{fmtDay(sel.date)}</span>
          <span className="text-lg font-bold text-emerald-800">~{kk(sel.revenue)}</span>
          {tags(sel).map((t) => <span key={t} className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">{t}</span>)}
        </div>
      )}
    </div>
  );
}

/** Buy: the bottles, by when they run out. Prices live behind Edit. */
export function BuyList({ order, onApprove, onEdit, done, note, listOnly = false }) {
  const [all, setAll] = useState(false);
  const lines = [...(order.payload?.lines || [])].filter((l) => l.cases > 0).sort((a, b) => ((a.runs_out || "9") < (b.runs_out || "9") ? -1 : 1));
  const shown = all ? lines : lines.slice(0, 5);
  return (
    <div className="px-5 pb-5">
      <ul className="divide-y divide-cream-200 rounded-2xl bg-cream-100 px-4">
        {shown.map((l) => (
          <li key={l.sku} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 truncate text-sm font-medium text-ink">{l.name}</span>
            {l.runs_out && <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-wine-800">out {weekday(l.runs_out)}</span>}
          </li>
        ))}
      </ul>
      {lines.length > 5 && <button onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-wine-800">{all ? "Show less" : `+ ${lines.length - 5} more`}</button>}
      {listOnly ? null : done ? (
        <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900">✓ {note || "Order approved"}</p>
      ) : (
        <div className="mt-4 flex gap-2">
          <button onClick={onApprove} className="press h-12 flex-1 rounded-2xl bg-wine-800 font-bold text-cream-50">Approve order · {kk(order.amount ?? order.payload?.total ?? 0)}</button>
          <button onClick={onEdit} className="press h-12 rounded-2xl px-5 font-semibold text-wine-800 ring-1 ring-cream-300">Edit</button>
        </div>
      )}
    </div>
  );
}

/** Afford: this week's bills against NY's 30-day rule. Each bar is one bill: days since delivery, out of 30. */
export function BillsList({ invoices = [], today, isPaid, onPayAll, onTrack }) {
  const [all, setAll] = useState(false);
  const days = (from, to) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 864e5);
  const open = invoices.filter((i) => !isPaid(i));
  const total = open.reduce((s, i) => s + i.amount, 0);
  const shown = all ? invoices : invoices.slice(0, 5);
  return (
    <div className="px-5 pb-5">
      <ul className="space-y-2">
        {shown.map((i) => {
          const paid = isPaid(i);
          const day = Math.min(30, Math.max(0, days(i.delivered_on, today)));
          const left = days(today, i.due_on);
          const tone = paid ? "bg-emerald-500" : left <= 1 ? "bg-red-500" : left <= 3 ? "bg-amber-400" : "bg-sky-600";
          return (
            <li key={i.id} className="rounded-2xl bg-cream-100 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-semibold text-ink">{i.supplier}</span>
                <span className="shrink-0 font-bold tabular-nums text-ink">{usd(i.amount)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream-200">
                <span className={`grow-x block h-full rounded-full ${tone}`} style={{ width: `${paid ? 100 : (day / 30) * 100}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-xs font-medium text-muted">
                <span>Day {day} of 30</span>
                <span className={paid ? "font-semibold text-emerald-800" : left <= 1 ? "font-semibold text-red-700" : ""}>
                  {paid ? "✓ Paid" : left <= 0 ? "Due today" : left === 1 ? "Due tomorrow" : `Due ${fmtDay(i.due_on).split(",")[0]}`}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      {invoices.length > 5 && <button onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-sky-800">{all ? "Show less" : `+ ${invoices.length - 5} more`}</button>}
      <div className="mt-4 flex gap-2">
        {open.length
          ? <button onClick={onPayAll} className="press h-12 flex-1 rounded-2xl bg-sky-800 font-bold text-white">Pay all {open.length} · {usd(total)}</button>
          : <p className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-emerald-50 font-semibold text-emerald-900">✓ Every bill paid on time</p>}
        <button onClick={onTrack} className="press h-12 rounded-2xl px-5 font-semibold text-sky-900 ring-1 ring-cream-300">Track</button>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted">NY 30-day rule · payments are simulated</p>
    </div>
  );
}

const VERB_TONE = { "Stock up": "bg-emerald-700 text-white", "Win it back": "bg-amber-400 text-ink", "Try it": "bg-sky-700 text-white", "Lean in": "bg-sky-700 text-white", "Heads up": "bg-wine-800 text-cream-50" };
const KIND_LABEL = { region: "Nearby shops", press: "Trade press", social: "Reddit" };

/** Trends, as the agent talks: what it read, then one suggestion per trend, each with its citations inline. */
export function TrendSuggestions({ trends, onSources, onAsk, onAll, busy, Avatar }) {
  const list = ranked(trends);
  const sources = new Set(trends.flatMap((t) => t.sources.filter((x) => x.url).map((x) => x.url)));
  const outlets = new Set(trends.flatMap((t) => t.sources.filter((x) => x.publisher !== "You").map((x) => x.publisher)));
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 5);
  return (
    <div>
      <div className="flex items-center gap-3 border-b border-cream-200 bg-emerald-50/60 px-5 py-3.5">
        <Avatar />
        <p className="text-sm font-semibold text-emerald-950">
          Read {sources.size} pages from {outlets.size} sources this week
          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-800"><span className="live-dot h-1.5 w-1.5 rounded-full bg-emerald-500" />live</span>
        </p>
      </div>
      <ol className="divide-y divide-cream-200">
        {shown.map((t, i) => {
          const pubs = [];
          for (const x of t.sources) if (x.publisher !== "You" && x.url && !pubs.some((p) => p.publisher === x.publisher)) pubs.push(x);
          return (
            <li key={t.id} className="rise px-5 py-5" style={stagger(i, 80)}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${VERB_TONE[t.advice.verb] || "bg-cream-200 text-ink"}`}>{t.advice.verb}</span>
                <span className="text-lg font-bold leading-tight text-wine-950">{t.name}</span>
                <span className="text-xs font-medium text-muted">{KIND_LABEL[t.kind]}</span>
              </div>
              <p className="mt-2 text-[15px] leading-relaxed text-ink md:text-base">{t.advice.text}</p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {pubs.slice(0, 3).map((x, j) => (
                  <a key={x.publisher} href={x.url} target="_blank" rel="noreferrer" title={x.title}
                    className="press inline-flex max-w-[12rem] items-center gap-1.5 rounded-full bg-cream-100 py-1 pl-1 pr-2.5 text-xs font-semibold text-ink ring-1 ring-cream-300 hover:bg-cream-200">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[10px] font-bold text-wine-800">{j + 1}</span>
                    <span className="truncate">{x.publisher}</span>
                  </a>
                ))}
                <button onClick={() => onSources(t)} className="press rounded-full px-2.5 py-1 text-xs font-semibold text-wine-800 hover:bg-wine-50">
                  {pubs.length > 3 ? `+${pubs.length - 3} more · ` : ""}See quotes
                </button>
                <button onClick={() => onAsk(`Tell me more about ${t.name}. What should I do?`)} disabled={busy}
                  className="press ml-auto rounded-full bg-wine-900 px-3 py-1.5 text-xs font-semibold text-cream-50 disabled:opacity-40">Ask agent →</button>
              </div>
            </li>
          );
        })}
      </ol>
      {list.length > 5 && (
        <div className="flex justify-between border-t border-cream-200 px-5 py-3">
          <button onClick={() => setAll(!all)} className="text-sm font-semibold text-emerald-800">{all ? "Show fewer" : `Show all ${list.length}`}</button>
          <button onClick={onAll} className="text-sm font-semibold text-muted">Browse by source →</button>
        </div>
      )}
    </div>
  );
}
