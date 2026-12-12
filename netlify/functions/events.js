import { json, store, all, env, sampleAnchor } from "../lib/store.js";
import { sampleEvents } from "../../shared/sample-events.js";
import { trust } from "../../shared/trust.js";

const R = 6371000;
function meters(a, b) {
  const toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function loadAll(includeSample) {
  const live = (await all("events")).filter((e) => new Date(e.end) > Date.now() - 2 * 3_600_000);
  const sample = includeSample ? sampleEvents(await sampleAnchor()) : [];
  const overrides = store("overrides");
  const out = [];
  for (const e of [...live, ...sample]) {
    const o = await overrides.get(e.id);
    const ev = o ? { ...e, checkins: { here: (e.checkins?.here || 0) + (o.here || 0), gone: (e.checkins?.gone || 0) + (o.gone || 0) }, leftovers: o.leftovers || e.leftovers } : e;
    out.push({ ...ev, trust: trust(ev) });
  }
  return { events: out.sort((a, b) => new Date(a.start) - new Date(b.start)), liveCount: live.length };
}

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const mode = url.searchParams.get("data") || env("DATA_MODE", "mixed"); // live | sample | mixed
    const { events, liveCount } = await loadAll(mode !== "live");
    const filtered = mode === "live" ? events.filter((e) => !e.sample) : events;
    const scan = store("scan");
    return json({ events: filtered, liveCount, mode, log: ((await scan.get("log")) || []).slice(-25), lastScan: await scan.get("last") });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const body = await req.json().catch(() => ({}));
  const { events } = await loadAll(true);
  const ev = events.find((e) => e.id === body.id);
  if (!ev) return json({ error: "Event not found" }, 404);
  const o = (await store("overrides").get(ev.id)) || { here: 0, gone: 0, by: {} };
  const who = String(body.device || "").slice(0, 40);

  if (body.action === "here" || body.action === "gone") {
    // Real events: you must be within 150 m of the room, during the event.
    if (!ev.sample) {
      if (typeof body.lat !== "number") return json({ error: "Turn on location to check in" }, 400);
      const d = meters({ lat: body.lat, lng: body.lng }, ev.place);
      if (d > 150) return json({ error: `You're ${Math.round(d)} m away. Check-ins count within 150 m of the room.` }, 400);
      const now = Date.now();
      if (now < new Date(ev.start) - 15 * 60_000 || now > new Date(ev.end).getTime() + 60 * 60_000) return json({ error: "Check-ins open 15 min before the event" }, 400);
    }
    if (who && o.by[who]) return json({ error: "You already checked in here" }, 409);
    o[body.action] = (o[body.action] || 0) + 1;
    if (who) o.by[who] = body.action;
  } else if (body.action === "leftovers") {
    const club = await store("clubs").get(String(ev.org.handle).toLowerCase());
    const ok = ev.sample || (club?.token && club.token === body.token && club.plan === "pro");
    if (!ok) return json({ error: "Only the club's Crumbs for Clubs account can post leftovers" }, 403);
    const mins = Math.min(60, Math.max(5, Number(body.mins) || 20));
    o.leftovers = { at: new Date().toISOString(), note: String(body.note || "Leftovers up for grabs").slice(0, 120), until: new Date(Date.now() + mins * 60_000).toISOString() };
  } else return json({ error: "Unknown action" }, 400);

  await store("overrides").set(ev.id, o);
  const fresh = (await loadAll(true)).events.find((e) => e.id === ev.id);
  return json({ event: fresh });
};

export const config = { path: "/api/events" };
