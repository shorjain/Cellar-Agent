import { json, env, store } from "../lib/store.js";
import { log } from "../lib/scan.js";

// Kick off a scan. Anyone can ask, but at most once every 2 minutes.
export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const s = store("scan");
  const last = (await s.get("requested")) || 0;
  if (Date.now() - last < 120_000) return json({ ok: true, queued: false, note: "A scan just ran" });
  await s.set("requested", Date.now());
  const canRead = env("ANTHROPIC_API_KEY") || env("EXTRACTOR") === "claude-login";
  if (!env("STRING_API_KEY") || !canRead) {
    await log("Live scan needs STRING_API_KEY plus ANTHROPIC_API_KEY (or EXTRACTOR=claude-login locally). Showing sample data.", "warn");
    return json({ ok: false, note: "Keys missing" });
  }
  await log("Scan requested");
  const origin = new URL(req.url).origin;
  await fetch(`${origin}/.netlify/functions/scan-background`, { method: "POST", body: "{}" }).catch(() => {});
  return json({ ok: true, queued: true });
};

export const config = { path: "/api/scan" };
