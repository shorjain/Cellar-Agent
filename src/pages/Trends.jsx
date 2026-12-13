// All trends, every one cited. Opened from the home screen.
import { useEffect, useMemo, useState } from "react";
import { cellar } from "../lib/cellar.js";
import TrendCard, { EvidenceSheet } from "../components/TrendCard.jsx";
import EmptyState, { notReady } from "../components/EmptyState.jsx";
import { navigate } from "../App.jsx";
import TrendWeb from "../components/TrendWeb.jsx";
import { picksFrom, seasonalTrend } from "../lib/picks.js";

const FILTERS = [["all", "All"], ["region", "Nearby"], ["press", "Press"], ["social", "Reddit"]];

export default function Trends() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState("all");
  useEffect(() => { cellar.today().then(setData); }, []);
  const blocked = data && notReady(data) ? data : null;
  const order = data?.cards?.find((c) => c.type === "order");
  const webTrends = useMemo(() => [seasonalTrend(order?.payload?.lines || []), ...(data?.trends || [])].filter(Boolean), [data]);
  const picks = useMemo(() => picksFrom(order, webTrends), [order, webTrends]);
  const list = useMemo(() => (data?.trends || []).filter((t) => filter === "all" || t.kind === filter), [data, filter]);
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-4 pb-16 pt-6">
      <button onClick={() => navigate("/home")} className="text-sm font-semibold text-wine-700">‹ Home</button>
      <h1 className="rise mt-2 font-display text-4xl text-wine-950">What's moving</h1>
      {blocked && <EmptyState data={blocked} />}
      {!data && <p className="mt-8 text-muted">Loading…</p>}
      {data && !blocked && (
        <>
          <div className="mt-4 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-cream-300">
            <TrendWeb trends={webTrends} picks={picks} onTrend={setOpen} onPick={(p) => setOpen(webTrends.find((t) => p.trendIds.includes(t.id)))} />
          </div>
          <div className="rise mt-6 flex gap-2 overflow-x-auto pb-1">
            {FILTERS.map(([k, label]) => (
              <button key={k} onClick={() => setFilter(k)}
                className={`press shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${filter === k ? "bg-wine-800 text-cream-50" : "bg-cream-200 text-ink"}`}>{label}</button>
            ))}
          </div>
          <div className="mt-4 space-y-4">
            {list.map((t, i) => <TrendCard key={`${filter}-${t.id}`} trend={t} i={i % 8} onOpen={setOpen} />)}
          </div>
          <p className="mt-8 text-center text-xs text-muted">String scrapes of nearby shops, trade press and Reddit. Tap a trend for its sources.</p>
        </>
      )}
      <EvidenceSheet trend={open} onClose={() => setOpen(null)} />
    </main>
  );
}
