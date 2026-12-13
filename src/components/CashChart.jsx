// Projected money for suppliers, one line. Wine above the cushion, red below it. Tap/hover a day for details.
import { useWidth } from "../lib/useWidth.js";
import { kusd } from "../lib/cashView.js";
import { fmtDay } from "../lib/format.js";

const H = 210;
const PAD = { l: 44, r: 12, t: 14, b: 26 };
const LINE = "#a8304c";
const SHORT = "#c62828";
const GRID = "#ebe0cc";

export default function CashChart({ days, cushion, selected, onSelect }) {
  const [ref, W] = useWidth();
  const n = days.length;
  const iw = Math.max(10, W - PAD.l - PAD.r);
  const ih = H - PAD.t - PAD.b;
  const vals = days.map((d) => d.balance);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals, cushion) * 1.08;
  const x = (i) => PAD.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => PAD.t + ih - ((v - lo) / (hi - lo)) * ih;
  const line = days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.balance).toFixed(1)}`).join("");
  const area = `${line}L${x(n - 1)},${y(lo)}L${x(0)},${y(lo)}Z`;
  const cy = y(cushion);
  const ticks = niceTicks(lo, hi);

  const pick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - PAD.l) / iw) * (n - 1));
    onSelect(days[Math.max(0, Math.min(n - 1, i))].date);
  };
  const si = days.findIndex((d) => d.date === selected);
  const sd = days[si];

  return (
    <div ref={ref} className="relative select-none">
      <svg width={W} height={H} role="img" aria-label="Projected money for suppliers by day">
        <defs>
          <clipPath id="above"><rect x="0" y="0" width={W} height={Math.max(0, cy)} /></clipPath>
          <clipPath id="below"><rect x="0" y={cy} width={W} height={Math.max(0, H - cy)} /></clipPath>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" className="fill-muted text-[11px]">{kusd(t)}</text>
          </g>
        ))}
        {days.map((d, i) => i % 7 === 0 && (
          <text key={d.date} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i >= n - 3 ? "end" : "middle"} className="fill-muted text-[11px]">
            {fmtDay(d.date).replace(/^\w+, /, "")}
          </text>
        ))}
        <path d={area} fill={LINE} opacity="0.1" clipPath="url(#above)" />
        <path d={area} fill={SHORT} opacity="0.12" clipPath="url(#below)" />
        <line x1={PAD.l} x2={W - PAD.r} y1={cy} y2={cy} stroke={SHORT} strokeWidth="1" opacity="0.6" />
        <text x={PAD.l + 4} y={cy - 5} textAnchor="start" className="fill-red-800 text-[11px] font-semibold">Cushion {kusd(cushion)}</text>
        <path d={line} fill="none" stroke={LINE} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" clipPath="url(#above)" />
        <path d={line} fill="none" stroke={SHORT} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" clipPath="url(#below)" />
        {days.map((d, i) => d.payments.some((p) => p.kind === "invoice") && (
          <circle key={d.date} cx={x(i)} cy={y(d.balance)} r="4" fill={d.balance < cushion ? SHORT : LINE} stroke="#fffcf6" strokeWidth="2" />
        ))}
        {sd && (
          <g pointerEvents="none">
            <line x1={x(si)} x2={x(si)} y1={PAD.t} y2={PAD.t + ih} stroke="#6f5d52" strokeWidth="1" />
            <circle cx={x(si)} cy={y(sd.balance)} r="6" fill={sd.balance < cushion ? SHORT : LINE} stroke="#fffcf6" strokeWidth="2" />
          </g>
        )}
        <rect x={PAD.l - 8} y={0} width={iw + 16} height={H} fill="transparent" style={{ touchAction: "pan-y" }}
          onPointerDown={pick} onPointerMove={(e) => e.pointerType === "mouse" && pick(e)} />
      </svg>
      {sd && (
        <div className="pointer-events-none absolute top-0 rounded-lg bg-wine-950 px-2.5 py-1.5 text-xs text-cream-50 shadow"
          style={{ left: Math.min(Math.max(x(si) - 60, 0), W - 120), width: 120 }}>
          <div className="font-semibold">{fmtDay(sd.date)}</div>
          <div className="tabular-nums">{kusd(sd.balance)} in bank</div>
        </div>
      )}
    </div>
  );
}

function niceTicks(lo, hi) {
  const span = hi - lo;
  const step = [5000, 10000, 20000, 25000, 50000].find((s) => span / s <= 4) || 100000;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}
