// Why a wine scores the way it does on Restock: the demand math step by step (your sales -> season -> trends ->
// bottles a week -> what the next case sells before its bill) and the research behind the trend steps, with sources.
// Every number here comes from the same ctx/item the card's "+$ next case" comes from (shared/brain/shop.js).
import { windows, nextCase, runsOutIn, perWeek, addDays } from "../../shared/brain/shop.js";
import { money, day } from "./OrderMeter.jsx";

const pct = (x) => `${x > 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("en-US");
const usd2 = (n) => `$${n.toFixed(2)}`;
const KIND = { nearby: "Nearby shop", press: "Trade press", social: "Reddit" };

/** Time: when the shelf runs out at the forecast pace. */
function RunsOut({ d }) {
  const cls = d == null ? "bg-cream-200 text-muted" : d <= 7 ? "bg-red-100 text-red-800" : d <= 14 ? "bg-amber-100 text-amber-900" : "bg-cream-200 text-muted";
  const txt = d == null ? "lasts 6+ wks" : d === 0 ? "out now" : d <= 1 ? "out tomorrow" : d < 21 ? `out in ${d} days` : `out in ${Math.round(d / 7)} wks`;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>⏱ {txt}</span>;
}

/** The shelf facts the card leaves out: stock, when it runs out, and what a bottle costs. */
function Facts({ ctx, it }) {
  const pill = "rounded-full bg-cream-200 px-2 py-0.5 text-[11px] font-semibold text-ink tabular-nums";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className={pill}>{it.stock} on hand{it.incoming ? ` (${it.incoming} on order)` : ""}</span>
      <RunsOut d={runsOutIn(ctx, it)} />
      <span className={pill}>cost ${it.cost.toFixed(2)} / btl</span>
    </div>
  );
}

/** One line of the math: what it is on the left, the number on the right, a plain-English note under it. */
function Step({ n, label, value, note, tone = "text-ink" }) {
  return (
    <li className="grid grid-cols-[1.25rem_1fr_auto] items-baseline gap-x-2 py-1.5">
      <span className="grid h-5 w-5 place-items-center rounded-full bg-cream-200 text-[10px] font-bold text-muted">{n}</span>
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      <span className={`text-[13px] font-bold tabular-nums ${tone}`}>{value}</span>
      {note && <span className="col-start-2 col-end-4 text-[12px] leading-snug text-muted">{note}</span>}
    </li>
  );
}

function Verdict({ ctx, it, v }) {
  const demand = windows(ctx, it).win;
  if (!it.matched) return <Badge cls="bg-cream-200 text-ink" title="No sales history" body="This wine isn't in your sales file, so the agent assumes it won't sell. Buy it only if you know something the numbers don't." />;
  if (v.covered && demand < 0.5) return <Badge cls="bg-cream-200 text-ink" title="Not selling right now" body="Your sales show next to no demand for this wine before a new bill would be due. A case would mostly sit on the shelf." />;
  if (v.covered) return <Badge cls="bg-cream-200 text-ink" title="Your shelf has it covered" body="The bottles you already have will meet demand until the bill is due. Another case would sit on the shelf when you have to pay for it." />;
  if (v.value >= 0) return <Badge cls="bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200" title={`Good buy: +${money(v.value)} by bill day`} body={`A case sells through before its invoice is due, so it pays for itself and leaves ${money(v.value)} over.`} />;
  return <Badge cls="bg-amber-50 text-amber-900 ring-1 ring-amber-200" title={`Slow: ${money(Math.abs(v.value))} from savings`} body={`Only about ${fmt(v.sells, 0)} of ${it.case_size} bottles sell before the bill is due. You'd pay for the rest out of pocket.`} />;
}
const Badge = ({ cls, title, body }) => (
  <div className={`rounded-xl px-3 py-2 ${cls}`}>
    <p className="text-sm font-bold">{title}</p>
    <p className="mt-0.5 text-[12px] leading-snug opacity-90">{body}</p>
  </div>
);

