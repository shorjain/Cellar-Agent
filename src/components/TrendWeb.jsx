// The trend web: the strongest trend in the middle, the others around it, and the bottles they back on the
// outside, joined by lines. It's a live spring simulation: nodes drift, settle, and can be dragged; hover lights
// up a trend and its bottles, click opens the citations (trend) or the bottle's card (bottle).
import { useEffect, useMemo, useRef, useState } from "react";
import { CAT_COLOR, trendScore } from "../lib/picks.js";

const W = 860, H = 580, CX = W / 2, CY = H / 2;
export const KIND_COLOR = { region: "#6b1028", press: "#2b1d17", social: "#ea580c", you: "#047857" };
export const KIND_NAME = { region: "Nearby shops", press: "Trade press", social: "Reddit", you: "Your sales" };

function wrap(name, max = 12) {
  const words = name.replace("&", "&").split(" ");
  const lines = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last && (last + " " + w).length <= max) lines[lines.length - 1] = last + " " + w;
    else lines.push(w);
  }
  return lines.slice(0, 3);
}

function Bottle({ color }) {
  return <path d="M-3.5 -17h7v7c0 3 5 4 5 9v17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V-1c0-5 5-6 5-9z" fill={color} stroke="#fff" strokeWidth="1.2" />;
}

