// The pipeline: String pulls new Instagram posts -> Claude reads each flyer ->
// we place it on a campus building, cross-check the campus calendar, score trust,
// and save the event. Every step is written to a log the UI shows live.
import { store, env } from "./store.js";
import { instagramPosts, instagramProfile, fetchPage } from "./string.js";
import { extractFlyer, nyToISO } from "./extract.js";
import { matchBuilding } from "../../shared/campus.js";
import { ORGS, PORTALS } from "../../shared/orgs.js";

const LOG_MAX = 80;

export async function log(line, kind = "info") {
  const s = store("scan");
  const cur = (await s.get("log")) || [];
  cur.push({ at: new Date().toISOString(), kind, line });
  await s.set("log", cur.slice(-LOG_MAX));
}

export async function watchlist() {
  const extra = String(env("SCAN_HANDLES", "")).split(",").map((h) => h.trim().replace(/^@/, "")).filter(Boolean);
  const clubs = await store("clubs").keys();
  const map = new Map();
  for (const o of ORGS) map.set(o.handle.toLowerCase(), o);
  for (const h of [...extra, ...clubs]) if (!map.has(h.toLowerCase())) map.set(h.toLowerCase(), { handle: h, official: false });
  return [...map.values()];
}

const words = (s) => String(s).toLowerCase().match(/[a-z0-9]{4,}/g) || [];

async function portalText(school) {
  const s = store("scan");
  const key = `portal:${school}`;
  const cached = await s.get(key);
  if (cached && Date.now() - cached.t < 30 * 60_000) return cached.text;
  const urls = PORTALS.filter((p) => p.school === school);
  let text = "";
  for (const p of urls) {
    try { text += "\n" + (await fetchPage(p.url, { js: true })); } catch (e) { await log(`portal ${p.url}: ${e.message}`, "warn"); }
  }
  await s.set(key, { t: Date.now(), text });
  return text;
}

export async function runScan({ handles } = {}) {
  const s = store("scan");
  if ((await s.get("running"))?.until > Date.now()) return { skipped: "already running" };
  await s.set("running", { until: Date.now() + 10 * 60_000 });
  const found = [];
  try {
    const list = handles?.length ? handles.map((h) => ({ handle: h })) : await watchlist();
    if (!list.length) { await log("Watchlist is empty. Add handles in shared/orgs.js or SCAN_HANDLES.", "warn"); return { found }; }
    await log(`Scanning ${list.length} Instagram account${list.length > 1 ? "s" : ""} with String`);
    const seenStore = store("seen");
    for (const org of list) {
      let posts;
      try { posts = await instagramPosts(org.handle, 1); }
      catch (e) { await log(`@${org.handle}: ${e.message}`, "warn"); continue; }
      const club = await store("clubs").get(org.handle.toLowerCase());
      const fresh = [];
      for (const p of posts) {
        if (!p.code || (await seenStore.get(p.code))) continue;
        if (p.takenAt && Date.now() - new Date(p.takenAt) > 10 * 86_400_000) continue; // older than 10 days
        fresh.push(p);
      }
      await log(`@${org.handle}: ${posts.length} posts, ${fresh.length} new`);
      for (const p of fresh) {
        await seenStore.set(p.code, { at: new Date().toISOString(), imageKey: p.imageUrl?.split("?")[0]?.split("/").pop() });
        let x;
        try { x = await extractFlyer({ imageUrl: p.imageUrl, caption: p.caption, postedAt: p.takenAt, handle: org.handle }); }
        catch (e) { await log(`Claude couldn't read ${p.code}: ${e.message}`, "warn"); continue; }
        if (!x?.is_free_food_event) { await log(`@${org.handle}/${p.code}: no free food, skipped`); continue; }

        const b = matchBuilding(x.location_text);
        if (!b) { await log(`"${x.title}": couldn't place "${x.location_text}" on the map`, "warn"); continue; }
        const start = nyToISO(x.date, x.start_time) || p.takenAt;
        const end = x.end_time ? nyToISO(x.date, x.end_time) : new Date(new Date(start).getTime() + 90 * 60_000).toISOString();
        const datePassed = p.takenAt && new Date(end) < new Date(p.takenAt);

        let portalMatch = false;
        const school = b.school;
        const ptext = await portalText(school);
        if (ptext) {
          const tw = words(x.title);
          const hits = tw.filter((w) => ptext.toLowerCase().includes(w)).length;
          portalMatch = tw.length > 0 && hits / tw.length >= 0.6;
        }

        let profileSmall = false;
        try {
          const prof = await instagramProfile(org.handle);
          const followers = Number(prof?.followerCount ?? prof?.followers ?? prof?.edge_followed_by?.count ?? NaN);
          profileSmall = Number.isFinite(followers) && followers < 50;
        } catch { /* profile is optional */ }

        const ev = {
          id: `ig_${p.code}`,
          sample: false,
          title: x.title,
          org: { name: club?.name || org.name || `@${org.handle}`, handle: org.handle, school: org.school || school },
          food: { kind: x.food_kind, items: x.food_items, tags: x.dietary_tags },
          start, end,
          place: { building: b.id, name: b.name, room: x.location_text, lat: b.lat, lng: b.lng, school },
          access: { kind: x.access_kind, schools: x.schools, note: x.access_note, rsvpUrl: x.rsvp_url },
          signals: {
            owner_verified: club?.verified ? 1 : 0,
            known_org: org.official ? 1 : 0,
            portal_match: portalMatch ? 1 : 0,
            known_place: 1,
            caption_agrees: x.caption_agrees ? 1 : 0,
            fresh: !datePassed && new Date(end) > Date.now() ? 1 : 0,
          },
          flags: { date_passed: datePassed ? 1 : 0, asks_payment: x.asks_payment ? 1 : 0, new_account: profileSmall ? 1 : 0 },
          checkins: { here: 0, gone: 0 },
          leftovers: null,
          source: { type: "instagram", handle: org.handle, url: p.url, imageUrl: p.imageUrl, caption: p.caption, postedAt: p.takenAt },
          scannedAt: new Date().toISOString(),
        };
        await store("events").set(ev.id, ev);
        found.push(ev.id);
        await log(`Found: ${x.title} at ${b.name}${portalMatch ? ", confirmed on campus calendar" : ""}`, "found");
      }
    }
    await log(`Scan done. ${found.length} new event${found.length === 1 ? "" : "s"}.`, "done");
    await pushToSite(found);
    await s.set("last", { at: new Date().toISOString(), found: found.length });
    return { found };
  } finally {
    await s.set("running", { until: 0 });
  }
}

// Local scans (e.g. with EXTRACTOR=claude-login) can send their events to the
// deployed site: set PUSH_URL=https://<site>.netlify.app and the same IMPORT_KEY on both.
async function pushToSite(ids) {
  const url = env("PUSH_URL"), key = env("IMPORT_KEY");
  if (!url || !key || !ids.length) return;
  const events = (await Promise.all(ids.map((id) => store("events").get(id)))).filter(Boolean);
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/api/import`, { method: "POST", headers: { "content-type": "application/json", "x-import-key": key }, body: JSON.stringify({ events, log: `Imported ${events.length} from a local scan` }) });
    await log(r.ok ? `Sent ${events.length} event${events.length === 1 ? "" : "s"} to ${new URL(url).host}` : `Push to ${url} failed (${r.status})`, r.ok ? "done" : "warn");
  } catch (e) { await log(`Push failed: ${e.message}`, "warn"); }
}
