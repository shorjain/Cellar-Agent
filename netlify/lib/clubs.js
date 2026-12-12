import { store } from "./store.js";

export const clubKey = (h) => String(h || "").trim().replace(/^@/, "").toLowerCase();
export const getClub = (h) => store("clubs").get(clubKey(h));
export async function saveClub(c) {
  const rec = { ...c, handle: clubKey(c.handle), updatedAt: new Date().toISOString() };
  await store("clubs").set(rec.handle, rec);
  return rec;
}
export const publicClub = (c) => c && ({ handle: c.handle, name: c.name, school: c.school, verified: !!c.verified, plan: c.plan || "free", code: c.code, demo: !!c.demo });
