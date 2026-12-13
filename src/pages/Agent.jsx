// Agent tab: watch the agent browse supplier/competitor sites (via String), what competitors are
// doing, and the trends it picked up.
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { useAgentRun, summarize, wantsLive, VIA } from "../lib/agentRun.js";
import { usd } from "../lib/format.js";

const CATEGORY = {
  wine_red: "Red wine", wine_white: "White wine", rose: "Rosé", sparkling: "Sparkling",
  spirits: "Spirits", aperitif: "Aperitifs", beer: "Beer", other: "Other",
};
const time = (iso) => new Date(iso).toLocaleString("en-US", { hour: "numeric", minute: "2-digit", month: "short", day: "numeric", timeZone: "America/New_York" });
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

export default function Agent() {
  const agent = useAgentRun();
  const [comp, setComp] = useState(null);
  const [trends, setTrends] = useState([]);
  useEffect(() => {
    cellar.competitors().then(setComp);
    setTrends([...cellar.trends()].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 6));
  }, []);

  // Deep links from the chat (/activity#trends, #competitors): scroll once the section has rendered.
  useEffect(() => {
    const id = location.hash.slice(1);
    if (!id) return;
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(t);
  }, [comp, trends.length]);

  const lastStats = agent.last ? summarize(agent.last.events || []) : null;
  const liveStats = summarize(agent.events);
  const current = agent.events[0];

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-3xl text-wine-950">Agent</h1>
        <span className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-cream-50">Powered by String</span>
      </header>

      <section className="mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-sm">
        {agent.running ? (
          <>
            <div className="flex items-center gap-2 text-sm font-semibold text-wine-800">
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-wine-600 opacity-60" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-wine-700" />
              </span>
              Agent is working
            </div>
            <p className="mt-2 font-display text-2xl leading-tight text-wine-950">
              {current ? <>Checking <span className="text-wine-700">{current.site || "the web"}</span></> : "Starting up…"}
            </p>
            {current?.item && <p className="mt-1 truncate text-muted">{current.item}</p>}
          </>
        ) : (
          <>
            <div className="text-sm font-medium text-muted">
              {agent.events.length ? "Run finished" : agent.last?.finished_at ? `Last run ${time(agent.last.finished_at)}` : "Last run"}
            </div>
            {lastStats && !agent.events.length && (
              <p className="mt-1 font-display text-2xl leading-tight text-wine-950">
                {lastStats.items} items · {lastStats.prices} prices · {lastStats.sites} sites
              </p>
            )}
            {agent.events.length > 0 && (
              <p className="mt-1 font-display text-2xl leading-tight text-wine-950">
                {liveStats.prices} prices from {liveStats.sites} sites
              </p>
            )}
          </>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Stat label="Sites" value={agent.events.length ? liveStats.sites : lastStats?.sites} />
          <Stat label="Items" value={agent.events.length ? liveStats.items : lastStats?.items} />
          <Stat label="Prices" value={agent.events.length ? liveStats.prices : lastStats?.prices} />
        </div>

        <button onClick={agent.run} disabled={agent.running}
          className="mt-5 h-14 w-full rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 shadow-sm active:bg-wine-900 disabled:opacity-50">
          {agent.running ? "Working…" : "Run agent now"}
        </button>
        <p className="mt-2 text-center text-xs text-muted">
          {wantsLive() ? "Live String run" : "Replays the agent's last String run"}
        </p>
      </section>

      {agent.events.length > 0 && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {agent.events.slice(0, 40).map((e) => <EventRow key={e.key} e={e} />)}
        </ul>
      )}

      {comp?.headlines?.length > 0 && (
        <section id="competitors" className="mt-8 scroll-mt-4">
          <h2 className="font-display text-xl text-wine-950">What nearby shops are doing</h2>
          <p className="mt-1 text-sm text-muted">
            {Object.values(comp.stores || {}).map((s) => s.store).join(", ")}
            {comp.scraped_at && ` · checked ${time(comp.scraped_at)}`}
          </p>
          <ul className="mt-3 space-y-2">
            {comp.headlines.map((h, i) => (
              <li key={i} className="rounded-xl border border-cream-300 bg-cream-50 px-4 py-3 text-base leading-snug">{h}</li>
            ))}
          </ul>
          {comp.sample && <p className="mt-2 text-xs font-semibold text-amber-900">Sample data</p>}
        </section>
      )}

      {trends.length > 0 && (
        <section id="trends" className="mt-8 scroll-mt-4">
          <h2 className="font-display text-xl text-wine-950">Trends the agent found</h2>
          <ul className="mt-3 space-y-2">
            {trends.map((t, i) => (
              <li key={i} className="rounded-xl border border-cream-300 bg-cream-50 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{CATEGORY[t.category] || t.category}</span>
                  <span className={`text-sm font-semibold ${t.score >= 0 ? "text-emerald-800" : "text-red-700"}`}>
                    {t.score >= 0 ? "▲ up" : "▼ down"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">{t.reason}</p>
                {t.source_url && (
                  <a href={t.source_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-wine-700 underline">
                    {host(t.source_url) || "source"}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-cream-100 py-2">
      <div className="text-2xl font-bold">{value ?? "–"}</div>
      <div className="text-xs font-medium text-muted">{label}</div>
    </div>
  );
}

const STATUS = {
  visiting: { dot: "bg-sky-500", text: "Visiting" },
  found: { dot: "bg-emerald-600", text: "Found" },
  blocked: { dot: "bg-amber-500", text: "Blocked" },
  error: { dot: "bg-red-600", text: "Error" },
};

function EventRow({ e }) {
  const s = STATUS[e.status] || { dot: "bg-stone-400", text: e.status };
  return (
    <li className="flex items-center gap-3 rounded-xl bg-cream-50 px-3 py-2.5 ring-1 ring-cream-300">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.dot}`} aria-label={s.text} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{e.site || "—"}</div>
        <div className="truncate text-sm text-muted">{e.item}{e.note ? ` · ${e.note}` : ""}</div>
      </div>
      <div className="shrink-0 text-right">
        {e.price != null ? <div className="font-semibold tabular-nums">{usd(e.price, true)}</div> : <div className="text-xs text-muted">{s.text}</div>}
        {e.via && <div className="text-[11px] text-muted">{VIA[e.via] || e.via}</div>}
      </div>
    </li>
  );
}
