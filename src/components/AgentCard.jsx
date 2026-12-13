// One agent card: what the agent wants to do, why, and big Approve / Edit / Skip buttons.
import { useState } from "react";
import { usd, fmtDay, daysBetween, todayNY, nowHHMM } from "../lib/format.js";
import BottlePhoto from "./BottlePhoto.jsx";
import { editOrderQuantity } from "../lib/orders.js";

const FIRST = 5;

const TYPE = {
  cash_warning: { label: "Cash guard", chip: "bg-red-100 text-red-800", accent: "border-t-red-600" },
  order: { label: "Order", chip: "bg-wine-100 text-wine-800", accent: "border-t-wine-800" },
  payment: { label: "Payment", chip: "bg-amber-100 text-amber-900", accent: "border-t-amber-600" },
  trend: { label: "Trend", chip: "bg-emerald-100 text-emerald-900", accent: "border-t-emerald-700" },
  info: { label: "Heads up", chip: "bg-stone-200 text-stone-800", accent: "border-t-stone-500" },
};
const APPROVE_LABEL = { trend: "Keep it", info: "Got it" };
const approveLabel = (card) =>
  card.payload?.retry ? "Retry by wire" : card.payload?.headlines ? "Got it" : APPROVE_LABEL[card.type] || "Approve";
const EDITABLE = new Set(["order", "payment", "cash_warning"]);

