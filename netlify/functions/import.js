import { json, env, store } from "../lib/store.js";
import { log } from "../lib/scan.js";

// Receives events found by a scan running on someone's laptop (see PUSH_URL in scan.js).
export default async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const key = env("IMPORT_KEY");
  if (!key || req.headers.get("x-import-key") !== key) return json({ error: "Unauthorized" }, 401);
  const { events = [] } = await req.json().catch(() => ({}));
  let n = 0;
  for (const e of events.slice(0, 200)) {
    if (!e?.id || !e.place?.lat || !e.start) continue;
    await store("events").set(String(e.id).slice(0, 80), { ...e, sample: false, importedAt: new Date().toISOString() });
    n++;
  }
  await log(`Received ${n} event${n === 1 ? "" : "s"} from a local scan`, "found");
  return json({ ok: true, imported: n });
};

export const config = { path: "/api/import" };
