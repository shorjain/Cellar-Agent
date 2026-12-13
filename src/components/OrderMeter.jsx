// The order shop's sticky meter: one sentence, one payback bar, one cash runway. Everything moves as the cart changes;
// hovering a "+" shows a ghost of where it would go. Numbers come from shared/brain/shop.js meter().
//   bar    : the order's bills (the line) vs what its bottles sell back before each bill is due (green fill).
//            Short of the line = amber "from savings"; past it = darker green "profit".
//   missed : sales you'd miss to empty shelves, shrinking as you restock (hatched, its own scale)
//   runway : balance day by day with every bill on its due date, dashed cushion, red under it
import { useEffect, useRef, useState } from "react";

export const money = (n) => {
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  return a >= 10000 ? `${s}$${(a / 1000).toFixed(a >= 100000 ? 0 : 1).replace(/\.0$/, "")}k` : `${s}$${Math.round(a).toLocaleString("en-US")}`;
};
export const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const short = (s = "") => s.replace(/ \(NY\)$/, "").replace(/ Wines?.*$/, "").replace(/'s$/, "'s");

/** Count toward a number instead of jumping to it. */
export function useTween(value, ms = 380) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { from.current = value; return setV(value); }
    const start = performance.now(), a = from.current;
    let raf;
    const step = (t) => {
      const p = Math.min(1, (t - start) / ms), e = 1 - (1 - p) ** 3;
      const x = a + (value - a) * e;
      from.current = x; setV(x);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return v;
}

const TONE = {
  empty: { text: "text-ink", dot: "bg-cream-300", label: "No order yet" },
  pays: { text: "text-emerald-800", dot: "bg-emerald-600", label: "Pays for itself" },
  fronts: { text: "text-amber-800", dot: "bg-amber-500", label: "Partly from savings" },
  short: { text: "text-red-700", dot: "bg-red-600", label: "Can't cover a bill" },
};

function Sentence({ m }) {
  const profit = useTween(m.profit), back = useTween(m.back), savings = useTween(m.savings), missed = useTween(m.missed);
  if (m.state === "empty") return <>Start an order. Without one you'd miss about <b>{money(missed)}</b> of sales this month.</>;
  if (m.state === "short") {
    const who = m.short.bill ? (/^your /i.test(m.short.bill.supplier) ? "your distributor's" : `the ${short(m.short.bill.supplier)}`) : null;
    const when = who ? <> when {who} bill is due</> : null;
    return m.low.balance < 0
      ? <>You'd be <b>{money(-m.low.balance)}</b> short on {day(m.low.date)}{when}.</>
      : <>You'd dip to <b>{money(m.low.balance)}</b> on {day(m.low.date)}, under your {money(m.cushion)} cushion{when ? <>,{when}</> : null}.</>;
  }
  if (m.state === "pays") return <>Pays for itself by <b>{day(m.paysOffBy)}</b> and adds <b>{money(profit)}</b> profit.</>;
  return <><b>{money(back)}</b> comes back before the bills. <b>{money(savings)}</b> comes from your savings.</>;
}

/** Floating "+$96" / "−$144" each time the cart changes. */
function Flashes({ net }) {
  const [list, setList] = useState([]);
  const prev = useRef(net);
  useEffect(() => {
    const d = net - prev.current;
    prev.current = net;
    if (!d) return;
    const id = Math.random();
    setList((l) => [...l.slice(-3), { id, d }]);
    const t = setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 1300);
    return () => clearTimeout(t);
  }, [net]);
  return (
    <span className="pointer-events-none absolute right-0 top-9 h-0">
      {list.map((f) => (
        <span key={f.id} className={`float-up absolute right-0 whitespace-nowrap rounded-full px-2 py-0.5 text-sm font-bold tabular-nums shadow-sm ${f.d > 0 ? "bg-emerald-600 text-white" : "bg-amber-400 text-ink"}`}>
          {f.d > 0 ? "+" : "−"}{money(Math.abs(f.d))}
        </span>
      ))}
    </span>
  );
}