export default function AgentCard({ card, onApprove, onEdit, onUpdate, onSkip, hideBody = false, embedded = false }) {
  const base = TYPE[card.type] || TYPE.info;
  const t = card.payload?.retry ? { ...base, label: "Payment failed" } : card.payload?.headlines ? { ...base, label: "Competitors" } : base;
  const canEdit = card.actions.includes("edit") && EDITABLE.has(card.type);
  const cart = card.type === "order" && card.payload?.lines;
  const cartLines = cart ? cart.filter((line) => line.cases > 0) : [];
  const cartTotal = cartLines.reduce((sum, line) => sum + line.total, 0);
  const setQuantity = (sku, cases) => {
    const changes = editOrderQuantity(card, sku, cases);
    if (changes) onUpdate?.(card, changes);
  };
  return (
    <article className={embedded ? "p-5" : `rounded-2xl border border-cream-300 border-t-4 ${t.accent} bg-cream-50 p-5 shadow-sm`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${t.chip}`}>{cart ? "Prepared for you" : t.label}</span>
        {cart && <span className="text-sm text-muted">{cartLines.length} items</span>}
      </div>
      <h2 className="mt-3 font-display text-2xl leading-tight text-wine-950">{cart ? "Your suggested cart" : card.title}</h2>
      {cart && <p className="mt-1 text-sm text-muted">Picked for your shelves. Review, edit, then approve.</p>}
      {card.amount != null && card.type !== "order" && (card.type !== "cash_warning" || card.payload?.retry) && (
        <p className="mt-1 text-3xl font-bold tabular-nums text-ink">{usd(card.amount)}</p>
      )}
      <Details card={card} onQuantity={canEdit && onUpdate ? setQuantity : undefined} />
      {!hideBody && card.body && card.type !== "order" && <p className="mt-3 text-base leading-relaxed text-muted">{card.body}</p>}
      {cart && <div className="mt-5 border-t border-cream-300 pt-4">
        <div className="flex items-baseline justify-between gap-3 text-ink">
          <div><p className="text-base font-semibold">Order total</p><p className="mt-1 text-xs text-muted">{cartLines.reduce((sum, line) => sum + line.cases, 0)} cases · {cartLines.reduce((sum, line) => sum + line.cases * line.case_size, 0)} bottles</p></div>
          <span className="text-2xl font-bold tabular-nums">{usd(cartTotal, true)}</span>
        </div>
        <p className="mt-2 text-xs text-muted">Supplier cost · payments are simulated</p>
      </div>}

      <div className="mt-5 flex gap-2">
        {card.actions.includes("approve") && (
          <button onClick={() => onApprove(card)} disabled={!!cart && cartLines.length === 0}
            className="h-14 min-w-0 flex-1 rounded-xl bg-wine-800 px-3 text-base font-semibold text-cream-50 shadow-sm active:bg-wine-900 disabled:opacity-40 sm:text-lg">
            {cart ? "Approve order" : approveLabel(card)}
          </button>
        )}
        {canEdit && !cart && (
          <button onClick={() => onEdit(card)}
            className="h-14 rounded-xl border border-cream-300 px-3 text-base font-semibold text-wine-800 active:bg-wine-50 sm:px-5">
            {cart ? "Edit cart" : "Edit"}
          </button>
        )}
        {card.actions.includes("skip") && (
          <button onClick={() => onSkip(card)}
            className="h-14 rounded-xl px-4 text-lg font-medium text-muted active:bg-cream-200">
            Skip
          </button>
        )}
      </div>
    </article>
  );
}

function Details({ card, onQuantity }) {
  const p = card.payload || {};
  if (card.type === "order" && p.lines) return <OrderLines p={p} onQuantity={onQuantity} />;
  if (card.type === "payment" && p.invoices) return <BillList invoices={p.invoices} />;
  return <OtherDetails card={card} />;
}

function OrderLines({ p, onQuantity }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  const lines = p.lines;
  // New picks first so they're seen, then the rest in the agent's order.
  const sorted = [...lines.filter((l) => l.why?.pace === "new"), ...lines.filter((l) => l.why?.pace !== "new")];
  const shown = all ? sorted : sorted.slice(0, 4);
  return (
    <div className="mt-4">
      <OrderMeta meta={p.meta} cutoff={p.cutoff_time} />
      <ul aria-label="Items in your suggested cart" className="mt-4 grid grid-cols-2 items-start gap-3">
        {shown.map((l) => (
          <li key={l.sku} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl bg-cream-100 ${l.cases === 0 ? "opacity-70" : ""}`}>
            <div className="p-2.5 sm:p-4">
              <BottlePhoto name={l.name} className="h-36 w-full sm:h-44" />
              {onQuantity && <div className="mt-2">
                {l.cases > 0 ? <div className="flex h-10 items-center rounded-full bg-white text-wine-900 ring-1 ring-cream-300">
                  <button type="button" onClick={() => onQuantity(l.sku, l.cases - 1)} aria-label={`One case fewer of ${l.name}`} className="h-10 w-9 shrink-0 rounded-full text-xl hover:bg-cream-200">−</button>
                  <input aria-label={`Cases of ${l.name}`} type="number" min="0" step="1" value={l.cases}
                    onChange={(e) => onQuantity(l.sku, e.target.valueAsNumber)}
                    className="h-10 w-full min-w-0 appearance-none bg-transparent text-center text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-inset focus:ring-wine-700 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [appearance:textfield]" />
                  <button type="button" onClick={() => onQuantity(l.sku, l.cases + 1)} aria-label={`One case more of ${l.name}`} className="h-10 w-9 shrink-0 rounded-full text-xl hover:bg-cream-200">+</button>
                </div> : <button type="button" onClick={() => onQuantity(l.sku, 1)} aria-label={`Add ${l.name} to cart`} className="h-10 w-full rounded-full bg-wine-800 text-sm font-semibold text-white">+ Add to cart</button>}
              </div>}
              <p className="mt-2 text-center text-[11px] text-muted">{l.cases} {l.cases === 1 ? "case" : "cases"} · {l.case_size} bottles / case</p>
              <p className="mt-3 text-lg font-bold tabular-nums text-wine-950">{usd(l.total, true)}</p>
              <p className="text-[11px] text-muted">{usd(l.unit_price, true)} / bottle</p>
              <h3 className="mt-2 min-h-12 text-sm font-bold leading-snug text-ink">{l.name}</h3>
              <p className="mt-1 text-xs text-muted">{l.supplier}</p>
              {onQuantity && l.cases > 0 && <button type="button" onClick={() => onQuantity(l.sku, 0)} aria-label={`Remove ${l.name} from cart`} className="mt-2 py-1 text-xs font-medium text-muted underline underline-offset-2 hover:text-wine-800">Remove</button>}
            </div>
            <button onClick={() => setOpen(open === l.sku ? null : l.sku)} aria-expanded={open === l.sku}
              aria-label={`${open === l.sku ? "Hide" : "Show"} insights for ${l.name}`}
              className="mt-auto w-full border-t border-cream-200 px-3 py-2.5 text-left hover:bg-cream-200">
              <LineTag l={l} expanded={open === l.sku} />
            </button>
            {open === l.sku && <LineWhy l={l} />}
          </li>
        ))}
      </ul>
      {!lines.some((l) => l.cases > 0) && <p className="py-4 text-center text-sm text-muted">Your cart is empty. Add an item above to start again.</p>}
      {lines.length > 4 && (
        <button onClick={() => setAll(!all)} aria-expanded={all} className="mt-3 w-full rounded-xl py-3 text-sm font-semibold text-wine-700 hover:bg-cream-100">
          {all ? "Show fewer items" : `Show all ${lines.length} items in your cart ↓`}
        </button>
      )}
      <p className="mt-3 text-[11px] text-muted">Bottle photos from Some Good Wine.</p>
    </div>
  );
}

