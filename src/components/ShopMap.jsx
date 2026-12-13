// Landing-page map (flat 2D). Turns slowly over Manhattan; when "Find your shop" pins the shop it zooms in,
// then slowly pulls back to a 0.5 mi ring, dropping each wine & liquor shop in as the ring reaches it.
// When the pull-back ends it sets done, and the landing page shows Get started.
// MapLibre + OpenFreeMap tiles: no API key. Driven by lib/shopMap.js.
import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { setMap, useShopMap } from "../lib/shopMap.js";

const STYLE = "https://tiles.openfreemap.org/styles/liberty";
const HOME = { center: [-73.979, 40.758], zoom: 11.7, bearing: -29, pitch: 0 }; // Manhattan, avenues pointing up
const SPEED = { idle: 2.2, shop: 3, nearby: 1.2 }; // degrees per second
const ZOOM_IN_MS = 3200;
const LINGER_MS = 1600; // on the shop before pulling back
const ZOOM_OUT_MS = 6500;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function circle([lon, lat], miles, n = 120) {
  const km = miles * 1.609344;
  const coords = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    coords.push([lon + (km * Math.cos(a)) / (111.32 * Math.cos((lat * Math.PI) / 180)), lat + (km * Math.sin(a)) / 110.574]);
  }
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [coords] } }] };
}
const EMPTY_FC = { type: "FeatureCollection", features: [] };

