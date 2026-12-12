import { json, env, all, sampleAnchor } from "../lib/store.js";
import { getClub, saveClub, clubKey, publicClub } from "../lib/clubs.js";
import { instagramProfile } from "../lib/string.js";
import { sampleEvents } from "../../shared/sample-events.js";

const code = () => "CRUMBS-" + Math.random().toString(36).slice(2, 6).toUpperCase();
const token = () => crypto.randomUUID();

export default async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const c = await getClub(url.searchParams.get("handle"));
    if (!c || c.token !== url.searchParams.get("token")) return json({ error: "Not found" }, 404);
    const evs = [...(await all("events")), ...sampleEvents(await sampleAnchor())].filter((e) => clubKey(e.org.handle) === c.handle);
    return json({ club: publicClub(c), events: evs.map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.end, place: e.place.name })) });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  const handle = clubKey(b.handle);
  if (!/^[a-z0-9._]{2,30}$/.test(handle)) return json({ error: "That doesn't look like an Instagram handle" }, 400);

  if (b.action === "claim") {
    const existing = await getClub(handle);
    if (existing?.verified) return json({ error: "This account is already claimed. Ask its owner to add you." }, 409);
    const c = await saveClub({ handle, name: String(b.name || "").slice(0, 60) || `@${handle}`, school: b.school || null, code: existing?.code || code(), token: token(), verified: false, plan: "free", claimedAt: new Date().toISOString() });
    return json({ club: publicClub(c), token: c.token });
  }

  const c = await getClub(handle);
  if (!c || c.token !== b.token) return json({ error: "Claim the account first" }, 403);

  if (b.action === "verify") {
    // Ownership proof: the code has to appear in the account's Instagram bio. String reads the profile.
    if (!env("STRING_API_KEY")) {
      const v = await saveClub({ ...c, verified: true, demo: true, verifiedAt: new Date().toISOString() });
      return json({ club: publicClub(v), note: "Demo mode: STRING_API_KEY not set, so the bio check was skipped." });
    }
    let profile;
    try { profile = await instagramProfile(handle); } catch (e) { return json({ error: `Couldn't read @${handle}: ${e.message}` }, 502); }
    if (!JSON.stringify(profile).toUpperCase().includes(c.code)) return json({ error: `We didn't find ${c.code} in @${handle}'s bio yet. Instagram can take a minute to update.` }, 400);
    const v = await saveClub({ ...c, verified: true, verifiedAt: new Date().toISOString() });
    return json({ club: publicClub(v) });
  }
  return json({ error: "Unknown action" }, 400);
};

export const config = { path: "/api/clubs" };
