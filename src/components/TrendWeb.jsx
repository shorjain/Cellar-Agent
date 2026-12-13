// The trend web, default view: one hero trend in the middle, the rest on an orbit that's split into arcs by
// source (Your sales / Nearby shops / Trade press / Reddit), each arc labelled on itself. Positions are worked
// out, not simulated, so nothing jitters or collides. Bottles stay off the web: each trend carries a count of
// the bottles it backs. Hover lifts a trend; click opens its citations (unchanged).
import { useEffect, useMemo, useRef, useState } from "react";
import { trendScore } from "../lib/picks.js";

export const KIND_COLOR = { you: "#3f6b4e", region: "#6b1028", press: "#7a5240", social: "#b45309" };
export const KIND_NAME = { you: "Your sales", region: "Nearby shops", press: "Trade press", social: "Reddit" };
const ZONES = ["you", "region", "press", "social"];
const DEFAULT_MAX = 8; // hero + 7

/** Every node shows the same thing: a value and a short label. */
export function statOf(t) {
  const s = String(t.stat || "");
  const num = s.match(/[+−-]?\d+(?:\.\d+)?\s*[%×x]?/)?.[0]?.replace(/\s/g, "");
  if (t.kind === "you") return { value: num || s, label: "vs normal" };
  if (t.kind === "social") return { value: num || "•", label: "Reddit posts" };
  if (t.kind === "region") return /sold/i.test(s) ? { value: num, label: "sold nearby" } : { value: num, label: "new nearby" };
  if (t.direction === "news") return { value: num || "•", label: "outlets" };
  if (/%/.test(s)) return { value: (num.startsWith("+") || num.startsWith("-") ? num : "+" + num).replace(/(\.\d)\d+/, "$1"), label: "industry" };
  return { value: "↑", label: "rising" };
}

function wrap(text, maxChars) {
  const out = [];
  for (const w of text.split(" ")) {
    const last = out.at(-1);
    if (last != null && (last + " " + w).length <= maxChars) out[out.length - 1] = last + " " + w;
    else out.push(w);
  }
  if (out.length > 2) return [out[0], out.slice(1).join(" ").slice(0, maxChars - 1) + "…"];
  return out;
}

/** Deterministic layout for a given box size. */
function layout(list, W, H, phone) {
  const [hero, ...ring] = list;
  const rMin = phone ? 36 : 44, rMax = phone ? 42 : 54;
  const labelPad = phone ? 26 : 32; // room outside the ring for the curved source names
  const rx = W / 2 - rMax - labelPad;
  const ry = H / 2 - rMax - labelPad;
  const max = Math.max(...ring.map((x) => x.s), 1), min = Math.min(...ring.map((x) => x.s), max);
  const zones = ZONES.map((k) => ({ k, items: ring.filter((x) => x.t.kind === k) })).filter((z) => z.items.length);
  const gap = zones.length > 1 ? 0.22 : 0; // radians between arcs
  const usable = Math.PI * 2 - gap * zones.length;
  let a = -Math.PI / 2 - (usable * (zones[0]?.items.length || 0)) / ring.length / 2; // first zone centred on top
  const nodes = [], arcs = [];
  for (const z of zones) {
    const span = (usable * z.items.length) / ring.length;
    arcs.push({ k: z.k, a0: a, a1: a + span, n: z.items.length });
    z.items.forEach((x, i) => {
      const ang = a + ((i + 0.5) * span) / z.items.length;
      const r = max === min ? (rMin + rMax) / 2 : rMin + ((x.s - min) / (max - min)) * (rMax - rMin);
      nodes.push({ ...x, x: W / 2 + Math.cos(ang) * rx, y: H / 2 + Math.sin(ang) * ry, r, ang });
    });
    a += span + gap;
  }
  // no collisions: shrink the ring nodes together until neighbours clear each other
  let k = 1;
  for (let i = 0; i < nodes.length; i++) {
    const p = nodes[i], q = nodes[(i + 1) % nodes.length];
    if (p === q) continue;
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    k = Math.min(k, (d - 10) / (p.r + q.r));
  }
  for (const n of nodes) n.r = Math.max(phone ? 32 : 38, n.r * Math.min(1, k));
  const inner = Math.min(rx, ry) - rMax - 14;
  const heroR = Math.max(phone ? 48 : 58, Math.min(phone ? 60 : 84, inner));
  return { hero: hero && { ...hero, x: W / 2, y: H / 2, r: heroR }, nodes, arcs, rx, ry, out: rMax + 17 };
}

