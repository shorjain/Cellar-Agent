// Background function (up to 15 min). Triggered by /api/scan and the cron.
import { runScan, log } from "../lib/scan.js";

export default async (req) => {
  const body = await req.json().catch(() => ({}));
  try { await runScan({ handles: body.handles }); }
  catch (e) { await log(`Scan failed: ${e.message}`, "warn"); }
};