function PaybackBar({ m, preview, scale }) {
  const pct = (x) => `${Math.max(0, Math.min(100, (100 * x) / scale))}%`;
  const back = useTween(m.back), bill = useTween(m.bill);
  const green = Math.min(back, bill), over = Math.max(0, back - bill), gap = Math.max(0, bill - back);
  return (
    <div className="relative">
      <div className="relative h-7 overflow-hidden rounded-lg bg-cream-200" role="img"
        aria-label={`Bills ${money(m.bill)}. Sold back before they're due: ${money(m.back)}.`}>
        {/* sold back before the bill, up to the bill */}
        <div className="absolute inset-y-0 left-0 rounded-l-lg bg-emerald-500" style={{ width: pct(green) }} />
        {/* beyond the bill: profit */}
        <div className="absolute inset-y-0 border-l-2 border-cream-100 bg-emerald-700" style={{ left: pct(bill), width: pct(over) }} />
        {/* short of the bill: from savings */}
        <div className="absolute inset-y-0 border-l-2 border-cream-100 bg-amber-400" style={{ left: pct(back), width: pct(gap) }} />
        {/* the ghost of the next case */}
        {preview && (
          <div className="absolute inset-y-0 left-0 rounded-lg border-2 border-dashed border-ink/50" style={{ width: pct(Math.max(preview.back, preview.bill)) }} />
        )}
      </div>
      {/* the bill line */}
      {m.bill > 0 && (
        <div className="pointer-events-none absolute -top-1.5 -bottom-1.5 w-0.5 rounded bg-ink transition-[left] duration-300" style={{ left: `calc(${pct(m.bill)} - 1px)` }} />
      )}
    </div>
  );
}

function MissedBar({ m, preview, max }) {
  const missed = useTween(m.missed);
  const pct = (x) => `${Math.max(0, Math.min(100, (100 * x) / Math.max(1, max)))}%`;
  return (
    <div className="relative h-2.5 overflow-hidden rounded-full bg-cream-200">
      <div className="hatch absolute inset-y-0 left-0 rounded-full" style={{ width: pct(missed) }} />
      {preview && <div className="absolute inset-y-0 left-0 rounded-full border border-dashed border-ink/60" style={{ width: pct(preview.missed) }} />}
    </div>
  );
}

/** Balance over the next six weeks: one line, the cushion dashed, red where it dips under. Hover for a day. */
function Runway({ m, preview }) {
  const W = 600, H = 64, pad = 4;
  const [hover, setHover] = useState(null);
  const all = [...m.cash.map((d) => d.balance), ...(preview?.cash.map((d) => d.balance) || []), m.cushion, 0];
  const lo = Math.min(...all), hi = Math.max(...all);
  const x = (i) => pad + (i * (W - 2 * pad)) / (m.cash.length - 1);
  const y = (v) => pad + ((hi - v) * (H - 2 * pad)) / Math.max(1, hi - lo);
  const path = (cash) => cash.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.balance).toFixed(1)}`).join("");
  const cy = y(m.cushion);
  const lowI = m.cash.findIndex((d) => d.date === m.low.date);
  const ok = m.low.balance >= m.cushion;
  const h = hover != null ? m.cash[hover] : null;
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (m.cash.length - 1));
    setHover(Math.max(0, Math.min(m.cash.length - 1, i)));
  };
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-16 w-full cursor-crosshair overflow-visible" onMouseMove={move} onMouseLeave={() => setHover(null)}
        role="img" aria-label={`Lowest balance ${money(m.low.balance)} on ${day(m.low.date)}; cushion ${money(m.cushion)}.`}>
        <defs>
          <clipPath id="under-cushion"><rect x="0" y={cy} width={W} height={H} /></clipPath>
        </defs>
        <path d={`${path(m.cash)}L${x(m.cash.length - 1)},${cy}L${x(0)},${cy}Z`} fill="#dc2626" fillOpacity="0.22" clipPath="url(#under-cushion)" />
        <line x1="0" x2={W} y1={cy} y2={cy} stroke="#6f5d52" strokeDasharray="4 4" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {preview && <path d={path(preview.cash)} fill="none" stroke="#2b1d17" strokeOpacity="0.4" strokeDasharray="3 3" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
        <path d={path(m.cash)} fill="none" stroke={ok ? "#047857" : "#b91c1c"} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="transition-all duration-300" />
        {m.cash.map((d, i) => d.due && <line key={d.date} x1={x(i)} x2={x(i)} y1={H - 6} y2={H} stroke="#2b1d17" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
        {h && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="#2b1d17" strokeOpacity="0.35" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* low point marker (HTML so it stays round under the stretched svg) */}
      {lowI >= 0 && (
        <span className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-cream-50 ${ok ? "bg-emerald-700" : "bg-red-700"}`}
          style={{ left: `${(100 * x(lowI)) / W}%`, top: `${(100 * y(m.low.balance)) / H}%` }} />
      )}
      {h && (
        <span className="pointer-events-none absolute -top-8 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-semibold text-cream-50 tabular-nums"
          style={{ left: `${(100 * x(hover)) / W}%` }}>
          {day(h.date)} · {money(h.balance)}{h.due ? " · this order's bill" : ""}
        </span>
      )}
    </div>
  );
}

