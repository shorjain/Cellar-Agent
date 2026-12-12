import { store } from "./store.js";
import { normalizePhone } from "../../shared/pricing.js";

// Members are stored under phone (preferred) and email so either can be used to look up.
export async function findMember({ phone, email }) {
  const s = store("members");
  const p = normalizePhone(phone);
  const m = (p && (await s.get(`phone:${p}`))) || (email && (await s.get(`email:${String(email).toLowerCase()}`)));
  return m && m.status === "active" ? m : null;
}

export async function saveMember(m) {
  const s = store("members");
  const p = normalizePhone(m.phone);
  const e = m.email ? String(m.email).toLowerCase() : "";
  const rec = { ...m, phone: p, email: e, updatedAt: new Date().toISOString() };
  if (p) await s.set(`phone:${p}`, rec);
  if (e) await s.set(`email:${e}`, rec);
  return rec;
}

export async function getStamps(phone) {
  const p = normalizePhone(phone);
  if (!p) return { stamps: 0, rewardsEarned: 0 };
  return (await store("loyalty").get(p)) || { stamps: 0, rewardsEarned: 0 };
}

export async function addStamps(phone, n, perReward) {
  const p = normalizePhone(phone);
  if (!p || !n) return null;
  const cur = await getStamps(p);
  let stamps = cur.stamps + n;
  let rewardsEarned = cur.rewardsEarned;
  let rewardsAvailable = cur.rewardsAvailable || 0;
  while (stamps >= perReward) { stamps -= perReward; rewardsEarned++; rewardsAvailable++; }
  const rec = { stamps, rewardsEarned, rewardsAvailable };
  await store("loyalty").set(p, rec);
  return rec;
}
