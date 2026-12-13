// Restock: the whole catalog as a shop. Search and sort the wines, add cases, and the meter on top shows what the
// order does: does it sell back before its bills are due (net-30), and does the balance stay above the cushion.
// Each card carries two numbers: when the shelf runs out (time) and what the next case earns by its bill day (money).
// All scoring is shared/brain/shop.js, re-run in the browser on every click and hover.
import { useEffect, useMemo, useRef, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { navigate } from "../App.jsx";
import { meter, nextCase, bestOrder, runsOutIn, perWeek } from "../../shared/brain/shop.js";
import OrderMeter, { money, day } from "../components/OrderMeter.jsx";
import { photoOf, CAT_COLOR } from "../lib/picks.js";

const SORTS = [
  { id: "best", label: "Best next case" },
  { id: "soon", label: "Runs out soonest" },
  { id: "slow", label: "Slowest" },
  { id: "trend", label: "Trending" },
  { id: "az", label: "A–Z" },
];
const CATS = [
  { id: "all", label: "All" }, { id: "wine_red", label: "Red" }, { id: "wine_white", label: "White" },
  { id: "rose", label: "Rosé" }, { id: "sparkling", label: "Sparkling" },
];
const PAGE = 48;
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Bottle({ it, className = "h-28" }) {
  const photo = photoOf(it.name);
  if (photo) return <img src={photo} alt="" loading="lazy" className={`${className} w-auto object-contain drop-shadow-sm`} />;
  return (
    <svg viewBox="0 0 40 96" className={className} aria-hidden="true">
      <path d="M15 2h10v24c0 8 10 10 10 22v41a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V48c0-12 10-14 10-22z" fill={CAT_COLOR[it.category] || "#6b1028"} />
    </svg>
  );
}

/** Time: when the shelf runs out at the forecast pace. */
function RunsOut({ d }) {
  const cls = d == null ? "bg-cream-200 text-muted" : d <= 7 ? "bg-red-100 text-red-800" : d <= 14 ? "bg-amber-100 text-amber-900" : "bg-cream-200 text-muted";
  const txt = d == null ? "lasts 6+ wks" : d === 0 ? "out now" : d <= 1 ? "out tomorrow" : d < 21 ? `out in ${d} days` : `out in ${Math.round(d / 7)} wks`;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>⏱ {txt}</span>;
}

/** Money: what the next case does by its bill day. */
function NextValue({ v }) {
  if (v.covered) return <span className="text-xs font-semibold text-muted">already covered</span>;
  const good = v.value >= 0;
  return (
    <span className={`text-sm font-bold tabular-nums ${good ? "text-emerald-700" : "text-amber-700"}`}>
      {good ? "+" : "−"}{money(Math.abs(v.value))}<span className="ml-0.5 text-[11px] font-semibold text-muted"> next case</span>
    </span>
  );
}

function Card({ it, ctx, cases, onAdd, onRemove, onHover }) {
  const v = nextCase(ctx, it, cases);
  const out = runsOutIn(ctx, it);
  const trend = Math.round(it.trend * 100);
  return (
    <div className={`group relative flex flex-col rounded-2xl bg-white p-3 shadow-sm ring-1 transition ${cases ? "ring-2 ring-wine-700" : "ring-cream-300 hover:shadow-md"}`}>
      <div className="relative grid h-32 place-items-center rounded-xl bg-cream-100">
        <Bottle it={it} />
        {cases > 0 && <span className="pop absolute left-2 top-2 rounded-full bg-wine-800 px-2 py-0.5 text-[11px] font-bold text-white">{cases} cs</span>}
        {Math.abs(trend) >= 5 && (
          <span title={it.trend_reason || ""} className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${trend > 0 ? "bg-emerald-100 text-emerald-900" : "bg-cream-200 text-muted"}`}>
            {trend > 0 ? "▲" : "▼"} {Math.abs(trend)}%
          </span>
        )}
      </div>
      <p className="mt-2 line-clamp-2 h-[2.1rem] text-[13px] font-semibold leading-[1.05rem] text-ink" title={it.name}>{it.name}</p>
      <p className="mt-0.5 text-[11px] text-muted tabular-nums">${it.price.toFixed(2)} · cost ${it.cost.toFixed(2)} · {it.case_size}/cs</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-cream-200 px-2 py-0.5 text-[11px] font-semibold text-ink tabular-nums">{it.stock} on hand</span>
        <RunsOut d={out} />
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <NextValue v={v} />
        <div className="flex items-center gap-1">
          {cases > 0 && (
            <button aria-label={`One less case of ${it.name}`} onClick={onRemove}
              className="press grid h-8 w-8 place-items-center rounded-full text-lg font-bold text-wine-800 ring-1 ring-cream-300 hover:bg-cream-100">−</button>
          )}
          <button aria-label={`Add a case of ${it.name}`} onClick={onAdd} onMouseEnter={() => onHover(it.sku)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(it.sku)} onBlur={() => onHover(null)}
            className={`press grid h-8 min-w-8 place-items-center rounded-full px-2 text-lg font-bold text-white shadow-sm ${v.covered ? "bg-cream-300 text-muted hover:bg-muted hover:text-white" : "bg-wine-800 hover:bg-wine-900"}`}>+</button>
        </div>
      </div>
    </div>
  );
}

function Cart({ ctx, m, cart, setCases, onApprove, approved }) {
  const byId = useMemo(() => new Map(ctx.items.map((i) => [i.sku, i])), [ctx]);
  const lines = [...m.lines].sort((a, b) => b.total - a.total);
  return (
    <aside className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-cream-300">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-lg font-semibold text-ink">Your order</h3>
        <span className="text-xs font-semibold text-muted tabular-nums">{m.cases} case{m.cases === 1 ? "" : "s"}</span>
      </div>
      {!lines.length ? (
        <p className="mt-3 rounded-2xl bg-cream-100 p-4 text-sm text-muted">Tap <b className="text-wine-800">+</b> on a wine, or start from <b>Best order</b>.</p>
      ) : (
        <ul className="no-scrollbar mt-3 max-h-[42vh] space-y-1.5 overflow-y-auto pr-1">
          {lines.map((l) => {
            const it = byId.get(l.sku);
            const fully = l.sells_in_time >= l.units;
            return (
              <li key={l.sku} className="fade flex items-center gap-2 rounded-xl px-1 py-1 hover:bg-cream-100">
                <div className="grid h-10 w-7 shrink-0 place-items-center"><Bottle it={it} className="h-10" /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-ink" title={l.name}>{l.name}</p>
                  <p className="text-[11px] text-muted tabular-nums">
                    {money(l.total)} · <span className={fully ? "text-emerald-700" : "text-amber-700"}>{l.sells_in_time}/{l.units} sell in time</span>
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button aria-label="One less case" onClick={() => setCases(l.sku, l.cases - 1)} className="press grid h-7 w-7 place-items-center rounded-full text-wine-800 ring-1 ring-cream-300">−</button>
                  <span className="w-5 text-center text-sm font-bold tabular-nums">{l.cases}</span>
                  <button aria-label="One more case" onClick={() => setCases(l.sku, l.cases + 1)} className="press grid h-7 w-7 place-items-center rounded-full bg-wine-800 text-white">+</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {m.invoices.length > 0 && (
        <div className="mt-3 space-y-1 border-t border-cream-200 pt-3 text-xs text-muted tabular-nums">
          {m.invoices.map((i) => (
            <p key={i.id} className="flex justify-between gap-2">
              <span className="truncate">{i.supplier.replace(/ \(NY\)$/, "")} · due {day(i.due_on)}</span><b className="text-ink">{money(i.amount)}</b>
            </p>
          ))}
          <p className="flex justify-between gap-2 pt-1 text-sm font-semibold text-ink"><span>Total</span><span>{money(m.bill)}</span></p>
        </div>
      )}
      <button onClick={onApprove} disabled={!m.cases || m.state === "short" || approved}
        className="press mt-3 h-11 w-full rounded-full bg-emerald-700 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:bg-cream-300 disabled:text-muted">
        {approved ? "Order approved ✓" : m.state === "short" ? "Trim to cover your bills" : "Approve order"}
      </button>
      <p className="mt-2 text-center text-[11px] text-muted">
        {approved ? "Demo: nothing was sent to a distributor. Payments are mocked." : "Payments are mocked in this demo."}
      </p>
    </aside>
  );
}

export default function Order() {
  const [ctx, setCtx] = useState(null);
  const [cart, setCart] = useState({});
  const [hover, setHover] = useState(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("best");
  const [cat, setCat] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [approved, setApproved] = useState(false);
  useEffect(() => { cellar.shop().then(setCtx); }, []);

  const ready = ctx && !ctx.empty && !ctx.offline && ctx.items;
  const best = useMemo(() => (ready ? bestOrder(ctx) : {}), [ctx]);
  const bestM = useMemo(() => (ready ? meter(ctx, best) : null), [best]);
  const emptyM = useMemo(() => (ready ? meter(ctx, {}) : null), [ctx]);
  const m = useMemo(() => (ready ? meter(ctx, cart) : null), [ctx, cart]);
  const preview = useMemo(() => (ready && hover ? meter(ctx, { ...cart, [hover]: (cart[hover] || 0) + 1 }) : null), [ctx, cart, hover]);

  // Sort order is frozen while the pointer is over the grid, so a card doesn't jump away mid-click;
  // it re-sorts (with the cart's new values) when the pointer leaves, or the sort/search/filter changes.
  const [sortTick, setSortTick] = useState(0);
  const cartAtSort = useRef(cart);
  const order = useMemo(() => {
    if (!ready) return [];
    const c = cartAtSort.current = cart;
    const n = norm(q.trim());
    const pool = ctx.items.filter((it) => (cat === "all" || it.category === cat) && (!n || norm(it.name).includes(n)));
    const key = {
      best: (it) => -nextCase(ctx, it, c[it.sku] || 0).value,
      soon: (it) => runsOutIn(ctx, it) ?? 999,
      slow: (it) => { const w = perWeek(ctx, it); return w > 0 ? -(it.stock / w) : -999; },
      trend: (it) => -it.trend,
      az: () => 0,
    }[sort];
    return pool.map((it) => [key(it), it]).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1]);
  }, [ctx, q, sort, cat, sortTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(PAGE), [q, sort, cat]);

  const setCases = (sku, n) => { setApproved(false); setCart((c) => { const x = { ...c }; if (n > 0) x[sku] = n; else delete x[sku]; return x; }); };
  const isBest = ready && JSON.stringify(Object.entries(cart).sort()) === JSON.stringify(Object.entries(best).sort());

  if (!ctx) return <main className="grid min-h-dvh place-items-center text-muted">Loading your shelf…</main>;
  if (!ready) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-md place-items-center p-6 text-center">
        <div>
          <p className="text-ink">{ctx.offline ? "Can't reach the shop's numbers right now." : "Add your sales and supplier invoices to restock from here."}</p>
          <button onClick={() => navigate(ctx.offline ? "/home" : "/onboarding")} className="press mt-4 h-10 rounded-full bg-wine-800 px-5 text-sm font-semibold text-white">{ctx.offline ? "Back home" : "Add your files"}</button>
        </div>
      </main>
    );
  }

  const scale = 1.08 * Math.max(bestM.bill, bestM.back, m.bill, m.back, preview?.bill || 0, preview?.back || 0, 1);
  return (
    <main className="mx-auto min-h-dvh max-w-7xl px-3 pb-16 pt-4 md:px-6">
      <header className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/home")} aria-label="Back home" className="press grid h-9 w-9 place-items-center rounded-full text-wine-800 ring-1 ring-cream-300 hover:bg-cream-200">←</button>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-wine-900">Restock</h1>
            <p className="text-xs text-muted">Bills are due 30 days after delivery. Buy what sells before then.</p>
          </div>
        </div>
      </header>

      <div className="sticky top-0 z-20 -mx-3 bg-cream-100/90 px-3 pb-3 pt-1 backdrop-blur md:-mx-6 md:px-6">
        <OrderMeter m={m} preview={preview} scale={scale} maxMissed={emptyM.missed} sample={ctx.sample}
          onBest={() => { setApproved(false); setCart({ ...best }); setSortTick((t) => t + 1); }} onClear={() => { setCart({}); setSortTick((t) => t + 1); }} isBest={isBest} />
      </div>

      <div className="mt-2 grid gap-5 lg:grid-cols-[1fr_340px]">
        <section>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1">
              <span className="sr-only">Search wines</span>
              <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search 300 wines…"
                className="h-10 w-full rounded-full bg-white pl-9 pr-4 text-sm text-ink shadow-sm ring-1 ring-cream-300 outline-none focus:ring-2 focus:ring-wine-700" />
            </label>
            <div className="no-scrollbar flex gap-1 overflow-x-auto">
              {CATS.map((c) => (
                <button key={c.id} onClick={() => setCat(c.id)}
                  className={`press h-9 shrink-0 rounded-full px-3 text-xs font-semibold ${cat === c.id ? "bg-ink text-cream-50" : "bg-white text-ink ring-1 ring-cream-300 hover:bg-cream-200"}`}>{c.label}</button>
              ))}
            </div>
          </div>
          <div className="no-scrollbar mt-2 flex items-center gap-1 overflow-x-auto">
            <span className="mr-1 shrink-0 text-xs font-semibold text-muted">Sort</span>
            {SORTS.map((s) => (
              <button key={s.id} onClick={() => setSort(s.id)}
                className={`press h-8 shrink-0 rounded-full px-3 text-xs font-semibold ${sort === s.id ? "bg-wine-800 text-white" : "text-ink ring-1 ring-cream-300 hover:bg-cream-200"}`}>{s.label}</button>
            ))}
            <span className="ml-auto shrink-0 pl-2 text-[11px] text-muted">{order.length} wines · {ctx.matched} of {ctx.total} matched to sales</span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
            onMouseLeave={() => { if (cartAtSort.current !== cart) setSortTick((t) => t + 1); }}>
            {order.slice(0, shown).map((it) => (
              <Card key={it.sku} it={it} ctx={ctx} cases={cart[it.sku] || 0} onHover={setHover}
                onAdd={() => setCases(it.sku, (cart[it.sku] || 0) + 1)} onRemove={() => setCases(it.sku, (cart[it.sku] || 0) - 1)} />
            ))}
          </div>
          {order.length > shown && (
            <button onClick={() => setShown((n) => n + PAGE)} className="press mx-auto mt-4 block h-10 rounded-full bg-white px-5 text-sm font-semibold text-wine-800 ring-1 ring-cream-300">
              Show more ({order.length - shown})
            </button>
          )}
          {!order.length && <p className="mt-8 text-center text-sm text-muted">No wines match “{q}”.</p>}
        </section>

        <div className="lg:sticky lg:top-[17rem] lg:self-start">
          <Cart ctx={ctx} m={m} cart={cart} setCases={setCases} approved={approved} onApprove={() => setApproved(true)} />
        </div>
      </div>
    </main>
  );
}
