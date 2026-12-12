import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { mapStyle } from "../mapStyle.js";
import { pixelSVG } from "./Pixel.jsx";
import { phase } from "../lib/util.js";
import { canEnter } from "../../shared/campus.js";

maplibregl.setWorkerUrl(workerUrl);

const SWEEP_MS = 6000;
const MANHATTAN_NORTH = 29; // rotate so the avenues run straight up the screen

export default function MapView({ events, me, selectedId, onSelect, ids, padding, flyTo }) {
  const box = useRef(null);
  const map = useRef(null);
  const pins = useRef(new Map());
  const you = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // init once
  useEffect(() => {
    const m = new maplibregl.Map({
      container: box.current,
      style: mapStyle,
      center: [me.lng, me.lat],
      zoom: 14.3,
      pitch: 50,
      bearing: MANHATTAN_NORTH,
      maxBounds: [[-74.35, 40.45], [-73.6, 40.98]],
      attributionControl: { compact: true },
      dragRotate: true,
    });
    map.current = m;

    const el = document.createElement("div");
    el.className = "you";
    el.innerHTML = `<div class="radar"></div><div class="you-dot"></div>`;
    you.current = new maplibregl.Marker({ element: el, pitchAlignment: "map", rotationAlignment: "map" }).setLngLat([me.lng, me.lat]).addTo(m);
    const sweep = el.querySelector(".radar").animate([{ transform: "translate(-50%,-50%) rotate(0deg)" }, { transform: "translate(-50%,-50%) rotate(360deg)" }], { duration: SWEEP_MS, iterations: Infinity });
    sweep.startTime = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) sweep.cancel();

    return () => m.remove();
  }, []);

  useEffect(() => { you.current?.setLngLat([me.lng, me.lat]); syncPings(me, pins.current); }, [me.lat, me.lng]);

  // pins
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const now = Date.now();
    const seen = new Set();
    for (const ev of events) {
      seen.add(ev.id);
      let p = pins.current.get(ev.id);
      if (!p) {
        const el = document.createElement("button");
        el.className = "pin";
        el.setAttribute("aria-label", ev.title);
        el.innerHTML = `<span class="ping"></span><span class="tile"><img alt="" src="data:image/svg+xml;utf8,${encodeURIComponent(pixelSVG(ev.food.kind))}"/></span><span class="tag"></span><span class="pin-label"></span>`;
        el.addEventListener("click", (e) => { e.stopPropagation(); onSelectRef.current(ev.id); });
        const marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat([ev.place.lng, ev.place.lat]).addTo(m);
        const ping = el.querySelector(".ping").animate(
          [{ transform: "scale(.6)", opacity: 0.9 }, { transform: "scale(2.6)", opacity: 0, offset: 0.22 }, { transform: "scale(2.6)", opacity: 0 }],
          { duration: SWEEP_MS, iterations: Infinity });
        p = { el, marker, ping, ev };
        pins.current.set(ev.id, p);
      }
      p.ev = ev;
      const ph = phase(ev, now);
      const lo = ev.leftovers && new Date(ev.leftovers.until) > now;
      const access = canEnter(ev.access, ids);
      const cls = ["pin", `v-${ev.trust.status}`, `p-${ph}`];
      if (lo) cls.push("lo");
      if (!access.ok) cls.push("dim");
      if (ev.id === selectedId) cls.push("sel");
      // keep MapLibre's own marker classes (they position the element)
      const keep = [...p.el.classList].filter((c) => c.startsWith("maplibregl"));
      p.el.className = [...keep, ...cls].join(" ");
      p.el.querySelector(".tag").textContent = lo ? "LEFTOVERS" : ph === "now" ? "NOW" : ph === "soon" ? "SOON" : "";
      p.el.querySelector(".pin-label").textContent = ev.title;
      p.el.style.zIndex = ev.id === selectedId ? 50 : lo ? 40 : ph === "now" ? 30 : 10;
    }
    for (const [id, p] of pins.current) if (!seen.has(id)) { p.marker.remove(); pins.current.delete(id); }
    syncPings(me, pins.current);
  }, [events, selectedId, ids]);

  useEffect(() => { map.current?.easeTo({ padding, duration: 400 }); }, [padding?.left, padding?.right, padding?.bottom]);

  useEffect(() => {
    if (!flyTo || !map.current) return;
    map.current.flyTo({ center: [flyTo.lng, flyTo.lat], zoom: flyTo.zoom ?? 16.2, pitch: 58, bearing: MANHATTAN_NORTH, speed: 1.4, curve: 1.5, essential: true });
  }, [flyTo]);

  return <div ref={box} className="map" />;
}

// The radar lies flat on the map with north up, so a pin is swept at its compass
// bearing from you. Each pin pings the moment the sweep passes over it.
function syncPings(me, pins) {
  const toR = (d) => (d * Math.PI) / 180;
  for (const p of pins.values()) {
    const { lat, lng } = p.ev.place;
    const y = Math.sin(toR(lng - me.lng)) * Math.cos(toR(lat));
    const x = Math.cos(toR(me.lat)) * Math.sin(toR(lat)) - Math.sin(toR(me.lat)) * Math.cos(toR(lat)) * Math.cos(toR(lng - me.lng));
    const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    p.ping.startTime = (bearing / 360) * SWEEP_MS;
  }
}
