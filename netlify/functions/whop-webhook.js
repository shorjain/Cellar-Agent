import { Webhook } from "standardwebhooks";
import { json, env, store } from "../lib/store.js";
import { getClub, saveClub } from "../lib/clubs.js";

// Whop signs with the literal bytes of the ws_ secret; standardwebhooks base64-decodes
// the key, so encode it first (same trick as @whop/sdk/helpers unwrapWebhook).
const hmacKey = (k) => btoa(String.fromCharCode(...new TextEncoder().encode(k)));

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const raw = await req.text();
  const headers = Object.fromEntries(req.headers.entries());
  const secret = env("WHOP_WEBHOOK_SECRET");

  let event;
  try {
    if (secret) event = new Webhook(hmacKey(secret)).verify(raw, headers);
    else if (env("ALLOW_UNSIGNED_WEBHOOKS") === "true") event = JSON.parse(raw);
    else return json({ error: "WHOP_WEBHOOK_SECRET not set" }, 500);
  } catch (e) {
    console.warn("[webhook] bad signature", e.message);
    return json({ error: "Invalid signature" }, 401);
  }

  const type = event.type || event.action;
  const d = event.data || {};
  const meta = d.metadata || d.checkout_configuration?.metadata || d.membership?.metadata || {};
  let handle = meta.handle || "";
  const checkoutId = d.checkout_configuration_id || d.checkout_configuration?.id;
  if (!handle && checkoutId) handle = (await store("pending").get(checkoutId))?.handle || "";

  await store("whop").set(`${Date.now()}-${event.id || Math.random().toString(36).slice(2)}`, {
    at: new Date().toISOString(), type, id: event.id, handle,
    amount: d.total ?? d.usd_total ?? d.final_amount ?? d.subtotal ?? null, status: d.status ?? null,
  });

  const club = handle && (await getClub(handle));
  if (club) {
    if (["payment.succeeded", "membership.activated", "membership.went_valid"].includes(type)) {
      await saveClub({ ...club, plan: "pro", planSource: "whop", planSince: new Date().toISOString(), whopMembershipId: d.membership?.id || d.membership_id || d.id });
    } else if (["membership.deactivated", "membership.went_invalid"].includes(type)) {
      await saveClub({ ...club, plan: "free" });
    }
  }
  return json({ ok: true });
};

export const config = { path: "/api/whop-webhook" };
