import business from "../../shared/business.config.js";
import { normalizePhone } from "../../shared/pricing.js";
import { json, env, store } from "../lib/store.js";
import { saveMember } from "../lib/members.js";

// Creates a Whop checkout for the membership and returns its URL.
// With no Whop keys set it runs in DEMO mode: the member is activated directly,
// so the rest of the app still works end to end.
export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => ({}));
  const phone = normalizePhone(body.phone);
  const email = String(body.email || "").trim();
  if (phone.length !== 10) return json({ error: "Add your 10-digit phone so we can link the membership to your orders" }, 400);

  const origin = new URL(req.url).origin;
  const apiKey = env("WHOP_API_KEY");
  const planId = env("WHOP_PLAN_ID");
  const apiBase = env("WHOP_API_BASE", "https://sandbox-api.whop.com/api/v1");

  if (!apiKey || !planId) {
    const m = await saveMember({ phone, email, status: "active", since: new Date().toISOString(), source: "demo" });
    await store("events").set(`${Date.now()}-demo`, { at: new Date().toISOString(), type: "demo.membership.activated", phone: m.phone, email: m.email });
    return json({ url: `/?joined=1&demo=1`, demo: true });
  }

  const payload = {
    variant_id: planId,
    metadata: { phone, email, business: business.slug },
    redirect_url: `${origin}/?joined=1`,
  };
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
  // Remember who started checkout, so the webhook can match even if metadata is missing.
  await store("pending").set(data.id, { phone, email, at: new Date().toISOString() });
  return json({ url: data.purchase_url, checkoutId: data.id });
};

export const config = { path: "/api/checkout" };
