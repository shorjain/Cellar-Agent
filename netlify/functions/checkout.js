import { json, env, store } from "../lib/store.js";
import { getClub, saveClub } from "../lib/clubs.js";

// "Crumbs for Clubs" subscription through Whop. With no Whop keys it runs in
// demo mode: the plan is switched on directly so the flow still works end to end.
export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  const c = await getClub(b.handle);
  if (!c || c.token !== b.token) return json({ error: "Claim your club first" }, 403);
  if (!c.verified) return json({ error: "Verify your Instagram first" }, 400);

  const origin = new URL(req.url).origin;
  const apiKey = env("WHOP_API_KEY");
  const planId = env("WHOP_PLAN_ID");
  const apiBase = env("WHOP_API_BASE", "https://sandbox-api.whop.com/api/v1");

  if (!apiKey || !planId) {
    await saveClub({ ...c, plan: "pro", planSource: "demo", planSince: new Date().toISOString() });
    await store("whop").set(`${Date.now()}-demo`, { at: new Date().toISOString(), type: "demo.membership.activated", handle: c.handle });
    return json({ url: `/clubs?joined=1&demo=1`, demo: true });
  }

  const payload = { variant_id: planId, metadata: { handle: c.handle }, redirect_url: `${origin}/clubs?joined=1` };
  const companyId = env("WHOP_COMPANY_ID");
  if (companyId) payload.account_id = companyId;
  const r = await fetch(`${apiBase}/checkout_configurations`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.purchase_url) {
    console.error("[checkout] Whop error", r.status, data);
    return json({ error: "Could not start checkout", detail: data?.error?.message || data?.message || r.status }, 502);
  }
  await store("pending").set(data.id, { handle: c.handle, at: new Date().toISOString() });
  return json({ url: data.purchase_url, checkoutId: data.id });
};

export const config = { path: "/api/checkout" };
