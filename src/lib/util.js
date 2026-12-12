export const api = async (path, opts = {}) => {
  const r = await fetch(path, { ...opts, headers: { "content-type": "application/json", ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
};

export const WSP = { lat: 40.73082, lng: -73.99733 }; // Washington Square Park

export function meters(a, b) {
  const toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// NYC walking: ~80 m/min. Past ~35 min we say subway.
export function travel(from, to) {
  const m = meters(from, to);
  const walk = Math.max(1, Math.round((m * 1.25) / 80)); // 1.25 = grid detour
  if (walk <= 35) return { mins: walk, mode: "walk", label: `${walk} min walk` };
  const train = Math.round(8 + m / 500);
  return { mins: train, mode: "train", label: `~${train} min by train` };
}

export const fmtTime = (d) => new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(" ", "").toLowerCase();
export const fmtRange = (a, b) => `${fmtTime(a)}–${fmtTime(b)}`;

export function phase(ev, now = Date.now()) {
  const s = new Date(ev.start).getTime(), e = new Date(ev.end).getTime();
  if (now >= e) return "over";
  if (now >= s) return "now";
  if (s - now < 30 * 60_000) return "soon";
  return "later";
}

export function clock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function ago(d) {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export const deviceId = () => {
  let id = localStorage.getItem("crumbs.device");
  if (!id) { id = crypto.randomUUID().slice(0, 12); localStorage.setItem("crumbs.device", id); }
  return id;
};

export function useLocal(key, init) {
  // tiny localStorage-backed state, used via React's useState in components
  const read = () => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : init; } catch { return init; } };
  const write = (v) => localStorage.setItem(key, JSON.stringify(v));
  return [read, write];
}