function Math_({ ctx, it, cases, v }) {
  const w = it.why || {};
  const week = perWeek(ctx, it);
  const out = runsOutIn(ctx, it);
  const win = windows(ctx, it);
  const due = addDays(it.arrives, ctx.terms);
  const net = it.price * (1 - ctx.fee);
  const cs = it.case_size;
  const s = ctx.season?.scale ?? 1;
  let n = 0;
  if (!it.matched) {
    return (
      <ol className="divide-y divide-cream-200">
        <Step n={++n} label="Your pace" value="0 / day" note="No sale of this wine in your sales file, matched by SKU or by name." tone="text-muted" />
        <Step n={++n} label="Next case" value={`−${money(cs * it.cost)}`} note={`${cs} × ${usd2(it.cost)} cost with nothing expected to sell before the bill.`} tone="text-amber-700" />
      </ol>
    );
  }
  const already = cases * cs;
  return (
    <ol className="divide-y divide-cream-200">
      <Step n={++n} label="Your pace" value={`${fmt(w.base, 2)} / day`}
        note={w.base_from === "last_year"
          ? <>What you sold a day in the same weeks last year{w.recent != null ? <> (lately {fmt(w.recent, 2)} a day)</> : null}. Seasonality is why last year's weeks are the better guide.</>
          : w.base > 0 ? <>Your last 8 weeks of sales (no history for these weeks last year).</> : <>No sales in your last 8 weeks, or in these weeks last year.</>} />
      <Step n={++n} label="Season" value={`× ${s.toFixed(2)}`}
        note={<>Your whole store's forecast for the next {ctx.days.length} days is {Math.abs(Math.round((s - 1) * 100))}% {s >= 1 ? "above" : "below"} the same days last year ({money(ctx.season.forecast)} vs {money(ctx.season.last_year)}), from weather and the calendar.</>} />
      {(w.trend || []).map((t, i) => (
        <Step key={i} n={++n} label={t.news_id ? "Nearby demand" : "NYC chatter"} value={pct(t.pct)} tone={t.pct >= 0 ? "text-emerald-700" : "text-amber-700"}
          note={<>{t.reason}{t.url && <> <a href={t.url} target="_blank" rel="noreferrer" className="font-semibold text-wine-800 underline">source</a></>}</>} />
      ))}
      <Step n={++n} label="Expected sales" value={`≈ ${fmt(week)} / week`} tone="text-wine-900"
        note={`${fmt(w.base, 2)} × ${s.toFixed(2)}${it.trend ? ` × ${(1 + it.trend).toFixed(2)}` : ""} a day, more on busy days.`} />
      <Step n={++n} label="On your shelf" value={`${it.stock} btl`}
        note={week < 0.05 ? "Hardly anything sells, so there's little to miss either way." : out == null ? "That lasts past the forecast window." : out === 0 ? "Out now, so every sale until a case lands is missed." : `At that pace it runs out ${out <= 1 ? "tomorrow" : `in ${out} days`}.`} />
      <Step n={++n} label="Sells before the bill" value={`${fmt(v.sells)} of ${cs}`}
        note={<>A case ordered now arrives {day(it.arrives)} from {it.supplier.replace(/ \(NY\)$/, "")}; its bill is due {day(due)} (net {ctx.terms}). You'd sell about {fmt(win.win, 0)} bottles in between, {fmt(Math.min(win.win, win.atArrival), 0)} of them from bottles already on the shelf{already ? ` and ${already} from the ${cases} case${cases > 1 ? "s" : ""} already in your order` : ""}.</>} />
      <Step n={++n} label="Next case by bill day" value={`${v.value >= 0 ? "+" : "−"}${money(Math.abs(v.value))}`} tone={v.value >= 0 ? "text-emerald-700" : "text-amber-700"}
        note={`${fmt(v.sells)} sold × ${usd2(net)}${ctx.fee ? " after card fees" : ""} − ${cs} × ${usd2(it.cost)} cost.`} />
    </ol>
  );
}

function News({ ctx, it }) {
  const items = (it.why?.news || []).map((id) => ctx.news?.[id]).filter(Boolean);
  if (!items.length) {
    return <p className="rounded-xl bg-cream-100 p-3 text-[12px] text-muted">No outside news about {it.why?.region || "this wine"} this week. This number comes from your own sales and the season.</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((x) => (
        <li key={x.id} className="rounded-xl bg-cream-100 p-3">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted ring-1 ring-cream-300">{KIND[x.kind] || x.kind}</span>
            {x.stat && <span className={`text-[12px] font-bold tabular-nums ${x.direction === "up" ? "text-emerald-700" : "text-ink"}`}>{x.direction === "up" ? "▲ " : ""}{x.stat}</span>}
          </div>
          <p className="mt-1 text-[13px] font-semibold text-ink">{x.about ? `${x.about}: ` : ""}{x.title}</p>
          {x.detail && <p className="text-[12px] leading-snug text-muted">{x.detail}</p>}
          {x.sources.length > 0 && (
            <ul className="mt-1.5 space-y-0.5">
              {x.sources.slice(0, 2).map((s) => (
                <li key={s.url} className="truncate text-[11px]">
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-wine-800 underline">{s.title || s.publisher}</a>
                  <span className="text-muted"> · {s.publisher}{s.quote ? ` · ${s.quote}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function WhyPanel({ ctx, it, cases, onClose }) {
  const v = nextCase(ctx, it, cases);
  return (
    <div className="fade flex min-w-0 flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-2"><Verdict ctx={ctx} it={it} v={v} /><Facts ctx={ctx} it={it} /></div>
        <button onClick={onClose} aria-label="Close" className="press grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted ring-1 ring-cream-300 hover:bg-cream-100">✕</button>
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0">
          <h4 className="text-[11px] font-bold uppercase tracking-wide text-muted">The math</h4>
          <Math_ ctx={ctx} it={it} cases={cases} v={v} />
        </section>
        <section className="min-w-0">
          <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">What the agent found{it.why?.region ? ` on ${it.why.region}` : ""}</h4>
          <News ctx={ctx} it={it} />
          <p className="mt-2 text-[11px] text-muted">From String reads of nearby shops, trade press and Reddit.</p>
        </section>
      </div>
    </div>
  );
}
