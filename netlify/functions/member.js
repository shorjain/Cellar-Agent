import { json } from "../lib/store.js";
import { findMember, getStamps } from "../lib/members.js";

// Look up membership + loyalty by phone (or email).
export default async (req) => {
  const u = new URL(req.url);
  const phone = u.searchParams.get("phone") || "";
  const email = u.searchParams.get("email") || "";
  const m = await findMember({ phone, email });
  return json({ member: !!m, since: m?.since || null, loyalty: await getStamps(phone) });
};

export const config = { path: "/api/member" };