/** Zoom at which a ring of `miles` radius fills `fill` of the map's shorter side. */
function zoomFor(map, lat, miles, fill = 0.82) {
  const c = map.getContainer();
  const px = Math.max(160, Math.min(c.clientWidth, c.clientHeight) * fill);
  return Math.log2((40075016.686 * Math.cos((lat * Math.PI) / 180) * px) / (512 * miles * 1609.344 * 2));
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function popupFor(s) {
  const box = el("div", "cm-pop");
  box.append(el("div", "cm-pop-name", s.name));
  box.append(el("div", "cm-pop-meta", [`${s.dist_mi} mi away`, s.address].filter(Boolean).join(" · ")));
  if (s.insight) box.append(el("div", "cm-pop-insight", s.insight));
  if (s.website) {
    const a = el("a", "cm-pop-link", s.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
    a.href = s.website; a.target = "_blank"; a.rel = "noopener noreferrer";
    box.append(a);
  }
  return box;
}

export default function ShopMap({ onFail }) {
  const box = useRef(null);
  const mapRef = useRef(null);
  const [ready, setReady] = useState(false);
  const s = useShopMap();
  const speed = useRef(SPEED.idle);
  const shopMarker = useRef(null);
  const comps = useRef([]);
  const timers = useRef([]);
  const frames = useRef([]);
  const shopAt = useRef(0);
  const prev = useRef({ shopKey: null, nearbyKey: null });

  useEffect(() => {
    let map;
    try {
      map = new maplibregl.Map({
        container: box.current, style: STYLE, ...HOME, interactive: false, attributionControl: { compact: true }, fadeDuration: 0,
        // dev only: keep the frame so headless screenshots can capture the map
        ...(import.meta.env.DEV && { canvasContextAttributes: { preserveDrawingBuffer: true } }),
      });
    } catch (e) {
      onFail?.(e); // no WebGL
      return undefined;
    }
    mapRef.current = map;
    if (import.meta.env.DEV) window.__shopMap = map;
    const failTimer = setTimeout(() => { if (!map.loaded()) onFail?.(new Error("map tiles didn't load")); }, 15000);
    map.on("load", () => {
      clearTimeout(failTimer);
      // Flat and calm, in the app's colours, so the pins carry the story
      for (const l of map.getStyle().layers || []) {
        try {
          if (l.type === "fill-extrusion") map.setLayoutProperty(l.id, "visibility", "none");
          if (l.type === "symbol" && /poi|transit|aeroway|airport|rail|ferry|shield/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
          if (l.id === "background") map.setPaintProperty(l.id, "background-color", "#f4eee4");
          if (l.id === "water") map.setPaintProperty(l.id, "fill-color", "#c3d3d9");
          if (/^park$|landcover_grass|landcover_wood/.test(l.id) && l.type === "fill") map.setPaintProperty(l.id, "fill-color", "#dbe3c9");
          if (l.id === "building") map.setPaintProperty(l.id, "fill-color", "#ebe1d0");
          if (l.type === "line" && /^(road|bridge|tunnel)_/.test(l.id) && !/rail|path|pier|area/.test(l.id)) {
            map.setPaintProperty(l.id, "line-color", /casing/.test(l.id) ? "#dfd2bc" : "#fffaf1");
          }
        } catch { /* layer differs in this style version */ }
      }
      map.addSource("radius", { type: "geojson", data: EMPTY_FC });
      map.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": "#8a1c36", "fill-opacity": 0.08 } });
      map.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": "#8a1c36", "line-width": 2.5, "line-dasharray": [2, 1.5] } });
      setReady(true);
    });
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(box.current);
    return () => {
      clearTimeout(failTimer);
      timers.current.forEach(clearTimeout);
      frames.current.forEach(cancelAnimationFrame);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Slow turn (skipped while a zoom is running, and for people who ask for less motion)
  useEffect(() => {
    if (!ready || reduced()) return undefined;
    let raf, last = performance.now();
    const tick = (t) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      const map = mapRef.current;
      if (map && !map.isEasing()) map.setBearing(map.getBearing() + speed.current * dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const p = prev.current;
    const instant = s.restored || reduced();
    const shopKey = s.shop ? `${s.shop.lat},${s.shop.lon}` : null;
    const nearbyKey = s.nearby && shopKey ? `${shopKey}:${s.nearby.shops?.length}` : null;

    const clear = () => {
      timers.current.forEach(clearTimeout);
      frames.current.forEach(cancelAnimationFrame);
      timers.current = []; frames.current = [];
      comps.current.forEach((m) => m.remove());
      comps.current = [];
      map.getSource("radius")?.setData(EMPTY_FC);
    };

    if (shopKey !== p.shopKey) {
      clear();
      shopMarker.current?.remove();
      shopMarker.current = null;
      if (s.shop) {
        const node = el("div", "cm-shop");
        node.append(el("span", "cm-shop-pulse"), el("span", "cm-shop-dot"), el("span", "cm-shop-label", s.shop.name || "Your shop"));
        shopMarker.current = new maplibregl.Marker({ element: node, anchor: "center" }).setLngLat([s.shop.lon, s.shop.lat]).addTo(map);
        speed.current = SPEED.shop;
        if (!(s.restored && s.nearby)) {
          map.flyTo({ center: [s.shop.lon, s.shop.lat], zoom: 16.8, bearing: map.getBearing() - 30, duration: instant ? 0 : ZOOM_IN_MS, curve: 1.5, essential: true });
          shopAt.current = performance.now() + (instant ? 0 : ZOOM_IN_MS);
        }
      } else {
        speed.current = SPEED.idle;
        map.flyTo({ ...HOME, bearing: map.getBearing(), duration: instant ? 0 : 2500, essential: true });
      }
    } else if (s.shop && shopMarker.current) {
      const label = shopMarker.current.getElement().querySelector(".cm-shop-label");
      if (label) label.textContent = s.shop.name || "Your shop";
    }

    if (nearbyKey && nearbyKey !== p.nearbyKey) {
      const { lat, lon } = s.shop;
      const radius = s.nearby.radius_mi || 0.5;
      const shops = [...(s.nearby.shops || [])].sort((a, b) => a.dist_mi - b.dist_mi);
      const drop = (c) => {
        const node = el("button", `cm-comp${c.insight ? " cm-comp-known" : ""}`);
        node.type = "button";
        node.setAttribute("aria-label", `${c.name}, ${c.dist_mi} miles away`);
        node.append(el("span", "cm-comp-dot"), el("span", "cm-comp-label", c.name));
        const marker = new maplibregl.Marker({ element: node, anchor: "center" }).setLngLat([c.lon, c.lat])
          .setPopup(new maplibregl.Popup({ offset: 12, closeButton: false, maxWidth: "260px" }).setDOMContent(popupFor(c))).addTo(map);
        // the map is non-interactive, so open popups ourselves
        node.addEventListener("click", (e) => {
          e.stopPropagation();
          comps.current.forEach((m) => { if (m !== marker && m.getPopup()?.isOpen()) m.togglePopup(); });
          marker.togglePopup();
        });
        comps.current.push(marker);
      };
      const finish = () => { speed.current = SPEED.nearby; setMap({ done: true }); };
      const target = zoomFor(map, lat, radius);

      if (instant) {
        map.jumpTo({ center: [lon, lat], zoom: target });
        map.getSource("radius")?.setData(circle([lon, lat], radius));
        shops.forEach(drop);
        speed.current = SPEED.nearby;
        if (!s.done) finish();
      } else {
        const wait = Math.max(0, shopAt.current + LINGER_MS - performance.now());
        timers.current.push(setTimeout(() => {
          map.easeTo({ center: [lon, lat], zoom: target, bearing: map.getBearing() - 20, duration: ZOOM_OUT_MS, easing: easeInOut, essential: true });
          // The ring grows with the zoom; each shop drops in as the ring reaches it
          const t0 = performance.now();
          let next = 0;
          const grow = (t) => {
            const k = Math.min(1, (t - t0) / ZOOM_OUT_MS);
            const r = radius * easeInOut(k);
            map.getSource("radius")?.setData(circle([lon, lat], Math.max(0.01, r)));
            while (next < shops.length && shops[next].dist_mi <= r) drop(shops[next++]);
            if (k < 1) frames.current.push(requestAnimationFrame(grow));
            else { while (next < shops.length) drop(shops[next++]); finish(); }
          };
          frames.current.push(requestAnimationFrame(grow));
        }, wait));
      }
    }
    prev.current = { shopKey, nearbyKey };
  }, [ready, s.shop, s.nearby, s.restored]);

  return (
    // MapLibre sets position: relative on its container, so the container fills a positioned wrapper
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" role="region" aria-label="Map of your shop and the wine shops around it" />
    </div>
  );
}
