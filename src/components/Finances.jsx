// Finances tab: one big picture of risk, then what to do about it.
//  1. Staircase: bills owed under NY's 30-day rule step up on their due dates; money in (cash set aside for
//     suppliers + forecast sales) climbs toward them, shaded from a slow week to a strong week (from the shop's
//     own history). Line above the stairs = every bill paid on time. Scrub it to read any day.
//  2. Actions: pay this week's bills, stock up (opens Buy), and free up cash when it's tight.
import { useEffect, useMemo, useRef, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { fmtDay, usd } from "../lib/format.js";
import { useCountUp } from "../lib/anim.js";
import { kk } from "./Today.jsx";

export default function Finances({ today, feed, bills, billsPaid, onPayBills, onAllBills, onOpenBuy }) {
  const [cash, setCash] = useState(null);
  useEffect(() => {
    let live = true;
    cellar.cash().then((d) => { if (live) setCash(d); });
    return () => { live = false; };
  }, []);
  const m = useMemo(() => (cash?.days?.length ? model(cash) : null), [cash]);
  const order = feed.cards.find((c) => c.type === "order");
  const due = bills?.payload?.invoices || [];
  const low = today?.afford?.low_with_order;

  return (
    <div>
      {m ? <Stairs m={m} sample={cash.sample} /> : <div className="h-96 animate-pulse bg-cream-100" />}

      <div className="border-t border-cream-200 bg-cream-50/60 px-5 pb-2 pt-5">
        <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-muted">What to do</h3>
        <ul className="mt-3 space-y-2.5">
          {bills && (
            <Action i={0} icon="bill" tone="sky" title="Pay this week's bills" sub={`${due.length} bills · ${usd(due.reduce((s, i) => s + i.amount, 0))} · keeps you off the late list`}>
              {billsPaid ? <Done>Paid</Done> : <Btn onClick={onPayBills} className="bg-sky-800 text-white">Pay</Btn>}
            </Action>
          )}
          {m && m.status !== "safe" && (
            <Action i={1} icon="alert" tone={m.status === "short" ? "red" : "amber"} title={m.status === "short" ? `Free up ${kk(m.shortBy)} before ${fmtDay(m.shortOn).split(",")[1]}` : `Keep a buffer for ${fmtDay(m.days[m.risk]).split(",")[1]}`}
              sub="Trim the order or hold part of it until after that day">
              <Btn onClick={onOpenBuy} className="bg-cream-200 text-ink">Trim order</Btn>
            </Action>
          )}
          {order && order.status !== "approved" && (
            <Action i={2} icon="cart" tone="wine" title="Stock up" sub={`${order.payload?.lines?.filter((l) => l.cases > 0).length || 0} items · ${usd(order.amount ?? order.payload?.total ?? 0)}${low ? ` · lowest after it ${kk(low.balance)} on ${fmtDay(low.date).split(",")[1]}` : ""}`}>
              <Btn onClick={onOpenBuy} className="bg-wine-800 text-cream-50">Open Buy →</Btn>
            </Action>
          )}
          {order?.status === "approved" && <Action i={2} icon="cart" tone="wine" title="Stock up" sub="Order approved"><Done>Ordered</Done></Action>}
        </ul>
      </div>
    </div>
  );
}

/* ---------------- the staircase ---------------- */

const W = 720, H = 330, PL = 12, PR = 92, PT = 24, PB = 30;

function Stairs({ m, sample }) {
  const tone = { safe: ["text-emerald-800", "bg-emerald-500", "Safe"], watch: ["text-amber-700", "bg-amber-400", "Tight"], short: ["text-red-700", "bg-red-500", "Short"] }[m.status];
  const need = useCountUp(m.needPerDay), expect = useCountUp(m.expectPerDay), room = useCountUp(m.minRoom);
  const [hover, setHover] = useState(null);
  const box = useRef(null);
  const x = (i) => PL + (i / Math.max(1, m.n - 1)) * (W - PL - PR);
  const y = (v) => PT + (1 - v / m.top) * (H - PT - PB);
  const stairs = [`M${x(0)},${y(0)}`, `V${y(m.owed[0])}`, ...m.owed.slice(1).flatMap((v, k) => [`H${x(k + 1)}`, `V${y(v)}`])].join(" ");
  const line = m.mid.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const band = [...m.hi.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`), ...m.lo.map((v, i) => [i, v]).reverse().map(([i, v]) => `L${x(i)},${y(v)}`), "Z"].join(" ");
  const ticks = m.days.map((d, i) => [d, i]).filter(([, i]) => i % 7 === 0 && i > 0);
  const endIn = y(m.mid[m.n - 1]), endOwed = y(m.owed[m.n - 1]);
  const [inY, owedY] = Math.abs(endIn - endOwed) < 18 ? (endIn < endOwed ? [endIn - 7, endOwed + 7] : [endIn + 7, endOwed - 7]) : [endIn, endOwed];
  const scrub = (e) => {
    const r = box.current.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(m.n - 1, Math.round(((sx - PL) / (W - PL - PR)) * (m.n - 1)))));
  };
  const h = hover;

  return (
    <div className="px-5 pt-5 md:px-6 md:pt-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className={`flex items-center gap-2 text-sm font-bold uppercase tracking-wide ${tone[0]}`}>
            <span className="relative flex h-2.5 w-2.5"><span className={`absolute inset-0 animate-ping rounded-full opacity-60 ${tone[1]}`} /><span className={`relative h-2.5 w-2.5 rounded-full ${tone[1]}`} /></span>{tone[2]}
          </p>
          <p className="mt-1 font-display text-3xl leading-tight text-wine-950 md:text-4xl">
            {m.status === "short" ? `Short ${kk(m.shortBy)}` : <>{kk(room)} <span className="text-lg font-semibold text-muted md:text-xl">to spare at the tightest day</span></>}
          </p>
          <p className="mt-1 text-sm text-muted">{m.status === "short" ? `on ${fmtDay(m.shortOn)}` : m.status === "watch" ? "Fine at forecast, tight in a slow week" : "Every bill paid on time, even in a slow week"}</p>
        </div>
        <div className="flex gap-6 text-right">
          <Stat label="Need" value={m.needPerDay > 0 ? kk(need) : "$0"} />
          <Stat label="Expect" value={kk(expect)} className="text-emerald-800" />
        </div>
      </div>
      <PaceBar need={m.needPerDay} expect={m.expectPerDay} />

      <div className="relative mt-4" ref={box} onPointerMove={scrub} onPointerDown={scrub} onPointerLeave={() => setHover(null)} style={{ touchAction: "pan-y" }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img"
          aria-label={`Bills owed rise to ${usd(m.owed[m.n - 1])} by ${fmtDay(m.days[m.n - 1])}; money in reaches ${usd(m.mid[m.n - 1])}.`}>
          <defs>
            <linearGradient id="fin-owed" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7a1530" stopOpacity="0.18" /><stop offset="1" stopColor="#7a1530" stopOpacity="0.03" /></linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={PL} x2={W - PR} y1={PT + f * (H - PT - PB)} y2={PT + f * (H - PT - PB)} className="stroke-cream-200" />)}
          <path d={`${stairs} V${y(0)} Z`} fill="url(#fin-owed)" className="fade-slow" />
          <path d={band} className="fade-slow fill-emerald-500/20" style={{ animationDelay: "0.9s" }} />
          <path d={stairs} pathLength="1" className="draw fill-none stroke-wine-800" strokeWidth="3" strokeLinejoin="round" />
          <path d={line} pathLength="1" className="draw fill-none stroke-emerald-700" strokeWidth="3" strokeLinecap="round" style={{ animationDelay: "0.5s" }} />
          {m.steps.map((s, k) => (
            <g key={s.i} className="pop" style={{ animationDelay: `${1.1 + k * 0.12}s`, transformOrigin: `${x(s.i)}px ${y(m.owed[s.i])}px` }}>
              <circle cx={x(s.i)} cy={y(m.owed[s.i])} r="5.5" className="fill-wine-800 stroke-white" strokeWidth="2" />
            </g>
          ))}
          {m.risk != null && (
            <g>
              <circle cx={x(m.risk)} cy={y(m.owed[m.risk])} r="10" className={`animate-ping ${m.status === "short" ? "fill-red-500/50" : "fill-amber-400/60"}`} style={{ transformOrigin: `${x(m.risk)}px ${y(m.owed[m.risk])}px` }} />
              <circle cx={x(m.risk)} cy={y(m.owed[m.risk])} r="6" className={m.status === "short" ? "fill-red-600" : "fill-amber-500"} />
            </g>
          )}
          <line x1={x(0)} x2={x(0)} y1={PT - 10} y2={H - PB} className="stroke-ink/30" strokeDasharray="3 4" />
          <text x={x(0) + 5} y={PT - 10} className="fill-muted text-[12px] font-semibold">Today</text>
          {ticks.map(([d, i]) => <text key={d} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted text-[12px]">{fmtDay(d).split(", ")[1]}</text>)}
          <text x={W - PR + 10} y={inY + 5} className="fade-slow fill-emerald-800 text-[15px] font-bold" style={{ animationDelay: "1.4s" }}>{kk(m.mid[m.n - 1])} in</text>
          <text x={W - PR + 10} y={owedY + 5} className="fade-slow fill-wine-800 text-[15px] font-bold" style={{ animationDelay: "1.4s" }}>{kk(m.owed[m.n - 1])} owed</text>
          {h != null && (
            <g pointerEvents="none">
              <line x1={x(h)} x2={x(h)} y1={PT} y2={H - PB} className="stroke-ink/40" />
              <circle cx={x(h)} cy={y(m.mid[h])} r="5" className="fill-emerald-700 stroke-white" strokeWidth="2" />
              <circle cx={x(h)} cy={y(m.owed[h])} r="5" className="fill-wine-800 stroke-white" strokeWidth="2" />
            </g>
          )}
        </svg>
        {h != null && (
          <div className="pointer-events-none absolute top-2 z-10 w-44 rounded-xl bg-wine-950 px-3 py-2.5 text-xs text-cream-50 shadow-lg"
            style={{ left: `clamp(0px, calc(${(x(h) / W) * 100}% - 88px), calc(100% - 176px))` }}>
            <p className="font-bold">{fmtDay(m.days[h])}</p>
            <p className="mt-1 flex justify-between"><span className="text-cream-200">Money in</span><span className="font-semibold tabular-nums">{kk(m.mid[h])}</span></p>
            <p className="flex justify-between"><span className="text-cream-200">Owed</span><span className="font-semibold tabular-nums">{kk(m.owed[h])}</span></p>
            <p className="mt-1 flex justify-between border-t border-white/15 pt-1"><span className="text-cream-200">Room</span><span className={`font-bold tabular-nums ${m.mid[h] - m.owed[h] < m.cushion ? "text-red-300" : "text-emerald-300"}`}>{kk(m.mid[h] - m.owed[h])}</span></p>
            {m.due[h] && <p className="mt-1 text-[11px] leading-snug text-cream-200">Due: {m.due[h]}</p>}
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 pb-5 text-[11px] font-medium text-muted">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-wine-800" />Bills due (30-day rule)</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-emerald-700" />Cash set aside + sales</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-emerald-500/25" />Slow ↔ strong week, from your sales</span>
        {sample && <span className="rounded-full bg-cream-200 px-2 font-semibold">Sample data</span>}
      </div>
    </div>
  );
}

const Stat = ({ label, value, className = "text-ink" }) => (
  <div><p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p><p className={`text-2xl font-bold tabular-nums ${className}`}>{value}<span className="text-sm font-semibold text-muted">/day</span></p></div>
);

/** Need vs expect as one bar: the bar is what we expect to sell a day, the notch is what the bills need. */
function PaceBar({ need, expect }) {
  const max = Math.max(need, expect) * 1.1 || 1;
  return (
    <div className="relative mt-4 h-3 rounded-full bg-cream-200" aria-hidden="true">
      <span className={`grow-x absolute inset-y-0 left-0 rounded-full ${need > expect ? "bg-red-400" : "bg-gradient-to-r from-emerald-400 to-emerald-600"}`} style={{ width: `${(expect / max) * 100}%` }} />
      {need > 0 && <span className="pop absolute -top-1.5 h-6 w-1.5 rounded-full bg-ink ring-2 ring-white" style={{ left: `calc(${(need / max) * 100}% - 3px)`, animationDelay: "0.8s" }} />}
    </div>
  );
}

/** Everything the chart and headline need, from /cash. */
export function model(cash) {
  const days = cash.days.map((d) => d.date), n = days.length;
  const start = cash.starting_balance || 0, cushion = cash.cushion || 0;
  const band = cash.band || { low: 0.85, high: 1.15 };
  const net = cash.net_share || 1;
  const owed = [], mid = [], lo = [], hi = [];
  let o = 0, inc = 0;
  for (const d of cash.days) {
    o += d.outflow; inc += d.inflow;
    owed.push(o); mid.push(start + inc); lo.push(start + inc * band.low); hi.push(start + inc * band.high);
  }
  const top = Math.max(hi[n - 1], owed[n - 1] + cushion, 1) * 1.08;
  const midGap = mid.map((v, i) => v - owed[i]), loGap = lo.map((v, i) => v - owed[i]);
  const shortI = midGap.findIndex((g) => g < cushion);
  const watchI = loGap.findIndex((g) => g < cushion);
  const status = shortI >= 0 ? "short" : watchI >= 0 ? "watch" : "safe";
  // sales needed a day so money in stays above every step plus the cushion (sales land the next day)
  let needPerDay = 0;
  for (let i = 1; i < n; i++) needPerDay = Math.max(needPerDay, (owed[i] + cushion - start) / net / i);
  const expectPerDay = n > 1 ? (mid[n - 1] - start) / net / (n - 1) : 0;
  const who = Object.fromEntries((cash.invoices || []).map((i) => [i.id, i.supplier]));
  const due = cash.days.map((d) => d.invoices_due.map((id) => who[id] || id).join(", "));
  const steps = cash.days.map((d, i) => ({ i, amount: d.outflow })).filter((s) => s.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3);
  return {
    days, n, owed, mid, lo, hi, top, status, steps, due, cushion,
    risk: status === "short" ? shortI : status === "watch" ? watchI : null,
    shortOn: shortI >= 0 ? days[shortI] : null, shortBy: shortI >= 0 ? Math.round(cushion - midGap[shortI]) : 0,
    minRoom: Math.round(Math.min(...midGap)),
    needPerDay: Math.max(0, Math.round(needPerDay)), expectPerDay: Math.round(expectPerDay),
  };
}

/* ---------------- actions ---------------- */

const ICON = {
  bill: "M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21zM10 8h4M10 12h4",
  cart: "M3 4h2l2.4 11h10.2L20 7H6.2M9 20a1 1 0 1 0 0-.01M17 20a1 1 0 1 0 0-.01",
  tag: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  alert: "M12 4l9 16H3zM12 10v4M12 17h.01",
};
const TONE = { sky: "bg-sky-100 text-sky-800", wine: "bg-wine-50 text-wine-800", amber: "bg-amber-100 text-amber-800", red: "bg-red-100 text-red-700" };

function Action({ icon, tone, title, sub, children, i }) {
  return (
    <li className="rise flex items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-cream-200" style={{ animationDelay: `${0.2 + i * 0.08}s` }}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${TONE[tone]}`}>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[icon]} /></svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-sm leading-snug text-muted">{sub}</p>
      </div>
      {children}
    </li>
  );
}
const Btn = ({ className, ...p }) => <button {...p} className={`press h-10 shrink-0 rounded-xl px-4 text-sm font-bold ${className}`} />;
const Done = ({ children }) => <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800">✓ {children}</span>;