export default function TrendWeb({ trends, picks, hot, onHot, onTrend, onPick }) {
  const svgRef = useRef(null);
  const els = useRef({}); // id -> <g>
  const lineEls = useRef({}); // edge key -> <line>
  const [hover, setHover] = useState(null);
  const active = hot || hover;

  // ---- graph: top trends (by score), the bottles they back, one centre ----
  const graph = useMemo(() => {
    const live = picks.filter((p) => p.cases > 0);
    const scored = trends.map((t) => ({ t, s: trendScore(t, picks), backs: live.filter((p) => p.trendIds.includes(t.id)).length }))
      .sort((a, b) => b.s - a.s);
    const shown = [...scored.filter((x) => x.backs > 0), ...scored.filter((x) => x.backs === 0)].slice(0, 10).sort((a, b) => b.s - a.s);
    // the middle is the most popular market trend; your own sales sit around it like any other signal
    const mid = shown.findIndex((x) => x.t.kind !== "you");
    if (mid > 0) shown.unshift(...shown.splice(mid, 1));
    const max = shown[0]?.s || 1;
    const tIds = new Set(shown.map((x) => x.t.id));
    const nodes = shown.map((x, i) => ({
      id: x.t.id, type: "trend", t: x.t, r: i === 0 ? 74 : 34 + 20 * (x.s / max), center: i === 0, backs: x.backs,
    }));
    const pickNodes = live.filter((p) => p.trendIds.some((id) => tIds.has(id))).sort((a, b) => b.total - a.total).slice(0, 18)
      .map((p) => ({ id: "p:" + p.sku, type: "pick", p, r: 21 }));
    const edges = [];
    for (const n of nodes) if (!n.center) edges.push({ a: nodes[0].id, b: n.id, kind: "spine" });
    for (const pn of pickNodes) for (const id of pn.p.trendIds) if (tIds.has(id)) edges.push({ a: id, b: pn.id, kind: "back" });
    // starting layout: trends on a ring, bottles just outside their first trend, everything pulled in so it blooms out
    nodes.forEach((n, i) => {
      const a = ((i - 1) / Math.max(1, nodes.length - 1)) * Math.PI * 2 - Math.PI / 2;
      n.home = n.center ? [CX, CY] : [CX + Math.cos(a) * 185, CY + Math.sin(a) * 160];
    });
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    pickNodes.forEach((pn, i) => {
      const t = byId[pn.p.trendIds.find((id) => tIds.has(id))];
      const a = Math.atan2(t.home[1] - CY, t.home[0] - CX) + ((i % 5) - 2) * 0.28;
      pn.home = [t.home[0] + Math.cos(a) * 95, t.home[1] + Math.sin(a) * 85];
    });
    const all = [...nodes, ...pickNodes];
    for (const n of all) { n.x = CX + (n.home[0] - CX) * 0.15; n.y = CY + (n.home[1] - CY) * 0.15; n.vx = 0; n.vy = 0; n.phase = Math.random() * 6.28; }
    return { nodes: all, edges, byId: Object.fromEntries(all.map((n) => [n.id, n])) };
  }, [trends, picks.map((p) => p.sku + p.cases).join()]);

  // which nodes light up for the hovered / selected id
  const lit = useMemo(() => {
    if (!active) return null;
    const s = new Set([active]);
    for (const e of graph.edges) if (e.kind === "back" && (e.a === active || e.b === active)) { s.add(e.a); s.add(e.b); }
    return s;
  }, [active, graph]);

  // ---- the simulation (positions live outside React; one rAF loop writes transforms) ----
  const drag = useRef(null);
  useEffect(() => {
    const { nodes, edges, byId } = graph;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf, t0 = performance.now();
    const step = (now) => {
      const t = now - t0;
      for (const n of nodes) {
        if (n.center) { n.vx += (CX - n.x) * 0.08; n.vy += (CY + Math.sin(t / 900) * 6 - n.y) * 0.08; }
        else { n.vx += (n.home[0] - n.x) * 0.004; n.vy += (n.home[1] - n.y) * 0.004; }
        if (!still) { n.vx += Math.sin(t / 1300 + n.phase) * 0.05; n.vy += Math.cos(t / 1100 + n.phase) * 0.05; }
      }
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.1;
        const min = a.r + b.r + 10;
        if (d < min * 1.6) {
          const f = ((min * 1.6 - d) / d) * 0.06;
          dx *= f; dy *= f;
          if (!a.center) { a.vx -= dx; a.vy -= dy; }
          if (!b.center) { b.vx += dx; b.vy += dy; }
        }
      }
      for (const e of edges) {
        const a = byId[e.a], b = byId[e.b];
        const len = e.kind === "spine" ? 185 : 95;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.1;
        const f = ((d - len) / d) * (e.kind === "spine" ? 0.006 : 0.012);
        if (!a.center && a.type === "trend" && e.kind === "back") { a.vx += dx * f * 0.3; a.vy += dy * f * 0.3; }
        b.vx -= dx * f; b.vy -= dy * f;
      }
      for (const n of nodes) {
        if (drag.current?.id === n.id) { n.x = drag.current.x; n.y = drag.current.y; n.vx = n.vy = 0; }
        else {
          n.vx *= 0.86; n.vy *= 0.86;
          n.x = Math.min(W - n.r - 4, Math.max(n.r + 4, n.x + n.vx));
          n.y = Math.min(H - n.r - 4, Math.max(n.r + 4, n.y + n.vy));
        }
        const el = els.current[n.id];
        if (el) el.setAttribute("transform", `translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})`);
      }
      for (const e of edges) {
        const l = lineEls.current[e.a + ">" + e.b];
        if (!l) continue;
        const a = byId[e.a], b = byId[e.b];
        l.setAttribute("x1", a.x.toFixed(1)); l.setAttribute("y1", a.y.toFixed(1));
        l.setAttribute("x2", b.x.toFixed(1)); l.setAttribute("y2", b.y.toFixed(1));
      }
      raf = requestAnimationFrame(step);
    };
    if (still) { for (let i = 0; i < 400; i++) step(t0 + i * 16); cancelAnimationFrame(raf); }
    else raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [graph]);

  const toSvg = (e) => {
    const pt = svgRef.current.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svgRef.current.getScreenCTM().inverse());
  };
  const down = (n) => (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = toSvg(e);
    drag.current = { id: n.id, x: n.x, y: n.y, ox: p.x - n.x, oy: p.y - n.y, sx: p.x, sy: p.y, moved: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const p = toSvg(e);
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true;
    d.x = p.x - d.ox; d.y = p.y - d.oy;
  };
  const up = (n) => () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) (n.type === "trend" ? onTrend(n.t) : onPick(n.p));
  };

  const dim = (id) => lit && !lit.has(id);
  return (
    <div className="relative">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-none select-none" onPointerMove={move}
        role="img" aria-label="Web of trends and the bottles they back">
        <defs>
          <radialGradient id="web-bg" cx="50%" cy="50%" r="60%"><stop offset="0%" stopColor="#fff8ee" /><stop offset="100%" stopColor="#fffcf6" stopOpacity="0" /></radialGradient>
          {graph.nodes.filter((n) => n.type === "pick").map((n) => (
            <clipPath key={n.id} id={"clip-" + n.p.sku}><circle r={n.r - 2} /></clipPath>
          ))}
        </defs>
        <rect width={W} height={H} fill="url(#web-bg)" />
        <circle cx={CX} cy={CY} r="250" fill="none" stroke="#e7d8bc" strokeDasharray="2 8" className="web-orbit" />
        <circle cx={CX} cy={CY} r="160" fill="none" stroke="#e7d8bc" strokeDasharray="2 6" className="web-orbit web-orbit-rev" />

        {graph.edges.map((e) => {
          const on = lit && lit.has(e.a) && lit.has(e.b) && e.kind === "back";
          const color = KIND_COLOR[graph.byId[e.a]?.t?.kind] || "#6b1028";
          return (
            <line key={e.a + ">" + e.b} ref={(el) => (lineEls.current[e.a + ">" + e.b] = el)}
              stroke={e.kind === "spine" ? "#d8c4a3" : color}
              strokeWidth={on ? 2.6 : e.kind === "spine" ? 1.2 : 1.3}
              strokeOpacity={lit ? (on ? 0.95 : 0.08) : e.kind === "spine" ? 0.7 : 0.35}
              className={`edge-flow ${on ? "edge-on" : ""}`} />
          );
        })}

        {graph.nodes.map((n) => {
          const isHot = active === n.id;
          if (n.type === "pick") {
            return (
              <g key={n.id} ref={(el) => (els.current[n.id] = el)} className="cursor-pointer"
                onPointerEnter={() => { setHover(n.id); onHot?.(n.id); }} onPointerLeave={() => { setHover(null); onHot?.(null); }}
                onPointerDown={down(n)} onPointerUp={up(n)}>
                <g className={`web-node ${isHot ? "web-node-hot" : ""}`} style={{ opacity: dim(n.id) ? 0.2 : 1 }}>
                  <circle r={n.r} fill="#fff" stroke={CAT_COLOR[n.p.cat]} strokeWidth={isHot ? 3 : 2} />
                  {n.p.photo
                    ? <image href={n.p.photo} x={-n.r} y={-n.r} width={n.r * 2} height={n.r * 2} clipPath={`url(#clip-${n.p.sku})`} preserveAspectRatio="xMidYMid meet" />
                    : <Bottle color={CAT_COLOR[n.p.cat]} />}
                  {isHot && (
                    <g transform={`translate(0 ${n.r + 16})`}>
                      <rect x={-90} y={-11} width={180} height={22} rx={11} fill="#2b1d17" />
                      <text textAnchor="middle" y={4} fontSize="11" fontWeight="600" fill="#fffcf6">{n.p.name.length > 30 ? n.p.name.slice(0, 29) + "…" : n.p.name}</text>
                    </g>
                  )}
                </g>
              </g>
            );
          }
          const lines = wrap(n.t.name, n.center ? 13 : 11);
          const fs = n.center ? 17 : n.r > 46 ? 13 : 11.5;
          const color = KIND_COLOR[n.t.kind] || "#6b1028";
          return (
            <g key={n.id} ref={(el) => (els.current[n.id] = el)} className="cursor-pointer"
              onPointerEnter={() => { setHover(n.id); onHot?.(n.id); }} onPointerLeave={() => { setHover(null); onHot?.(null); }}
              onPointerDown={down(n)} onPointerUp={up(n)}>
              <g className={`web-node ${isHot ? "web-node-hot" : ""}`} style={{ opacity: dim(n.id) ? 0.25 : 1 }}>
                {n.center && <circle r={n.r} fill={color} className="web-pulse" />}
                <circle r={n.r} fill={color} stroke="#fffcf6" strokeWidth="3" className={isHot ? "web-glow" : ""} />
                {lines.map((l, i) => (
                  <text key={i} textAnchor="middle" y={(i - (lines.length - 1) / 2) * (fs + 2) - (n.center ? 9 : 5)} fontSize={fs} fontWeight="700" fill="#fffcf6">{l}</text>
                ))}
                <text textAnchor="middle" y={((lines.length - 1) / 2) * (fs + 2) + (n.center ? 16 : 10)} fontSize={n.center ? 13 : 10} fontWeight="600" fill="#fffcf6" opacity="0.8">
                  {n.t.kind === "region" || n.t.kind === "you" ? n.t.stat : n.t.direction === "up" ? `↑ ${n.t.stat}` : n.t.stat}
                </text>
                {n.backs > 0 && (
                  <g transform={`translate(${n.r * 0.72} ${-n.r * 0.72})`}>
                    <circle r="11" fill="#fbbf24" stroke="#fffcf6" strokeWidth="2" />
                    <text textAnchor="middle" y="4" fontSize="11" fontWeight="800" fill="#2b1d17">{n.backs}</text>
                  </g>
                )}
              </g>
            </g>
          );
        })}
      </svg>
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-4 pb-1 text-[11px] font-semibold text-muted">
        {Object.entries(KIND_NAME).filter(([k]) => graph.nodes.some((n) => n.t?.kind === k)).map(([k, label]) => (
          <span key={k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: KIND_COLOR[k] }} />{label}</span>
        ))}
      </div>
    </div>
  );
}