const pt = (cx, cy, rx, ry, a) => [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];

export default function TrendWeb({ trends, picks, hot, onHot, onTrend }) {
  const box = useRef(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const phone = W < 520;
  const H = phone ? Math.round(W * 1.08) : Math.round(Math.min(520, Math.max(400, W * 0.62)));
  const [all, setAll] = useState(false);
  const [hover, setHover] = useState(null);

  const live = picks.filter((p) => p.cases > 0);
  const scored = useMemo(() => {
    const list = trends.map((t) => ({ t, s: trendScore(t, picks), backs: live.filter((p) => p.trendIds.includes(t.id)).length }))
      .sort((a, b) => b.s - a.s);
    const heroAt = list.findIndex((x) => x.t.kind !== "you"); // the hero is the top market trend
    if (heroAt > 0) list.unshift(...list.splice(heroAt, 1));
    return list;
  }, [trends, picks]);
  const cap = all ? Math.min(scored.length, 12) : Math.min(scored.length, DEFAULT_MAX);
  const shown = useMemo(() => scored.slice(0, cap), [scored, cap]);
  const hidden = scored.length - cap;
  const { hero, nodes, arcs, rx, ry, out } = useMemo(() => layout(shown, W, H, phone), [shown, W, H, phone]);
  const bottles = new Set(live.filter((p) => p.trendIds.some((id) => shown.some((x) => x.t.id === id))).map((p) => p.sku)).size;

  // a hovered bottle card lights the trends behind it
  const hotPick = hot?.startsWith("p:") ? picks.find((p) => "p:" + p.sku === hot) : null;
  const lit = (id) => hover === id || hot === id || (hotPick && hotPick.trendIds.includes(id));

  const node = (n, i, isHero) => {
    const color = isHero ? "#4a0b1c" : KIND_COLOR[n.t.kind];
    const st = statOf(n.t);
    const fs = isHero ? (phone ? 16 : 20) : phone ? 10 : 11.5;
    const lines = wrap(n.t.name, Math.max(8, Math.floor((n.r * 1.75) / (fs * 0.55))));
    const vfs = isHero ? (phone ? 22 : 30) : phone ? 13 : 16;
    const lfs = isHero ? (phone ? 10 : 12) : phone ? 8 : 9.5;
    const block = lines.length * (fs + 1) + vfs + lfs + 8 + (isHero ? 14 : 0);
    const top = -block / 2 + (isHero ? 14 : 0);
    const statY = top + lines.length * (fs + 1) + vfs + 1;
    const on = lit(n.t.id);
    return (
      <g key={n.t.id} transform={`translate(${n.x} ${n.y})`}>
        <g className={`tw-node ${on ? "tw-lit" : ""}`} style={{ animationDelay: `${120 + i * 70}ms` }}
          role="button" tabIndex={0} aria-label={`${n.t.name}: ${st.value} ${st.label}. Show sources`}
          onPointerEnter={() => { setHover(n.t.id); onHot?.(n.t.id); }} onPointerLeave={() => { setHover(null); onHot?.(null); }}
          onClick={() => onTrend(n.t)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onTrend(n.t)}>
          {isHero && <circle r={n.r + 10} fill={color} opacity="0.08" className="tw-halo" />}
          <circle r={n.r} fill={isHero ? color : "#fffcf6"} stroke={color} strokeWidth={isHero ? 0 : on ? 3 : 2} className="tw-disc" />
          {isHero && <text textAnchor="middle" y={top - 6} fontSize={phone ? 9 : 10.5} fontWeight="700" letterSpacing="0.14em" fill="#f6e3e6" opacity="0.85">TOP TREND</text>}
          {lines.map((l, j) => (
            <text key={j} textAnchor="middle" y={top + (j + 1) * (fs + 1) - 1} fontSize={fs} fontWeight="700" fill={isHero ? "#fffcf6" : "#2b1d17"}>{l}</text>
          ))}
          <text textAnchor="middle" y={statY} fontSize={vfs} fontWeight="800" fill={isHero ? "#fffcf6" : color}>{st.value}</text>
          <text textAnchor="middle" y={statY + lfs + 3} fontSize={lfs} fontWeight="600" fill={isHero ? "#f6e3e6" : "#6f5d52"}>{st.label}</text>
          {n.backs > 0 && (
            <g transform={`translate(0 ${-n.r})`}>
              <title>{`Backs ${n.backs} bottle${n.backs === 1 ? "" : "s"} in your order`}</title>
              <rect x={-15} y={-10} width={30} height={20} rx={10} fill="#fbbf24" stroke="#fffcf6" strokeWidth="2" />
              <text textAnchor="middle" y={4} fontSize="11" fontWeight="800" fill="#2b1d17">{n.backs}🍾</text>
            </g>
          )}
        </g>
      </g>
    );
  };

  return (
    <div ref={box}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
        <p className="text-sm font-semibold text-ink">
          {shown.length} trends backing {bottles} bottle{bottles === 1 ? "" : "s"}
        </p>
        {(hidden > 0 || all) && (
          <button onClick={() => setAll(!all)} className="press rounded-full bg-cream-100 px-3 py-1.5 text-xs font-semibold text-wine-800 ring-1 ring-cream-300 hover:bg-cream-200">
            {all ? "Show top 8" : `+${hidden} more`}
          </button>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block select-none" role="img" aria-label={`${shown.length} trends backing ${bottles} bottles`}>
        <defs>
          <radialGradient id="tw-bg" cx="50%" cy="50%" r="55%"><stop offset="0%" stopColor="#fbf1f2" /><stop offset="100%" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse cx={W / 2} cy={H / 2} rx={rx} ry={ry} fill="url(#tw-bg)" />
        {/* source arcs, labelled on the arc */}
        {arcs.map((z, i) => {
          const cx = W / 2, cy = H / 2, pad = 0.1;
          const arc = (rX, rY, from, to) => {
            const [x0, y0] = pt(cx, cy, rX, rY, from), [x1, y1] = pt(cx, cy, rX, rY, to);
            return `M${x0} ${y0} A${rX} ${rY} 0 ${Math.abs(to - from) > Math.PI ? 1 : 0} ${to > from ? 1 : 0} ${x1} ${y1}`;
          };
          const mid = (z.a0 + z.a1) / 2;
          const bottom = Math.sin(mid) > 0.25; // read left-to-right: run the label path backwards on the bottom
          const lo = out + (bottom ? (phone ? 9 : 11) : 0);
          const id = `tw-lab-${z.k}`;
          return (
            <g key={z.k} className="tw-arc" style={{ animationDelay: `${i * 80}ms` }}>
              <path d={arc(rx, ry, z.a0 - pad, z.a1 + pad)} fill="none" stroke={KIND_COLOR[z.k]} strokeOpacity="0.28" strokeWidth={phone ? 5 : 7} strokeLinecap="round" />
              <path id={id} d={bottom ? arc(rx + lo, ry + lo, z.a1 + pad, z.a0 - pad) : arc(rx + lo, ry + lo, z.a0 - pad, z.a1 + pad)} fill="none" />
              <text fontSize={phone ? 9 : 11} fontWeight="800" letterSpacing="0.14em" fill={KIND_COLOR[z.k]}>
                <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">{KIND_NAME[z.k].toUpperCase()}</textPath>
              </text>
            </g>
          );
        })}
        {nodes.map((n, i) => node(n, i + 1, false))}
        {hero && node(hero, 0, true)}
      </svg>
    </div>
  );
}
