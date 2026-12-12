// Progress log for String scrapes. Every event is printed and written to data/string_progress.json,
// which GET /.netlify/functions/string-progress serves to ENG2's live panel (poll with ?since=<seq>).
// Event: {seq, ts, site, item, price?, status: "start"|"visiting"|"found"|"blocked"|"error"|"done", via?, note?}
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";

const FILE = new URL("../../data/string_progress.json", import.meta.url);

export function createProgress({ mode = "live", run = "scrape" } = {}) {
  let state = { sample: false, running: true, mode, run, started_at: new Date().toISOString(), events: [] };
  // STRING_PROGRESS_APPEND=1: continue the existing log (scrape-all runs prices then trends into one feed)
  if (process.env.STRING_PROGRESS_APPEND) {
    try { const prev = JSON.parse(readFileSync(FILE, "utf8")); state = { ...prev, running: true, run: `${prev.run}+${run}`, events: prev.events }; } catch {}
  }
  let seq = state.events.at(-1)?.seq || 0, pending = null;
  const flush = () => writeFile(FILE, JSON.stringify(state, null, 1) + "\n");
  const schedule = () => { pending ??= setTimeout(async () => { pending = null; await flush(); }, 250); };
  return {
    emit(ev) {
      const e = { seq: ++seq, ts: new Date().toISOString(), ...ev };
      state.events.push(e);
      const price = e.price != null ? ` $${e.price}` : "";
      console.log(`[${e.status}] ${e.site || ""} ${e.item || ""}${price}${e.note ? " (" + e.note + ")" : ""}`);
      schedule();
      return e;
    },
    async done(note) {
      clearTimeout(pending);
      pending = null;
      this.emit({ status: "done", site: "", item: run, note });
      state.running = false;
      state.finished_at = new Date().toISOString();
      await flush();
    },
  };
}