const ICON = {
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  truck: "M3 6h11v9H3zM14 9h4l3 3v3h-7M7 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  bill: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
};
function Chip({ icon, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-200 px-3 py-1.5 text-sm font-medium text-ink">
      <svg viewBox="0 0 24 24" className="h-4 w-4 text-wine-800" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={ICON[icon]} /></svg>
      {children}
    </span>
  );
}
const hour = (hhmm) => { const [h, m] = (hhmm || "").split(":").map(Number); return Number.isFinite(h) ? `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h >= 12 ? "PM" : "AM"}` : ""; };
const range = (a, b) => (!a ? "" : a === b || !b ? fmtDay(a) : `${fmtDay(a)} – ${fmtDay(b).replace(/^\w+, /, "")}`);

function OrderMeta({ meta, cutoff }) {
  if (!meta && !cutoff) return null;
  const c = meta?.cutoff_time || cutoff;
  const late = c && nowHHMM() >= c;
  return (
    <div className="flex flex-wrap gap-2">
      {c && <Chip icon="clock">Order by {hour(c)} {late ? "tomorrow" : "today"}</Chip>}
      {meta?.arrives_first && <Chip icon="truck">Arrives {range(meta.arrives_first, meta.arrives_last)}</Chip>}
      {meta?.bills_due_first && <Chip icon="bill">Bills due {range(meta.bills_due_first, meta.bills_due_last)}</Chip>}
    </div>
  );
}

function LineTag({ l, expanded }) {
  const w = l.why || {};
  const trending = w.pace !== "new" && w.trend?.length > 0;
  let main;
  if (w.pace === "new") main = <span className="font-semibold text-emerald-800">New · selling at {w.new?.store?.replace(/ Wines.*$/, "")}</span>;
  else if (w.pace === "up") main = <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><span aria-label="More than usual">▲</span> last year's trends</span>;
  else main = <span className="text-muted">{l.runs_out ? `Runs out ${fmtDay(l.runs_out).split(",")[0]} · ` : ""}usual pace</span>;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
      {main}
      {trending && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">Trending</span>}
      <span className="ml-auto shrink-0 text-xs font-semibold text-wine-800" aria-hidden>{expanded ? "Less ↑" : "Why this item ↓"}</span>
    </div>
  );
}

function Src({ children, href }) {
  const cls = "ml-1 inline-block max-w-full break-words rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-cream-300";
  return href ? <a href={href} target="_blank" rel="noreferrer" className={`${cls} underline-offset-2 hover:underline`}>{children} ↗</a> : <span className={cls}>{children}</span>;
}
const per = (n) => (n == null ? "–" : n >= 10 ? Math.round(n) : n.toFixed(1));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } };

