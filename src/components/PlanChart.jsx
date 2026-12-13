// The cash picture for a plan, week by week: green bars up = sales coming in, red bars down = invoices paid on their
// 30-day due dates (this plan's invoices stacked darker), the running balance on top (this plan solid, the
// recommended plan dashed), and a red band over any week the balance can't cover its bills. Every new plan tweens in.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const k = (n) => (Math.abs(n) >= 1000 ? `${n < 0 ? "−" : ""}$${Math.round(Math.abs(n) / 1000)}k` : `${n < 0 ? "−" : ""}$${Math.round(Math.abs(n))}`);
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Tween an array of numbers to new targets (easeOutCubic, 700ms). */
function useTween(target, ms = 700) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  const cur = useRef(target);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { cur.current = target; setV(target); return; }
    from.current = cur.current.length === target.length ? cur.current : target.map(() => 0);
    const t0 = performance.now();
    let raf;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      const next = target.map((x, i) => from.current[i] + (x - from.current[i]) * e);
      cur.current = next; setV(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [JSON.stringify(target)]);
  return v;
}

export default function PlanChart({ result, recommended }) {
  const weeks = result.weeks;
  const n = weeks.length;
  const vals = useTween([...weeks.map((w) => w.in), ...weeks.map((w) => w.out), ...weeks.map((w) => w.plan_bills), result.start_balance, ...weeks.map((w) => w.balance), ...weeks.map((w) => w.low)]);
  const ins = vals.slice(0, n), outs = vals.slice(n, 2 * n), mine = vals.slice(2 * n, 3 * n), start = vals[3 * n], bal = vals.slice(3 * n + 1, 4 * n + 1);
  const recBal = recommended.weeks.map((w) => w.balance);

  // drawn at the box's real width so text stays readable on a phone
  const box = useRef(null);
  const [W, setW] = useState(640);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = W < 480 ? 260 : 300, L = 42, R = 8, T = 16, B = 34;
  const top = Math.max(...weeks.map((w) => Math.max(w.in, w.balance)), ...recBal, result.start_balance, 1);
  const bottom = Math.max(...weeks.map((w) => w.out), ...weeks.map((w) => Math.max(0, -w.low)), 1);
  const span = top + bottom;
  const y0 = T + ((H - T - B) * top) / span;
  const sy = (v) => y0 - (v / span) * (H - T - B);
  const bw = (W - L - R) / n;
  const cx = (i) => L + bw * i + bw / 2;
  const line = (arr) => [[L, sy(start)], ...arr.map((b, i) => [cx(i), sy(b)])].map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const recLine = [[L, sy(result.start_balance)], ...recBal.map((b, i) => [cx(i), sy(b)])].map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const ticks = [top, top / 2, 0, -bottom / 2].filter((t) => Math.abs(t) > span * 0.08 || t === 0);

  return (
    <figure ref={box}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-muted">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />Sales coming in</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-400" />Invoices due</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-700" />This plan's invoices</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-wine-800" />Cash, your plan</span>
        <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-wine-800/40" />Recommended</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label="Weekly cash: sales in, invoices out, running balance">
        {weeks.map((w, i) => w.danger && (
          <g key={`d${i}`} className="fade">
            <rect x={L + bw * i + 2} y={T} width={bw - 4} height={H - T - B} rx="8" fill="#dc2626" opacity="0.09" />
            <text x={cx(i)} y={T + 12} textAnchor="middle" fontSize="10" fontWeight="800" fill="#b91c1c">{bw < 90 ? "SHORT" : "CAN'T COVER"}</text>
          </g>
        ))}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? "#bfa999" : "#eadfd4"} strokeWidth={t === 0 ? 1.5 : 1} />
            <text x={L - 6} y={sy(t) + 4} textAnchor="end" fontSize="11" fill="#8a776b">{k(t)}</text>
          </g>
        ))}
        {weeks.map((w, i) => {
          const x = L + bw * i + bw * 0.22, wd = bw * 0.56;
          const inH = Math.max(0, sy(0) - sy(ins[i])), outH = Math.max(0, sy(-outs[i]) - sy(0)), mineH = Math.max(0, sy(-mine[i]) - sy(0));
          return (
            <g key={i}>
              <rect x={x} y={sy(0) - inH} width={wd} height={inH} rx="5" fill="#10b981" opacity="0.85" />
              <rect x={x} y={sy(0)} width={wd} height={outH} rx="5" fill="#f87171" opacity="0.9" />
              {mineH > 0.5 && <rect x={x} y={sy(0) + outH - mineH} width={wd} height={mineH} rx="5" fill="#b91c1c" />}
              <text x={cx(i)} y={H - 18} textAnchor="middle" fontSize="11" fontWeight="700" fill="#4a3b33">Wk {i + 1}</text>
              <text x={cx(i)} y={H - 5} textAnchor="middle" fontSize="10" fill="#8a776b">{day(w.start)}</text>
            </g>
          );
        })}
        <path d={recLine} fill="none" stroke="#6b1028" strokeOpacity="0.35" strokeWidth="2" strokeDasharray="5 5" />
        <path d={line(bal)} fill="none" stroke="#6b1028" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {bal.map((b, i) => (
          <g key={`p${i}`}>
            <circle cx={cx(i)} cy={sy(b)} r="4.5" fill={weeks[i].danger ? "#dc2626" : "#6b1028"} stroke="#fff" strokeWidth="2" />
            <text x={cx(i)} y={sy(b) - 9} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={weeks[i].danger ? "#b91c1c" : "#4a0b1c"}>{k(b)}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
