// Daily sales forecast: walk-in + online stacked. Rainy days (>= 50%) get a blue band behind the bar.
import { useWidth } from "../lib/useWidth.js";
import { kusd } from "../lib/cashView.js";
import { fmtDay } from "../lib/format.js";

const H = 200;
const PAD = { l: 40, r: 8, t: 22, b: 26 };
const WALKIN = "#a8304c";
const ONLINE = "#c07a18";
const RAIN = "#dbe7f2";
const GRID = "#ebe0cc";
export const RAINY = 50;

export default function ForecastChart({ days, selected, onSelect }) {
  const [ref, W] = useWidth();
  const n = days.length;
  const iw = Math.max(10, W - PAD.l - PAD.r);
  const ih = H - PAD.t - PAD.b;
  const step = iw / n;
  const bw = Math.min(24, Math.max(3, step - 2));
  const other = (d) => d.online + (d.private || 0);
  const hi = Math.max(...days.map((d) => d.walkin + other(d))) * 1.1;
  const y = (v) => PAD.t + ih - (v / hi) * ih;
  const cx = (i) => PAD.l + step * i + step / 2;
  const ticks = [0, 5000, 10000, 15000, 20000, 25000].filter((t) => t <= hi);

  const pick = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - PAD.l) / step);
    onSelect(days[Math.max(0, Math.min(n - 1, i))].date);
  };
  const si = days.findIndex((d) => d.date === selected);

  return (
    <div ref={ref} className="select-none">
      <svg width={W} height={H} role="img" aria-label="Daily sales forecast, walk-in and online or private, with rainy days shaded">
        {days.map((d, i) => d.weather.precip_prob >= RAINY && (
          <g key={d.date}>
            <rect x={PAD.l + step * i} y={PAD.t - 16} width={step} height={ih + 16} fill={RAIN} />
            {step >= 18 && <text x={cx(i)} y={PAD.t - 5} textAnchor="middle" className="fill-sky-900 text-[10px] font-semibold">{d.weather.precip_prob}%</text>}
          </g>
        ))}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" className="fill-muted text-[11px]">{kusd(t)}</text>
          </g>
        ))}
        {days.map((d, i) => i % 7 === 0 && (
          <text key={d.date} x={cx(i)} y={H - 6} textAnchor={i === 0 ? "start" : i >= n - 3 ? "end" : "middle"} className="fill-muted text-[11px]">
            {fmtDay(d.date).replace(/^\w+, /, "")}
          </text>
        ))}
        {days.map((d, i) => {
          const x0 = cx(i) - bw / 2;
          const yw = y(d.walkin);
          const yt = y(d.walkin + other(d));
          const dim = si >= 0 && si !== i ? 0.6 : 1;
          return (
            <g key={d.date} opacity={dim}>
              {/* walk-in sits on the baseline (square bottom); online on top with a 2px gap and rounded top */}
              <rect x={x0} y={yw} width={bw} height={Math.max(0, y(0) - yw)} fill={WALKIN} />
              <path d={roundTop(x0, yt, bw, Math.max(0, yw - yt - 2), Math.min(4, bw / 2))} fill={ONLINE} />
            </g>
          );
        })}
        <rect x={PAD.l} y={0} width={iw} height={H} fill="transparent" style={{ touchAction: "pan-y" }}
          onPointerDown={pick} onPointerMove={(e) => e.pointerType === "mouse" && pick(e)} />
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-muted">
        <Key color={WALKIN} label="Walk-in" />
        <Key color={ONLINE} label={days.some((d) => d.private) ? "Online & private" : "Online"} />
        <Key color={RAIN} label="Rain likely" />
      </div>
    </div>
  );
}

function Key({ color, label }) {
  return <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: color }} />{label}</span>;
}

function roundTop(x, y, w, h, r) {
  if (h <= 0) return "";
  r = Math.min(r, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
