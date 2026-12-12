import business from "../../shared/business.config.js";
import { isOpenNow, dealIsLive, pickupSlots, localDay } from "../../shared/pricing.js";
import { json, getState, all } from "../lib/store.js";

// Public live state: open/closed, which deals are live, sold-out items, pickup slots with room.
export default async () => {
  const st = await getState();
  const now = new Date();
  const today = localDay(now);
  const orders = (await all("orders")).filter((o) => o.day === today && o.status !== "cancelled");
  const perSlot = {};
  for (const o of orders) perSlot[o.pickupTime] = (perSlot[o.pickupTime] || 0) + 1;
  const slots = pickupSlots(now).map((t) => ({ time: t, full: (perSlot[t] || 0) >= business.pickup.maxOrdersPerSlot }));
  return json({
    open: isOpenNow(now, st.closed),
    liveDeals: business.deals.filter((d) => dealIsLive(d, now, st.dealOverrides)).map((d) => d.id),
    soldOut: st.soldOut,
    slots,
    queue: orders.filter((o) => o.status === "new" || o.status === "preparing").length,
  });
};

export const config = { path: "/api/state" };
