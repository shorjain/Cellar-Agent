// One agent card: what the agent wants to do, why, and big Approve / Edit / Skip buttons.
import { useState } from "react";
import { usd, fmtDay, daysBetween, todayNY } from "../lib/format.js";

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
      {!hideBody && card.body && <p className="mt-3 text-base leading-relaxed text-muted">{card.body}</p>}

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
  const lines = p.lines.filter((l) => l.cases > 0);
  const below = (p.by_supplier || []).filter((s) => !s.meets_min);
  return (
      <div className="mt-4">
        <ul className="divide-y divide-cream-200 rounded-xl bg-cream-100">
          {(all ? lines : lines.slice(0, FIRST)).map((l) => (
            <li key={l.sku} className="flex items-baseline justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <div className="truncate font-medium">{l.name}</div>
                <div className="text-sm text-muted">
                  {l.cases} × {l.case_size} btl · {l.supplier}
                </div>
              </div>
              <div className="shrink-0 font-semibold tabular-nums">{usd(l.total)}</div>
            </li>
          ))}
        </ul>
        {lines.length > FIRST && (
          <button onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-wine-700 underline">
            {all ? "Show fewer" : `Show all ${lines.length} items`}
          </button>
        )}
        {below.length > 0 && (
          <p className="mt-2 text-sm text-amber-800">
            Below minimum order: {below.map((s) => `${s.supplier} (${usd(s.total)} of ${usd(s.min_order_usd)})`).join(", ")}
          </p>
        )}
      </div>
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
