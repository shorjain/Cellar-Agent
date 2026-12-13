// Landing page: "Meet Cellar Agent", the tagline, and one box: your shop's website or Maps link -> Find your shop.
// On the right a map turns slowly over Manhattan, zooms in to the shop, then pulls back to every wine & liquor shop
// within half a mile. Once that's done, Get started opens the usual 3-step onboarding, already reading the website.
import { lazy, Suspense, useState } from "react";
import { navigate } from "../App.jsx";
import { stream } from "../components/StoreSite.jsx";
import Logo from "../components/Logo.jsx";
import { getMap, kindOf, nearbyFromBrowser, setMap, setPendingSite, useShopMap } from "../lib/shopMap.js";
import { parseInvoices, parseSales, saveData, forgetDataStatus } from "../lib/ownerData.js";
import { startOver } from "./Data.jsx";
import { rememberShop } from "../lib/shop.js";

const ShopMap = lazy(() => import("../components/ShopMap.jsx"));
const toUrl = (s) => (/^https?:\/\//i.test(s) ? s : `https://${s}`);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function Landing() {
  const m = useShopMap();
  const [input, setInput] = useState(m.input || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mapFailed, setMapFailed] = useState(false);
  const done = m.done || (mapFailed && !!m.nearby); // without a map there's no zoom to wait for

  const find = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const kind = kindOf(text);
    setBusy(true); setError("");
    setMap({ phase: "locating", input: text, site: kind === "site" ? toUrl(text) : null, shop: null, nearby: null, done: false, sample: false, caption: "Finding your shop" });
    try {
      await stream("/api/onboard/locate", { input: text }, (ev, d) => {
        if (ev === "step") setMap({ caption: d.text });
        if (ev === "shop") setMap({ phase: getMap().nearby ? "nearby" : "shop", shop: d, sample: !!d.sample, site: getMap().site || (!d.sample && d.website) || null });
        if (ev === "nearby" && !(d.error && !d.shops?.length)) setMap({ phase: "nearby", nearby: d }); // on error the browser tries below
        if (ev === "error") setError(d.message);
      });
    } catch {
      // No server (static preview): the bundled sample neighborhood, labeled as such
      const j = await fetch("/samples/nearby-demo.json").then((r) => r.json()).catch(() => null);
      if (j) {
        setMap({ phase: "shop", shop: { ...j.shop, sample: true }, sample: true, caption: "Can't reach the server, so this is a sample neighborhood" });
        setMap({ phase: "nearby", nearby: j });
      }
    }
    const cur = getMap();
    if (cur.shop && !cur.nearby) {
      setMap({ caption: "Looking for wine shops within 0.5 mi" });
      try {
        setMap({ phase: "nearby", nearby: await nearbyFromBrowser(cur.shop) });
      } catch {
        setMap({ phase: "nearby", nearby: { radius_mi: 0.5, shops: [], error: "Couldn't load nearby shops right now" } });
      }
    }
    if (!getMap().shop) {
      setError("Couldn't find that shop. Try your website or a Google Maps link.");
      setMap({ phase: "idle" });
    }
    setBusy(false);
  };

  const start = () => { setPendingSite(getMap().site); navigate("/onboarding"); };

  // Demo path: read the shop's website with String (its name + what it carries), load the sample sales and
  // bills, then open the app. Nothing loads before this click.
  const [loading, setLoading] = useState(null); // null | [{text, done}]
  const loadSample = async () => {
    const steps = [];
    const step = (text) => { steps.forEach((x) => (x.done = true)); steps.push({ text, done: false }); setLoading([...steps]); };
    const shop = getMap().shop;
    rememberShop(shop?.name);
    try {
      step("Clearing the last demo");
      await startOver().catch(() => {});
      const site = getMap().site || (!shop?.sample && shop?.website) || null;
      const reading = site
        ? Promise.race([
            stream("/api/onboard/site", { url: site }, (ev, d) => {
              if (ev === "step") step(d.text);
              if (ev === "profile" && d.name && !/^[\w.-]+\.[a-z]{2,}$/i.test(d.name)) rememberShop(d.name);
            }).catch(() => {}),
            new Promise((r) => setTimeout(r, 25000)), // don't hold the demo hostage to a slow site
          ])
        : Promise.resolve();
      const files = (async () => {
        for (const kind of ["sales", "invoices"]) {
          const text = await (await fetch(`/samples/${kind}.csv`)).text();
          const r = kind === "sales" ? parseSales(text, "Sample sales") : parseInvoices(text, "Sample invoices");
          if (!r.ok) throw new Error(r.error || "sample didn't parse");
          await saveData(kind, r.payload);
        }
      })();
      if (!site) step("Loading sample sales and bills");
      await Promise.all([reading, files]);
      step("Opening your agent");
      forgetDataStatus();
      window.dispatchEvent(new Event("cellar:data"));
      navigate("/home");
    } catch (e) {
      setError(`Couldn't load the sample data (${e.message}).`);
      setLoading(null);
    }
  };

  return (
    <main className="flex min-h-svh flex-col bg-cream-100 lg:grid lg:h-svh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="relative h-[36svh] shrink-0 overflow-hidden bg-[radial-gradient(ellipse_at_60%_40%,#f3ebdd,#e2d3b9)] lg:order-2 lg:h-auto">
        {!mapFailed && (
          <Suspense fallback={null}>
            <ShopMap onFail={() => setMapFailed(true)} />
          </Suspense>
        )}
        <span className="absolute left-3 top-3 z-10 rounded-full bg-cream-50/90 py-1 pl-2 pr-3.5 text-wine-900 shadow-sm backdrop-blur lg:hidden"><Logo /></span>
        <MapCaption m={m} done={done} />
      </section>

      <section className="flex flex-1 flex-col px-5 pb-6 pt-2 sm:px-10 lg:order-1 lg:px-14 lg:pt-10">
        <header className="hidden text-wine-900 lg:block"><Logo /></header>

        <div className="max-w-2xl py-6 lg:my-auto lg:py-10">
          <h1 className="rise font-display text-[2.6rem] leading-[1.02] text-wine-950 sm:text-6xl lg:text-7xl">Meet Cellar Agent</h1>
          <p className="rise mt-3 text-lg leading-snug text-ink sm:mt-5 sm:text-2xl" style={{ animationDelay: "80ms" }}>
            Predicts what you'll sell, decides what to buy, and makes sure you can afford it.
          </p>
          <p className="rise mt-2 text-lg font-semibold text-wine-800 sm:text-2xl" style={{ animationDelay: "140ms" }}>All you do is approve.</p>

          <form onSubmit={find} className="rise mt-6 flex flex-col gap-3 sm:flex-row lg:mt-10" style={{ animationDelay: "200ms" }}>
            <label htmlFor="shop" className="sr-only">Your shop's website or Google Maps link</label>
            <input id="shop" value={input} onChange={(e) => setInput(e.target.value)} disabled={busy}
              placeholder="Type in your shop website or Maps link" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              className="h-14 w-full min-w-0 rounded-2xl sm:flex-1 border border-cream-300 bg-white px-4 text-lg shadow-sm outline-none focus:border-wine-700 focus:ring-2 focus:ring-wine-100" />
            <button type="submit" disabled={busy || !input.trim()}
              className="press h-14 shrink-0 rounded-2xl bg-ink px-6 text-lg font-semibold text-cream-50 disabled:opacity-40">
              {busy ? "Finding…" : "Find your shop"}
            </button>
          </form>

          <div className="mt-4 min-h-[6rem] lg:mt-5" aria-live="polite">
            {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
            {!error && m.phase !== "idle" && !done && (
              <p className="fade flex items-start gap-2 text-base text-ink" key={m.caption}>
                <span className="mt-2 h-2 w-2 shrink-0 animate-pulse rounded-full bg-wine-700" />{m.caption || "Finding your shop"}
              </p>
            )}
            {done && m.shop && (
              <div className="rise">
                <p className="flex items-start gap-2 text-base text-ink">
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                  <span>
                    {m.nearby?.error || `Found ${m.shop.name && m.shop.name !== "Your shop" ? m.shop.name : "your shop"} and ${plural(m.nearby?.shops?.length || 0, "wine shop")} within ${m.nearby?.radius_mi || 0.5} mi`}
                    {m.sample && <span className="ml-2 rounded-full bg-cream-200 px-2 py-0.5 text-[11px] font-semibold text-muted">Sample data</span>}
                  </span>
                </p>
                {loading ? (
                  <ul className="mt-4 space-y-1.5" aria-live="polite">
                    {loading.slice(-5).map((x) => (
                      <li key={x.text} className="fade flex items-center gap-2 text-sm text-ink">
                        {x.done ? <span className="grid h-4 w-4 place-items-center rounded-full bg-emerald-600 text-[9px] font-bold text-white">✓</span>
                          : <span className="h-4 w-4 animate-spin rounded-full border-2 border-wine-700 border-t-transparent" />}
                        <span className={x.done ? "text-muted" : "font-semibold"}>{x.text}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
                    <GetStarted onClick={loadSample} label="Load sample data" />
                    <button onClick={start} className="mt-1 text-base font-semibold text-wine-800 underline sm:mt-6">Use my own files</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

/** The wine glass fills, then the button keeps a soft glow so it's the obvious next step. */
function GetStarted({ onClick, label = "Get started" }) {
  return (
    <button onClick={onClick} className="cta-glow press mt-4 flex h-16 w-full items-center justify-center sm:w-auto sm:justify-start lg:mt-6 gap-3 rounded-2xl bg-wine-800 pl-5 pr-7 text-xl font-semibold text-cream-50 hover:bg-wine-700">
      <WineGlass />
      {label}
      <span aria-hidden="true" className="cta-arrow">→</span>
    </button>
  );
}

function WineGlass() {
  const bowl = "M5 3 H19 C19 10.5 16.4 14.5 12 14.5 C7.6 14.5 5 10.5 5 3 Z";
  return (
    <svg viewBox="0 0 24 32" className="h-9 w-7 shrink-0" aria-hidden="true">
      <defs><clipPath id="glass-bowl"><path d={bowl} /></clipPath></defs>
      <g clipPath="url(#glass-bowl)">
        <g className="glass-liquid">
          <path className="glass-wave" fill="#e2566f" d="M-12 2 Q-9 0.4 -6 2 T0 2 T6 2 T12 2 T18 2 T24 2 T30 2 T36 2 V24 H-12 Z" />
        </g>
      </g>
      <path d={bowl} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 14.5 V26 M7.5 28.5 H16.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function MapCaption({ m, done }) {
  if (m.phase === "idle") return null;
  const text = done
    ? m.nearby?.error || `${plural(m.nearby?.shops?.length || 0, "wine & liquor shop")} within ${m.nearby?.radius_mi || 0.5} mi`
    : m.caption || "Finding your shop";
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 right-14 z-10 flex lg:bottom-6 lg:left-6">
      <div className="fade flex max-w-full items-center gap-2 rounded-full bg-wine-950/85 px-4 py-2 text-sm font-medium text-cream-50 shadow-lg backdrop-blur" key={text}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${done ? "bg-emerald-400" : "animate-pulse bg-amber-300"}`} />
        <span className="truncate">{text}</span>
        {m.sample && <span className="shrink-0 rounded-full bg-cream-50/15 px-2 py-0.5 text-[11px] font-semibold">Sample data</span>}
      </div>
    </div>
  );
}
