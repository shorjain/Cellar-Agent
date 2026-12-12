import { localDay } from "../../shared/pricing.js";
import business from "../../shared/business.config.js";
import { json, env, store, all, getState } from "../lib/store.js";
import { addStamps } from "../lib/members.js";

const STATUSES = ["new", "preparing", "ready", "picked_up", "cancelled"];

export default async (req) => {
  const pin = req.headers.get("x-vendor-pin");
  if (pin !== String(env("VENDOR_PIN", "1234"))) return json({ error: "Wrong PIN" }, 401);

  if (req.method === "GET") {
    const [orders, membersRaw, events, state] = await Promise.all([all("orders"), all("members"), all("events"), getState()]);
    orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    events.sort((a, b) => b.at.localeCompare(a.at));
    const members = Object.values(Object.fromEntries(membersRaw.map((m) => [m.phone || m.email, m])));
    const today = localDay();
    const todays = orders.filter((o) => o.day === today && o.status !== "cancelled");
    const stats = {
      ordersToday: todays.length,
      revenueToday: Math.round(todays.reduce((s, o) => s + o.pricing.total, 0) * 100) / 100,
      memberOrdersToday: todays.filter((o) => o.isMember).length,
      activeMembers: members.filter((m) => m.status === "active").length,
      repeatCustomers: Object.values(orders.reduce((a, o) => ((a[o.phone] = (a[o.phone] || 0) + 1), a), {})).filter((n) => n > 1).length,
    };
    return json({ orders: orders.slice(0, 200), members, events: events.slice(0, 50), state, stats });
  }

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  const st = await getState();

  if (b.action === "setStatus") {
    if (!STATUSES.includes(b.status)) return json({ error: "Bad status" }, 400);
    const s = store("orders");
    const o = await s.get(b.id);
    if (!o) return json({ error: "Not found" }, 404);
    const first = b.status === "picked_up" && !o.stamped;
    o.status = b.status;
    o[`${b.status}At`] = new Date().toISOString();
    if (first && business.loyalty.enabled) {
      o.stamped = true;
      await addStamps(o.phone, o.pricing.stamps, business.loyalty.stampsForReward);
    }
    await s.set(o.id, o);
    return json({ ok: true, order: o });
  }
  if (b.action === "toggleDeal") st.dealOverrides[b.id] = !!b.on;
  else if (b.action === "toggleSoldOut") st.soldOut[b.id] = !!b.on;
  else if (b.action === "setClosed") st.closed = !!b.on;
  else return json({ error: "Unknown action" }, 400);
  await store("biz").set("state", st);
  return json({ ok: true, state: st });
};

export const config = { path: "/api/vendor" };
