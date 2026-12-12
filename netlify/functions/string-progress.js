// GET /.netlify/functions/string-progress?since=<seq> -> { sample, running, mode:"cache"|"live", events:[{seq,ts,site,item,price,status}] }
// Poll every ~1s with since=<last seq>. STUB (eng1/scaffold): replays /data/string_progress.json.
import data from "../../data/string_progress.json" with { type: "json" };
import { json } from "../../shared/http.js";
export default async (req) => {
  const since = Number(new URL(req.url).searchParams.get("since") || 0);
  return json({ ...data, events: data.events.filter((e) => e.seq > since) });
};
