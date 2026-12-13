// Stock up (route /restock): the whole catalog as a shop. Search and sort the wines, add cases, and the meter on top shows what the
// order does: does it sell back before its bills are due (net-30), and does the balance stay above the cushion.
// Each card carries two numbers: when the shelf runs out (time) and what the next case earns by its bill day (money).
// All scoring is shared/brain/shop.js, re-run in the browser on every click. The meter only moves on a click
// (no hover preview: a ghost "one more case" under the pointer made the chart jump after every add).
import { useEffect, useMemo, useRef, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { navigate } from "../App.jsx";
import { meter, nextCase, bestOrder, runsOutIn } from "../../shared/brain/shop.js";
import OrderMeter, { money, day } from "../components/OrderMeter.jsx";
import { photoOf, CAT_COLOR } from "../lib/picks.js";
import WhyPanel from "../components/WhyPanel.jsx";
import { usePay } from "../lib/pay.js";
import { placeOrder, placedOrders, withPlaced, owedSummary, ORDERS_EVENT } from "../lib/placedOrders.js";

const SORTS = [
  { id: "best", label: "Best value" },
  { id: "soon", label: "Runs out soonest" },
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

function Card({ it, ctx, cases, onAdd, onRemove, open, onToggle }) {
  const v = nextCase(ctx, it, cases);
  const out = runsOutIn(ctx, it);
  const trend = Math.round(it.trend * 100);
  const ref = useRef(null);
  useEffect(() => { if (open) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open]);
  const body = (
    <div className={`flex flex-col ${open ? "self-start sm:sticky sm:top-72" : "h-full"}`}>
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
          <button aria-label={`Add a case of ${it.name}`} onClick={onAdd}
            className={`press grid h-8 min-w-8 place-items-center rounded-full px-2 text-lg font-bold text-white shadow-sm ${v.covered ? "bg-cream-300 text-muted hover:bg-muted hover:text-white" : "bg-wine-800 hover:bg-wine-900"}`}>+</button>
        </div>
      </div>
      <button onClick={onToggle} aria-expanded={open}
        className={`press mt-2 flex h-8 items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold ${open ? "bg-wine-800 text-white" : "bg-cream-100 text-wine-800 hover:bg-cream-200"}`}>
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" aria-hidden="true"><circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M10 9v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="10" cy="6.2" r="1.2" fill="currentColor" /></svg>
        {open ? "Hide the why" : it.why?.news?.length ? "Why · math + news" : "Why · the math"}
      </button>
    </div>
  );
  return (
    <div ref={ref} className={`group relative rounded-2xl bg-white p-3 shadow-sm ring-1 transition ${open ? "col-span-full scroll-mt-72" : ""} ${cases ? "ring-2 ring-wine-700" : open ? "ring-wine-100 shadow-md" : "ring-cream-300 hover:shadow-md"}`}>
      {open ? (
        <div className="grid gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
          {body}
          <WhyPanel ctx={ctx} it={it} cases={cases} onClose={onToggle} />
        </div>
      ) : body}
    </div>
  );
}

function Cart({ ctx, m, setCases, onApprove, placed }) {
  const byId = useMemo(() => new Map(ctx.items.map((i) => [i.sku, i])), [ctx]);
  const lines = [...m.lines].sort((a, b) => b.total - a.total);
  return (
    // header and the approve button stay put; the lines scroll between them, so Approve is always on screen
    <aside className="flex flex-col rounded-3xl bg-white p-4 shadow-sm ring-1 ring-cream-300 lg:max-h-[calc(100dvh-18rem)]">
      <div className="flex shrink-0 items-baseline justify-between">
        <h3 className="font-display text-lg font-semibold text-ink">Your order</h3>
        <span className="text-xs font-semibold text-muted tabular-nums">{m.cases} case{m.cases === 1 ? "" : "s"}</span>
      </div>
      {placed && !lines.length && <Placed o={placed} />}
      {!lines.length ? (
        !placed && <p className="mt-3 rounded-2xl bg-cream-100 p-4 text-sm text-muted">Tap <b className="text-wine-800">+</b> on a wine, or add the <b>agent's pick</b>.</p>
      ) : (
        <div className="no-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
          <ul className="space-y-1.5">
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
          <div className="mt-3 space-y-1 border-t border-cream-200 pt-3 text-xs text-muted tabular-nums">
            {m.invoices.map((i) => (
              <p key={i.id} className="flex justify-between gap-2">
                <span className="truncate">{i.supplier.replace(/ \(NY\)$/, "")} · due {day(i.due_on)}</span><b className="text-ink">{money(i.amount)}</b>
              </p>
            ))}
          </div>
        </div>
      )}
      <div className="shrink-0">
        {lines.length > 0 && <p className="mt-2 flex justify-between gap-2 text-sm font-semibold text-ink tabular-nums"><span>Total</span><span>{money(m.bill)}</span></p>}
        <button onClick={onApprove} disabled={!m.cases || m.state === "short"}
          className="press mt-3 h-11 w-full rounded-full bg-emerald-700 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:bg-cream-300 disabled:text-muted">
          {m.state === "short" ? "Trim to cover your bills" : m.cases ? `Approve & place order · ${money(m.bill)}` : "Approve order"}
        </button>
        <p className="mt-2 text-center text-[11px] text-muted">Demo: approving places the order here only. Nothing goes to a distributor; payments are mocked.</p>
      </div>
    </aside>
  );
}

function Placed({ o, className = "mt-3" }) {
  const arrives = o.lines.reduce((a, l) => (l.arrives > a ? l.arrives : a), o.lines[0]?.arrives || o.placed_on);
  const suppliers = [...new Set(o.lines.map((l) => l.supplier.replace(/ \(NY\)$/, "")))];
  return (
    <div className={`pop rounded-2xl bg-emerald-50 p-3 text-emerald-950 ring-1 ring-emerald-200 ${className}`}>
      <p className="text-sm font-bold">✓ Order placed · {o.cases} case{o.cases === 1 ? "" : "s"} · {money(o.total)}</p>
      <p className="mt-0.5 text-[12px] leading-snug">With {suppliers.slice(0, 2).join(", ")}{suppliers.length > 2 ? ` +${suppliers.length - 2}` : ""}. Arrives by {day(arrives)}; its bills are now on your Pay list.</p>
      <button onClick={() => navigate("/orders")} className="mt-1.5 text-[12px] font-bold text-emerald-800 underline">View in Orders →</button>
    </div>
  );
}

export default function Order() {
  const [raw, setRaw] = useState(null); // the server's picture of the shop
  const [ordersV, setOrdersV] = useState(0); // bumps when an order is placed (here or in another tab)
  const pay = usePay();
  const [cart, setCart] = useState({});
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("best");
  const [cat, setCat] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [placed, setPlaced] = useState(null); // the order just placed
  const [why, setWhy] = useState(null); // sku whose "why" panel is open
  useEffect(() => { cellar.shop().then(setRaw); }, []);
  useEffect(() => {
    const on = () => setOrdersV((v) => v + 1);
    window.addEventListener(ORDERS_EVENT, on); window.addEventListener("storage", on);
    return () => { window.removeEventListener(ORDERS_EVENT, on); window.removeEventListener("storage", on); };
  }, []);
  // bills already placed or paid in this app, and wine already on order, change what the next order can do
  const ctx = useMemo(() => (raw && raw.items ? withPlaced(raw, pay.byInvoice) : raw), [raw, pay.byInvoice, ordersV]); // eslint-disable-line react-hooks/exhaustive-deps
  const nPlaced = useMemo(() => placedOrders().length, [ordersV]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = ctx && !ctx.empty && !ctx.offline && ctx.items;
  const best = useMemo(() => (ready ? bestOrder(ctx) : {}), [ctx]);
  const bestM = useMemo(() => (ready ? meter(ctx, best) : null), [best]);
  const emptyM = useMemo(() => (ready ? meter(ctx, {}) : null), [ctx]);
  const m = useMemo(() => (ready ? meter(ctx, cart) : null), [ctx, cart]);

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
      trend: (it) => -it.trend,
      az: () => 0,
    }[sort];
    return pool.map((it) => [key(it), it]).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1]);
  }, [ctx, q, sort, cat, sortTick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(PAGE), [q, sort, cat]);

  const setCases = (sku, n) => { setPlaced(null); setCart((c) => { const x = { ...c }; if (n > 0) x[sku] = n; else delete x[sku]; return x; }); };
  const fillBest = () => { setPlaced(null); setCart({ ...best }); setSort("best"); setSortTick((t) => t + 1); };
  const isBest = ready && JSON.stringify(Object.entries(cart).sort()) === JSON.stringify(Object.entries(best).sort());

  if (!ctx) return <main className="grid min-h-dvh place-items-center text-muted">Loading your shelf…</main>;
  if (!ready) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-md place-items-center p-6 text-center">
        <div>
          <p className="text-ink">{ctx.offline ? "Can't reach the shop's numbers right now." : "Add your sales and supplier invoices to stock up from here."}</p>
          <button onClick={() => navigate(ctx.offline ? "/home" : "/onboarding")} className="press mt-4 h-10 rounded-full bg-wine-800 px-5 text-sm font-semibold text-white">{ctx.offline ? "Back home" : "Add your files"}</button>
        </div>
      </main>
    );
  }

  const approve = () => { const o = placeOrder(m); setCart({}); setPlaced(o); setSortTick((t) => t + 1); };
  const owed = owedSummary(ctx.invoices);
  const room = Math.round(emptyM.low.balance - ctx.cushion);
  const scale = 1.08 * Math.max(bestM.bill, bestM.back, m.bill, m.back, 1);
  return (
    <main className="mx-auto min-h-dvh max-w-7xl px-3 pb-28 pt-4 md:px-6 lg:pb-16">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/home")} aria-label="Back home" className="press grid h-9 w-9 place-items-center rounded-full text-wine-800 ring-1 ring-cream-300 hover:bg-cream-200">←</button>
          <h1 className="font-display text-2xl font-bold tracking-tight text-wine-900">Stock up</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* what's already owed: it doesn't change a case's own payback, it limits how much you can buy */}
          <button onClick={() => navigate("/pay")} title="Every open bill, paid on its due date, is already in the cash line below"
            className="press flex items-center gap-3 rounded-full bg-white px-4 py-1.5 text-left shadow-sm ring-1 ring-cream-300 hover:bg-cream-50">
            <span className="text-[12px] leading-tight text-muted">
              You owe <b className="text-ink tabular-nums">{money(owed.total)}</b> on {owed.count} bill{owed.count === 1 ? "" : "s"}
              {owed.next && <><br />next <b className="text-ink tabular-nums">{money(owed.next.amount)}</b> due {day(owed.next.due_on)}</>}
            </span>
            <span className="h-7 w-px bg-cream-300" />
            <span className="text-[12px] leading-tight text-muted">
              {room >= 0 ? <>Room to buy <b className="text-emerald-700 tabular-nums">{money(room)}</b></> : <>Short <b className="text-red-700 tabular-nums">{money(-room)}</b></>}
              <br />{room >= 0 ? `before cash bottoms out ${day(emptyM.low.date)}` : `on ${day(emptyM.low.date)}, before buying`}
            </span>
            <span className="text-sm font-bold text-wine-800">Pay →</span>
          </button>
          <button onClick={() => navigate("/orders")} className="press relative h-10 rounded-full bg-white px-4 text-sm font-semibold text-wine-800 shadow-sm ring-1 ring-cream-300 hover:bg-cream-50">
            Orders
            {nPlaced > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-wine-800 px-1 text-[10px] font-bold text-white">{nPlaced}</span>}
          </button>
        </div>
      </header>

      <div className="sticky top-0 z-20 -mx-3 bg-cream-100/90 px-3 pb-3 pt-1 backdrop-blur md:-mx-6 md:px-6">
        <OrderMeter m={m} preview={null} scale={scale} maxMissed={emptyM.missed} sample={ctx.sample}
          onBest={fillBest} onClear={() => { setCart({}); setSortTick((t) => t + 1); }} isBest={isBest} />
      </div>

      <div className="mt-2 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0">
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
            <button onClick={fillBest} disabled={isBest || !bestM.cases} title="Fill the cart with the agent's order: every case that sells before its bill, while cash stays above your cushion"
              className="press mr-2 h-8 shrink-0 rounded-full bg-emerald-700 px-3 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:bg-emerald-100 disabled:text-emerald-900">
              {!bestM.cases ? "Agent's pick: nothing more pays off now" : isBest ? "✓ Agent's pick in cart" : `★ Add agent's pick · ${bestM.cases} cs`}
            </button>
            <span className="mr-1 shrink-0 text-xs font-semibold text-muted">Sort</span>
            {SORTS.map((s) => (
              <button key={s.id} onClick={() => setSort(s.id)}
                className={`press h-8 shrink-0 rounded-full px-3 text-xs font-semibold ${sort === s.id ? "bg-wine-800 text-white" : "text-ink ring-1 ring-cream-300 hover:bg-cream-200"}`}>{s.label}</button>
            ))}
            <span className="ml-auto shrink-0 pl-2 text-[11px] text-muted">{order.length} wines · {ctx.matched} of {ctx.total} matched to sales{ctx.sample ? " · Sample data" : ""}</span>
          </div>

          <div className="mt-3 grid grid-flow-row-dense grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
            onMouseLeave={() => { if (cartAtSort.current !== cart) setSortTick((t) => t + 1); }}>
            {order.slice(0, shown).map((it) => (
              <Card key={it.sku} it={it} ctx={ctx} cases={cart[it.sku] || 0}
                open={why === it.sku} onToggle={() => setWhy((w) => (w === it.sku ? null : it.sku))}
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
          <Cart ctx={ctx} m={m} setCases={setCases} placed={placed} onApprove={approve} />
        </div>
      </div>

      {/* phones: the cart sits below 300 wines, so approve lives in a bar at the bottom */}
      {(m.cases > 0 || placed) && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-white/95 px-3 py-2 backdrop-blur lg:hidden">
          {m.cases > 0 ? (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1 text-[12px] leading-tight text-muted">
                <b className="text-sm text-ink tabular-nums">{m.cases} case{m.cases === 1 ? "" : "s"} · {money(m.bill)}</b>
                <br />{m.state === "short" ? "Cash dips under your cushion" : m.net >= 0 ? "Pays for itself before its bills" : `${money(m.savings)} from savings`}
              </div>
              <button onClick={approve} disabled={m.state === "short"}
                className="press h-11 shrink-0 rounded-full bg-emerald-700 px-5 text-sm font-bold text-white disabled:bg-cream-300 disabled:text-muted">
                {m.state === "short" ? "Trim first" : "Approve & place"}
              </button>
            </div>
          ) : <Placed o={placed} className="" />}
        </div>
      )}
    </main>
  );
}