function LineWhy({ l }) {
  const w = l.why || {};
  const rows = [];
  if (w.pace === "new" && w.new) {
    rows.push(<>{w.new.store} sells it for {usd(w.new.retail, true)} (last sold {fmtDay(w.new.last_sold)}) <Src href={w.new.url}>String · {host(w.new.url)}</Src></>);
    rows.push(<>Carried by {l.supplier}, one of your distributors. Your cost is estimated from NYC shelf prices.</>);
    rows.push(<>One case to try. You don't stock this brand yet.</>);
  } else {
    if (w.last_year_per_day != null) rows.push(<>Last year: {per(w.last_year_per_day * 7)} bottles a week in these weeks, vs {per(w.recent_per_day * 7)} a week lately <Src>Your sales file</Src></>);
    if (l.runs_out) rows.push(<>{l.stock} on hand: runs out {fmtDay(l.runs_out)}, new stock arrives {fmtDay(l.arrives)}</>);
  }
  if (!rows.length && l.reason) rows.push(l.reason);
  for (const t of w.trend || []) rows.push(<>{t.reason} <Src href={t.source_url}>String · {t.host || host(t.source_url)}</Src></>);
  return (
    <ul className="space-y-1.5 border-t border-cream-200 bg-cream-50 px-3 py-2.5 text-sm text-ink">
      {rows.map((r, i) => <li key={i} className="leading-snug">{r}</li>)}
    </ul>
  );
}

function BillList({ invoices }) {
  const [all, setAll] = useState(false);
  const today = todayNY();
  return (
    <div className="mt-4">
      <ul className="divide-y divide-cream-200 rounded-xl bg-cream-100">
        {(all ? invoices : invoices.slice(0, FIRST)).map((i) => {
          const left = daysBetween(today, i.due_on);
          return (
            <li key={i.id} className="flex items-baseline justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-medium">{i.supplier}</div>
                <div className={`text-sm ${left <= 1 ? "font-semibold text-red-700" : "text-muted"}`}>
                  Due {left <= 0 ? "today" : left === 1 ? "tomorrow" : fmtDay(i.due_on)}
                </div>
              </div>
              <div className="shrink-0 font-semibold tabular-nums">{usd(i.amount)}</div>
            </li>
          );
        })}
      </ul>
      {invoices.length > FIRST && (
        <button onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-wine-700 underline">
          {all ? "Show fewer" : `Show all ${invoices.length} bills`}
        </button>
      )}
    </div>
  );
}

function OtherDetails({ card }) {
  const p = card.payload || {};
  if (card.type === "payment" && p.invoice) {
    const inv = p.invoice;
    const left = daysBetween(todayNY(), inv.due_on);
    const payOn = p.pay_on || inv.due_on;
    return (
      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-cream-100 p-3 text-sm">
        <Fact label="Supplier" value={inv.supplier} />
        <Fact label="Invoice" value={inv.id} />
        <Fact label="Delivered" value={fmtDay(inv.delivered_on)} />
        <Fact label="Due" value={`${fmtDay(inv.due_on)} · ${left < 0 ? `${-left}d late` : `${left}d left`}`}
          warn={left <= 3} />
        {card.edited && p.pay_on && <Fact label="You chose to pay on" value={fmtDay(payOn)} />}
      </dl>
    );
  }
  if (card.type === "cash_warning" && p.low_point) {
    return (
      <div className="mt-4 rounded-xl bg-red-50 p-3">
        <div className="text-sm text-red-800">Lowest projected balance</div>
        <div className="text-3xl font-bold tabular-nums text-red-700">{usd(p.low_point.balance)}</div>
        <div className="text-sm text-red-800">on {fmtDay(p.low_point.date)}</div>
        {p.hold_until && <div className="mt-1 text-sm text-red-900">Holding non-essential reorders until {fmtDay(p.hold_until)}</div>}
      </div>
    );
  }
  if (card.type === "info" && p.forecast_day?.weather) {
    const d = p.forecast_day;
    return (
      <div className="mt-4 flex gap-4 rounded-xl bg-cream-100 p-3 text-sm">
        <Fact label="Rain chance" value={`${d.weather.precip_prob}%`} />
        <Fact label="Temp" value={`${d.weather.temp}°F`} />
        <Fact label="Walk-in forecast" value={usd(d.walkin)} />
      </div>
    );
  }
  if (p.headlines) {
    return (
      <ul className="mt-3 space-y-2">
        {p.headlines.map((h, i) => <li key={i} className="rounded-xl bg-cream-100 px-3 py-2 text-base leading-snug">{h}</li>)}
      </ul>
    );
  }
  if (p.match) {
    const m = p.match;
    return (
      <div className="mt-4 flex gap-6 rounded-xl bg-cream-100 p-3 text-sm">
        <Fact label={m.store?.split(" ")[0] || "Them"} value={usd(m.their_price, true)} />
        <Fact label="You" value={usd(m.our_price, true)} />
        {m.url && <a className="self-end text-wine-700 underline" href={m.url} target="_blank" rel="noreferrer">their listing</a>}
      </div>
    );
  }
  if (card.type === "trend" && p.signal) {
    return (
      <p className="mt-3 text-sm text-muted">
        Signal strength {Math.round(p.signal.score * 100)}%
        {p.signal.source_url && (
          <> · <a className="underline" href={p.signal.source_url} target="_blank" rel="noreferrer">source</a></>
        )}
      </p>
    );
  }
  return null;
}

function Fact({ label, value, warn }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className={`font-semibold ${warn ? "text-red-700" : "text-ink"}`}>{value}</dd>
    </div>
  );
}
