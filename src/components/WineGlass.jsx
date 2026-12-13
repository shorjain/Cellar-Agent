// Plan health as a wine glass: the fill level is the score. On every new score the wine springs to its new level
// (overshoots a little, settles) and the surface sloshes, then calms. Deep red when healthy, dull brown when not.
import { useEffect, useRef, useState } from "react";

const RED = [122, 14, 42], BROWN = [122, 94, 62];
const mix = (t) => `rgb(${RED.map((c, i) => Math.round(BROWN[i] + (c - BROWN[i]) * t)).join(",")})`;
// bowl interior: y from 18 (rim) to 112 (bottom of the bowl)
const TOP = 22, BOTTOM = 110;

export default function WineGlass({ score = 0, label = true, size = 150 }) {
  const [v, setV] = useState({ level: 0, slosh: 0 });
  const st = useRef({ x: 0, vel: 0, slosh: 0, t: 0 });
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s = st.current;
    if (reduce) { s.x = score; setV({ level: score, slosh: 0 }); return; }
    s.slosh = Math.min(1, s.slosh + Math.abs(score - s.x) / 40 + 0.25);
    let raf, last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.033, (now - last) / 1000); last = now;
      // spring: stiffness 60, damping 9 -> a small overshoot, settles in ~1s
      s.vel += (60 * (score - s.x) - 9 * s.vel) * dt;
      s.x += s.vel * dt;
      s.slosh *= Math.pow(0.18, dt);
      s.t += dt;
      setV({ level: s.x, slosh: s.slosh, t: s.t });
      if (Math.abs(score - s.x) > 0.05 || Math.abs(s.vel) > 0.05 || s.slosh > 0.01) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [score]);

  const lv = Math.max(0, Math.min(100, v.level));
  const y = BOTTOM - ((BOTTOM - TOP) * lv) / 100;
  const amp = 4.5 * v.slosh, ph = (v.t || 0) * 7;
  // the surface: a gentle wave across the bowl that tilts with the slosh
  const pts = Array.from({ length: 13 }, (_, i) => {
    const x = 10 + (i * 80) / 12;
    return `${x.toFixed(1)},${(y + Math.sin(ph + i * 0.55) * amp + (i - 6) * 0.35 * amp * Math.sin(ph * 0.5)).toFixed(1)}`;
  });
  const wine = `M10,${BOTTOM + 30} L10,${pts[0].split(",")[1]} L${pts.join(" L")} L90,${BOTTOM + 30} Z`;
  const color = mix(Math.max(0, Math.min(1, (lv - 25) / 55)));
  const n = Math.round(score);

  return (
    <figure className="flex flex-col items-center" aria-label={`Plan health ${n} out of 100`}>
      <svg viewBox="0 0 100 170" width={size * 0.6} height={size} className="overflow-visible">
        <defs>
          <clipPath id="wg-bowl"><path d="M14 18 C14 70 22 108 50 112 C78 108 86 70 86 18 Z" /></clipPath>
          <linearGradient id="wg-shine" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.5" /><stop offset="0.35" stopColor="#fff" stopOpacity="0" /></linearGradient>
        </defs>
        <g clipPath="url(#wg-bowl)">
          <rect x="0" y="0" width="100" height="120" fill="#fffaf1" />
          <path d={wine} fill={color} style={{ transition: "fill 0.6s ease" }} />
          <path d={wine} fill="#000" opacity="0.12" transform="translate(0 6)" clipPath="url(#wg-bowl)" />
        </g>
        <path d="M14 18 C14 70 22 108 50 112 C78 108 86 70 86 18" fill="url(#wg-shine)" stroke="#d9c6b8" strokeWidth="2.2" />
        <ellipse cx="50" cy="18" rx="36" ry="3.2" fill="none" stroke="#d9c6b8" strokeWidth="2" />
        <path d="M48 112 L48 152 M52 112 L52 152" stroke="#d9c6b8" strokeWidth="2.2" />
        <ellipse cx="50" cy="156" rx="24" ry="5" fill="#f1e6dc" stroke="#d9c6b8" strokeWidth="2" />
      </svg>
      {label && (
        <figcaption className="mt-1 text-center">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">Plan health</span>
          <span className="block font-display text-2xl tabular-nums text-ink"><span style={{ color }}>{Math.round(lv)}</span><span className="text-base text-muted">/100</span></span>
        </figcaption>
      )}
    </figure>
  );
}
