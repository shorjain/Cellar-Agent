// "Run agent now": plays the agent's String browsing as a live feed of events.
// Default: replays the cached String run (no credits used). Open the page with ?live=1 to stream a
// real String run from /.netlify/functions/string-progress?live=1 (uses STRING_API_KEY if set).
import { useCallback, useEffect, useRef, useState } from "react";
import { cellar } from "./cellar.js";

export const wantsLive = () => new URLSearchParams(location.search).has("live");
const REPLAY_EVENTS = 60;
const REPLAY_MS = 260;

/** Evenly sample a long run so the replay covers search, stealth browser and fetch steps. */
function sampleRun(events) {
  const steps = events.filter((e) => !["start", "done"].includes(e.status));
  if (steps.length <= REPLAY_EVENTS) return steps;
  const every = steps.length / REPLAY_EVENTS;
  return Array.from({ length: REPLAY_EVENTS }, (_, i) => steps[Math.floor(i * every)]);
}

export function summarize(events) {
  const found = events.filter((e) => e.status === "found");
  return {
    sites: new Set(events.map((e) => e.site).filter(Boolean)).size,
    items: new Set(events.map((e) => e.item).filter(Boolean)).size,
    prices: found.filter((e) => e.price != null).length,
  };
}

export function useAgentRun() {
  const [last, setLast] = useState(null); // the stored run (for "last run" summary)
  const [events, setEvents] = useState([]);
  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState(null); // "replay" | "live"
  const stop = useRef(() => {});

  useEffect(() => {
    cellar.stringProgress(0).then(setLast);
    return () => stop.current();
  }, []);

  const run = useCallback(async () => {
    stop.current();
    setEvents([]);
    setRunning(true);
    const push = (e) => setEvents((list) => [{ ...e, key: `${e.seq}-${list.length}` }, ...list]);

    if (wantsLive() && "EventSource" in window) {
      setMode("live");
      const es = new EventSource("/.netlify/functions/string-progress?live=1");
      const end = () => { es.close(); setRunning(false); };
      es.onmessage = (m) => {
        const e = JSON.parse(m.data);
        if (e.status === "done") return end();
        if (e.status !== "start") push(e);
      };
      es.onerror = end;
      stop.current = end;
      return;
    }

    setMode("replay");
    const data = last || (await cellar.stringProgress(0));
    const steps = sampleRun(data.events || []);
    let i = 0, cancelled = false;
    const tick = () => {
      if (cancelled) return;
      if (i >= steps.length) return setRunning(false);
      push(steps[i++]);
      timer = setTimeout(tick, REPLAY_MS);
    };
    let timer = setTimeout(tick, 300);
    stop.current = () => { cancelled = true; clearTimeout(timer); setRunning(false); };
  }, [last]);

  return { last, events, running, mode, run };
}

export const VIA = { string_search: "Search", string_browser: "Stealth browser", string_fetch: "Fetch" };
