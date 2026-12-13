// One agent card: what the agent wants to do, why, and big Approve / Edit / Skip buttons.
import { useState } from "react";
import { usd, fmtDay, daysBetween, todayNY, nowHHMM } from "../lib/format.js";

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

export default function AgentCard({ card, onApprove, onEdit, onSkip, hideBody = false }) {
  const base = TYPE[card.type] || TYPE.info;
  const t = card.payload?.retry ? { ...base, label: "Payment failed" } : card.payload?.headlines ? { ...base, label: "Competitors" } : base;
  const canEdit = card.actions.includes("edit") && EDITABLE.has(card.type);
  return (
    <article className={`rounded-2xl border border-cream-300 border-t-4 ${t.accent} bg-cream-50 p-5 shadow-sm`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${t.chip}`}>{t.label}</span>
        {card.edited && <span className="text-xs font-medium text-wine-700">Edited by you</span>}
      </div>
      <h2 className="mt-3 font-display text-2xl leading-tight text-wine-950">{card.title}</h2>
      {card.amount != null && (card.type !== "cash_warning" || card.payload?.retry) && (
        <p className="mt-1 text-3xl font-bold tabular-nums text-ink">{usd(card.amount)}</p>
      )}
      <Details card={card} />
      {!hideBody && card.body && card.type !== "order" && <p className="mt-3 text-base leading-relaxed text-muted">{card.body}</p>}

      <div className="mt-5 flex gap-2">
        {card.actions.includes("approve") && (
          <button onClick={() => onApprove(card)}
            className="h-14 flex-1 whitespace-nowrap rounded-xl bg-wine-800 px-4 text-lg font-semibold text-cream-50 shadow-sm active:bg-wine-900">
            {approveLabel(card)}
          </button>
        )}
        {canEdit && (
          <button onClick={() => onEdit(card)}
            className="h-14 rounded-xl border-2 border-wine-800 px-5 text-lg font-semibold text-wine-800 active:bg-wine-50">
            Edit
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

function Details({ card }) {
  const p = card.payload || {};
  if (card.type === "order" && p.lines) return <OrderLines p={p} />;
  if (card.type === "payment" && p.invoices) return <BillList invoices={p.invoices} />;
  return <OtherDetails card={card} />;
}

function OrderLines({ p }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(null);
  const lines = p.lines.filter((l) => l.cases > 0);
  // New picks first so they're seen, then the rest in the agent's order
  const sorted = [...lines.filter((l) => l.why?.pace === "new"), ...lines.filter((l) => l.why?.pace !== "new")];
  const shown = all ? sorted : sorted.slice(0, FIRST);
  return (
    <div className="mt-4">
      <OrderMeta meta={p.meta} cutoff={p.cutoff_time} />
      <WhySummary s={p.why_summary} />
      <ul className="mt-3 divide-y divide-cream-200 rounded-xl bg-cream-100">
        {shown.map((l) => (
          <li key={l.sku}>
            <button onClick={() => setOpen(open === l.sku ? null : l.sku)} aria-expanded={open === l.sku}
              className="w-full px-3 py-2.5 text-left">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{l.name}</div>
                  <div className="text-sm text-muted">{l.cases} × {l.case_size} btl · {l.supplier}</div>
                </div>
                <div className="shrink-0 font-semibold tabular-nums">{usd(l.total)}</div>
              </div>
              <LineTag l={l} />
            </button>
            {open === l.sku && <LineWhy l={l} />}
          </li>
        ))}
      </ul>
      {lines.length > FIRST && (
        <button onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-wine-700 underline">
          {all ? "Show fewer" : `Show all ${lines.length} items`}
        </button>
      )}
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

function WhySummary({ s }) {
  if (!s) return null;
  const items = [
    s.last_year_ratio >= 1.1 && <><span className="text-emerald-700">▲</span> These weeks sold {s.last_year_ratio.toFixed(1)}× more last year</>,
    s.runs_out_within_week > 0 && `${s.runs_out_within_week} item${s.runs_out_within_week === 1 ? "" : "s"} run out within a week`,
    s.new_count > 0 && `${s.new_count} new pick${s.new_count === 1 ? "" : "s"} selling at stores nearby`,
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <div className="mt-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted">Why this order</div>
      <ul className="mt-1 space-y-0.5 text-base">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  );
}

function LineTag({ l }) {
  const w = l.why;
  if (!w) return null;
  const trending = w.pace !== "new" && w.trend?.length > 0;
  let main;
  if (w.pace === "new") main = <span className="font-semibold text-emerald-800">New · selling at {w.new?.store?.replace(/ Wines.*$/, "")}</span>;
  else if (w.pace === "up") main = <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><span aria-label="More than usual">▲</span> last year's trends</span>;
  else main = <span className="text-muted">{l.runs_out ? `Runs out ${fmtDay(l.runs_out).split(",")[0]} · ` : ""}usual pace</span>;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
      {main}
      {trending && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">Trending</span>}
      <span className="ml-auto text-xs text-muted" aria-hidden>Why ›</span>
    </div>
  );
}

function Src({ children, href }) {
  const cls = "ml-1 whitespace-nowrap rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-cream-300";
  return href ? <a href={href} target="_blank" rel="noreferrer" className={`${cls} underline-offset-2 hover:underline`}>{children} ↗</a> : <span className={cls}>{children}</span>;
}
const per = (n) => (n == null ? "–" : n >= 10 ? Math.round(n) : n.toFixed(1));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } };

function LineWhy({ l }) {
  const w = l.why || {};
  const rows = [];
  if (w.pace === "new" && w.new) {
    rows.push(<>{w.new.store} sells it for {usd(w.new.retail, true)} (last sold {fmtDay(w.new.last_sold)}) <Src href={w.new.url}>String · {host(w.new.url)}</Src></>);
    if (w.new.fit) rows.push(<>✓ Fits your shop: {w.new.fit}{w.new.similar ? `, and ${w.new.store} is the shop most like yours` : ""}</>);
    rows.push(<>Carried by {l.supplier}, one of your distributors. Your cost is estimated from NYC shelf prices.</>);
    rows.push(<>One case to try. You don't stock this brand yet.</>);
  } else {
    if (w.last_year_per_day != null) rows.push(<>Last year: {per(w.last_year_per_day * 7)} bottles a week in these weeks, vs {per(w.recent_per_day * 7)} a week lately <Src>Your sales file</Src></>);
    if (l.runs_out) rows.push(<>{l.stock} on hand: runs out {fmtDay(l.runs_out)}, new stock arrives {fmtDay(l.arrives)}</>);
  }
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
