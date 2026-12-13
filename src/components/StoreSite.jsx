// Onboarding step 1: the store's website. String reads it live (steps stream in), and the agent learns what
// the shop carries, so outside signals only count when they fit (e.g. Etna for an island-wine shop, not vodka).
import { useEffect, useState } from "react";
import { takePendingSite } from "../lib/shopMap.js";

export async function stream(url, body, on) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok || !(r.headers.get("content-type") || "").includes("event-stream")) throw new Error(`server ${r.status}`);
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let cut;
    while ((cut = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, cut);
      buf = buf.slice(cut + 2);
      const ev = block.match(/^event: (.*)$/m)?.[1];
      const data = block.match(/^data: (.*)$/m)?.[1];
      if (ev && data) on(ev, JSON.parse(data));
    }
  }
}

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

/** Count bars for one category (type / country / region), top 6. */
function Counts({ title, items, total }) {
  if (!items?.length) return null;
  const max = Math.max(total || 0, ...items.map((c) => c.count));
  return (
    <div>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</div>
      <ul className="mt-1 space-y-1">
        {items.slice(0, 6).map((c) => (
          <li key={c.name} className="flex items-center gap-2 text-sm">
            <span className="w-28 shrink-0 truncate">{c.name}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-cream-200"><span className="block h-full rounded-full bg-wine-700" style={{ width: `${pct(c.count, max)}%` }} /></span>
            <span className="w-12 text-right tabular-nums text-muted">{c.count.toLocaleString("en-US")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function StoreSite({ disabled, onSaved }) {
  const [url, setUrl] = useState("");
  const [profile, setProfile] = useState(null);
  const [steps, setSteps] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Coming from the landing page's "Find your shop": read that website right away
    const pending = takePendingSite();
    if (pending) { setUrl(pending); read(null, pending); return; }
    fetch("/api/onboard/site").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j?.profile) { setProfile(j.profile); setUrl(j.profile.url); }
    }).catch(() => {});
  }, []);

  const read = async (e, override) => {
    e?.preventDefault();
    const target = (override ?? url).trim();
    if (!target || busy) return;
    setBusy(true); setError(""); setSteps([]); setProfile(null);
    try {
      await stream("/api/onboard/site", { url: target }, (ev, d) => {
        if (ev === "step") setSteps((s) => [...s, d.text]);
        if (ev === "profile") { setProfile(d); onSaved?.(d); }
        if (ev === "error") setError(d.message);
      });
    } catch (err) {
      setError(`Couldn't reach the agent (${err.message}).`);
    }
    setBusy(false);
  };

  const total = profile?.total_wines || profile?.countries?.reduce((s, c) => s + c.count, 0) || 0;
  return (
    <section className="mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-xl text-wine-950">Your store</h2>
        <span className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-cream-50">Powered by String</span>
      </div>
      <p className="mt-1 text-sm text-muted">Your website tells the agent what you specialize in, so it only follows trends and picks that fit your shelf.</p>
      <form onSubmit={read} className="mt-3 flex gap-2">
        <label htmlFor="site" className="sr-only">Store website</label>
        <input id="site" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="yourshop.com" inputMode="url" autoCapitalize="none" autoCorrect="off"
          className="h-12 min-w-0 flex-1 rounded-xl border border-cream-300 bg-white px-3 text-base" disabled={busy || disabled} />
        <button type="submit" disabled={busy || disabled || !url.trim()}
          className="h-12 shrink-0 rounded-xl bg-wine-800 px-4 text-base font-semibold text-cream-50 disabled:opacity-40">
          {busy ? "Reading…" : profile ? "Read again" : "Read my shop"}
        </button>
      </form>

      {(busy || (steps.length > 0 && !profile)) && (
        <ul className="mt-3 space-y-1 text-sm" aria-live="polite">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2 text-ink">
              <span className={`h-2 w-2 shrink-0 rounded-full ${i === steps.length - 1 && busy ? "animate-pulse bg-wine-700" : "bg-emerald-600"}`} />{s}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>}

      {profile && (
        <div className="mt-4 space-y-3">
          <div>
            <div className="text-lg font-semibold text-ink">{profile.name}</div>
            {total > 0 && <div className="text-sm font-medium text-ink">{total.toLocaleString("en-US")} wines</div>}
          </div>
          <Counts title="By type" items={profile.styles} total={total} />
          <Counts title="By country" items={profile.countries} total={total} />
          <Counts title="By region" items={profile.regions} total={total} />
        </div>
      )}
    </section>
  );
}
