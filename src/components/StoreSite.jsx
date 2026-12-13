// Onboarding step 1: the store's website. String reads it live (steps stream in), and the agent learns what
// the shop carries, so outside signals only count when they fit (e.g. Etna for an island-wine shop, not vodka).
import { useEffect, useState } from "react";

async function stream(url, body, on) {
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

export default function StoreSite({ disabled }) {
  const [url, setUrl] = useState("");
  const [profile, setProfile] = useState(null);
  const [steps, setSteps] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/onboard/site").then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j?.profile) { setProfile(j.profile); setUrl(j.profile.url); }
    }).catch(() => {});
  }, []);

  const read = async (e) => {
    e?.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true); setError(""); setSteps([]); setProfile(null);
    try {
      await stream("/api/onboard/site", { url }, (ev, d) => {
        if (ev === "step") setSteps((s) => [...s, d.text]);
        if (ev === "profile") setProfile(d);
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
            {profile.tagline && <div className="text-sm text-muted">{profile.tagline}</div>}
            {total > 0 && <div className="mt-1 text-sm font-medium text-ink">{total.toLocaleString("en-US")} wines on the shelf</div>}
          </div>
          {(profile.specialties?.length > 0 || profile.island) && (
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Your specialties</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {profile.specialties.map((s) => <span key={s} className="rounded-full bg-emerald-100 px-2.5 py-1 text-sm font-semibold text-emerald-900">{s}</span>)}
                {profile.island && <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-sm font-semibold text-emerald-900">Island wines</span>}
              </div>
            </div>
          )}
          {profile.countries?.length > 0 && (
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Where it's from</div>
              <ul className="mt-1 space-y-1">
                {profile.countries.slice(0, 5).map((c) => (
                  <li key={c.name} className="flex items-center gap-2 text-sm">
                    <span className="w-28 shrink-0 truncate">{c.name}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-cream-200"><span className="block h-full rounded-full bg-wine-700" style={{ width: `${pct(c.count, total)}%` }} /></span>
                    <span className="w-10 text-right tabular-nums text-muted">{pct(c.count, total)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {profile.regions?.length > 0 && (
            <div className="text-sm"><span className="font-semibold">Top regions:</span> {profile.regions.slice(0, 6).map((r) => `${r.name} (${r.count})`).join(", ")}</div>
          )}
          {profile.similar_shops?.[0] && (
            <div className="rounded-xl bg-cream-100 p-3 text-sm">
              Most similar nearby shop: <strong>{profile.similar_shops[0].store}</strong> ({Math.round(profile.similar_shops[0].similarity * 100)}% match).
              Their sales count more in your trends and picks.
            </div>
          )}
          {profile.price_checks?.checked > 0 && (
            <div className="rounded-xl bg-cream-100 p-3 text-sm">
              Price-checked <strong>{profile.price_checks.checked}</strong> of your wines against nearby shops: <strong>{profile.price_checks.matched}</strong> also sold there,
              {" "}{profile.price_checks.cheaper_elsewhere} cheaper there, {profile.price_checks.cheaper_here} cheaper at yours.
              {profile.price_checks.top?.[0] && <div className="mt-1 text-muted">e.g. {profile.price_checks.top[0].name}: ${profile.price_checks.top[0].their_price} at {profile.price_checks.top[0].store.split(" ")[0]} vs your ${profile.price_checks.top[0].our_price}</div>}
            </div>
          )}
          <p className="text-xs text-muted">Read {profile.shelf_count ? `${profile.shelf_count} wines from ` : ""}{profile.sources?.map((s) => s.replace(/^https?:\/\//, "")).join(", ")}</p>
        </div>
      )}
    </section>
  );
}