export default function OrderMeter({ m, preview, scale, maxMissed, sample, onBest, onClear, isBest }) {
  const tone = TONE[m.state];
  const low = useTween(m.low.balance);
  return (
    <section className="rounded-3xl bg-cream-50 p-4 shadow-md ring-1 ring-cream-300 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
            <span className={`h-2 w-2 rounded-full ${tone.dot}`} />{tone.label}
            {sample && <span className="rounded-full bg-cream-200 px-2 py-0.5 tracking-normal normal-case text-muted">Sample data</span>}
          </p>
          <h2 className={`mt-1 font-display text-xl font-semibold leading-snug md:text-2xl ${tone.text}`}><Sentence m={m} /></h2>
        </div>
        <div className="flex shrink-0 gap-2">
          {m.cases > 0 && <button onClick={onClear} className="press h-9 rounded-full px-3 text-sm font-semibold text-muted ring-1 ring-cream-300 hover:bg-cream-200">Clear</button>}
          <button onClick={onBest} disabled={isBest}
            className="press h-9 rounded-full bg-wine-800 px-4 text-sm font-semibold text-white shadow-sm hover:bg-wine-900 disabled:bg-cream-300 disabled:text-muted">
            {isBest ? "Best order ✓" : "Best order"}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-[1.6fr_1fr] md:gap-6">
        <div>
          <div className="relative">
            <Flashes net={m.net} />
            <PaybackBar m={m} preview={preview} scale={scale} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted tabular-nums">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />sold back before bills <b className="text-ink">{money(m.back)}</b></span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-0.5 rounded bg-ink" />bills <b className="text-ink">{money(m.bill)}</b></span>
            {m.savings > 0 && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-amber-400" />from savings <b className="text-ink">{money(m.savings)}</b></span>}
            {m.net > 0 && <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-700" />left over <b className="text-ink">{money(m.net)}</b></span>}
          </div>
          <div className="mt-3">
            <MissedBar m={m} preview={preview} max={maxMissed} />
            <p className="mt-1 text-xs text-muted tabular-nums">sales you'd miss to empty shelves <b className="text-ink">{money(m.missed)}</b></p>
          </div>
        </div>
        <div>
          <Runway m={m} preview={preview} />
          <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted tabular-nums">
            <span>cash, next 6 weeks</span>
            <span className={m.low.balance >= m.cushion ? "text-emerald-800" : "font-semibold text-red-700"}>
              {m.low.balance >= m.cushion ? "✓" : "⚠"} lowest {money(low)} on {day(m.low.date)}
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
