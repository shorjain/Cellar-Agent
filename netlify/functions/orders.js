import business from "../../shared/business.config.js";
import { priceOrder, isOpenNow, pickupSlots, normalizePhone, localDay } from "../../shared/pricing.js";
import { json, store, getState, all } from "../lib/store.js";
import { findMember, getStamps } from "../lib/members.js";

const code = () => Array.from({ length: 4 }, () => "ACDEFGHJKMNPQRTWXY34679"[Math.floor(Math.random() * 23)]).join("");

const publicView = (o) => ({
  id: o.id, status: o.status, name: o.name, pickupTime: o.pickupTime, items: o.pricing.lines,
  discounts: o.pricing.discounts, total: o.pricing.total, isMember: o.isMember, createdAt: o.createdAt,
});

export default async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const id = (url.searchParams.get("id") || "").toUpperCase();
    const o = id && (await store("orders").get(id));
    if (!o) return json({ error: "Order not found" }, 404);
    const loyalty = await getStamps(o.phone);
    return json({ order: publicView(o), loyalty });
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad JSON" }, 400); }
  const name = String(body.name || "").trim().slice(0, 40);
  const phone = normalizePhone(body.phone);
  const email = String(body.email || "").trim().slice(0, 120);
  const note = String(body.note || "").trim().slice(0, 200);
  const pickupTime = String(body.pickupTime || "");

  if (!name) return json({ error: "Please add your name" }, 400);
  if (phone.length !== 10) return json({ error: "Please add a 10-digit phone number" }, 400);

  const st = await getState();
  const now = new Date();
  if (!isOpenNow(now, st.closed)) return json({ error: `${business.name} is closed right now` }, 409);
  if (!pickupSlots(now).includes(pickupTime)) return json({ error: "Pick a valid pickup time" }, 400);

  const today = localDay(now);
  const inSlot = (await all("orders")).filter((o) => o.day === today && o.pickupTime === pickupTime && o.status !== "cancelled").length;
  if (inSlot >= business.pickup.maxOrdersPerSlot) return json({ error: "That pickup time just filled up, pick another" }, 409);

  const member = await findMember({ phone, email });
  const pricing = priceOrder(body.items, { date: now, isMember: !!member, dealOverrides: st.dealOverrides, soldOut: st.soldOut });
  if (!pricing.lines.length) return json({ error: "Your order is empty" }, 400);
  if (pricing.errors.length) return json({ error: pricing.errors.join(", ") }, 409);

  const s = store("orders");
  let id = code();
  while (await s.get(id)) id = code();
  const order = {
    id, day: today, status: "new", name, phone, email, note, pickupTime, pricing,
    isMember: !!member, createdAt: now.toISOString(), source: body.source || "web",
  };
  await s.set(id, order);
  return json({ order: publicView(order) }, 201);
};

export const config = { path: "/api/orders" };
