// Home after onboarding: one guided flow instead of tabs. Each step leads into the next:
//   1 Buy     a few preference questions + his sales CSV -> what to buy (he can nudge any wine −/+)
//   2 Sell    String reads nearby shops + his history -> what that plan sells in the next 4 weeks
//   3 Afford  every bill on its 30-day SLA due date: can he pay current + new invoices? If not, which old
//             stock to sell and how much cash it has to raise before the new plan is safe
//   4 Send    approve the order (payments mocked)
import { useEffect, useMemo, useRef, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { navigate } from "../App.jsx";
import { useDataStatus, usesSample } from "../lib/ownerData.js";
import { shopName } from "../lib/shop.js";
import Logo from "../components/Logo.jsx";
import WineGlass from "../components/WineGlass.jsx";
import PlanChart from "../components/PlanChart.jsx";
import { photoOf, categoryOf, CAT_COLOR } from "../lib/picks.js";
import { questionsFor, DEFAULT_ANSWERS, planFromAnswers, affordablePlan, slaPicture, scorePlan, evaluatePlan, clonePlan, catLabel } from "../lib/flowPlan.js";

const usd = (n) => (n < 0 ? "−" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
const k = (n) => (Math.abs(n) >= 1000 ? `${n < 0 ? "−" : ""}$${(Math.abs(n) / 1000).toFixed(1).replace(/\.0$/, "")}k` : usd(n));
const day = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const SPEED = { Fast: "bg-emerald-100 text-emerald-900", Steady: "bg-amber-100 text-amber-900", Slow: "bg-cream-200 text-ink/70" };
const STEPS = [
  { id: "buy", n: 1, title: "What to buy", short: "Buy" },
  { id: "sell", n: 2, title: "What you'll sell", short: "Sell" },
  { id: "afford", n: 3, title: "Can you afford it", short: "Afford" },
  { id: "send", n: 4, title: "Send it", short: "Send" },
];

function Bottle({ name, sku, className = "h-11 w-7" }) {
  const photo = photoOf(name);
  if (photo) return <img src={photo} alt="" className={`${className} shrink-0 object-contain`} />;
  return (
    <svg viewBox="0 0 40 96" className={`${className} shrink-0`} aria-hidden="true">
      <path d="M15 2h10v24c0 8 10 10 10 22v41a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V48c0-12 10-14 10-22z" fill={CAT_COLOR[categoryOf(name, sku)] || "#6b1028"} />
    </svg>
  );
}

export default function Flow() {
  const status = useDataStatus();
  const name = shopName(status) || "Your shop";
  const sample = usesSample(status) || status?.sample;
  const [today, setToday] = useState(null);
  useEffect(() => { cellar.today().then(setToday); }, []);
  const ctx = today?.planner;

  if (!today) return <Shell name={name}><Loading /></Shell>;
  if (today.empty || today.offline || !ctx) {
    return (
      <Shell name={name}>
        <div className="rounded-3xl bg-white p-6 ring-1 ring-cream-300">
          <p className="font-semibold text-ink">{today.offline ? "Can't reach the server right now." : "Add your sales and supplier invoices to get started."}</p>
          <button onClick={() => navigate("/onboarding")} className="press mt-4 rounded-full bg-wine-800 px-5 py-2.5 font-semibold text-cream-50">Add your files</button>
        </div>
      </Shell>
    );
  }
  return <Shell name={name} sample={sample}><Guided today={today} ctx={ctx} /></Shell>;
}

function Shell({ name, sample, children }) {
  return (
    <div className="min-h-dvh bg-cream-100">
      <header className="sticky top-0 z-30 border-b border-cream-200 bg-cream-100/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Logo />
          <div className="flex items-center gap-2">
            {sample && <span className="rounded-full bg-cream-200 px-2.5 py-1 text-[11px] font-semibold text-muted">Sample data</span>}
            <button onClick={() => navigate("/ask")} className="press rounded-full bg-wine-800 px-3.5 py-1.5 text-xs font-semibold text-cream-50">Ask your agent</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-28 pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-wine-700">{name}</p>
        <h1 className="mt-1 font-display text-3xl font-bold leading-tight text-wine-950 sm:text-4xl">Plan this week's order</h1>
        <p className="mt-1 text-[15px] text-muted">Three questions, one plan. Each step feeds the next: what to buy, what it'll sell, and whether every bill still gets paid on time.</p>
        {children}
      </main>
    </div>
  );
}

function Loading() {
  return (
    <div className="mt-8 flex items-center gap-3 rounded-3xl bg-white p-6 ring-1 ring-cream-300">
      <span className="flex gap-1">{[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-wine-800" style={{ animationDelay: `${d * 120}ms` }} />)}</span>
      <span className="font-semibold text-ink">Reading your sales, bills and what's selling nearby…</span>
    </div>
  );
}

function Rail({ at, reached, go }) {
  return (
    <nav aria-label="Steps" className="sticky top-[61px] z-20 -mx-4 mt-5 bg-cream-100/95 px-4 py-2 backdrop-blur">
      <ol className="flex items-center gap-1.5">
        {STEPS.map((s, i) => {
          const done = i < reached, cur = s.id === at, open = i <= reached;
          return (
            <li key={s.id} className={`flex min-w-0 items-center gap-1.5 ${cur ? "flex-[2]" : "flex-1"} sm:flex-1`}>
              <button disabled={!open} onClick={() => go(s.id)} aria-current={cur ? "step" : undefined}
                className={`flex min-w-0 flex-1 items-center gap-2 rounded-full px-2 py-1.5 text-left transition-colors ${cur ? "bg-wine-800 text-cream-50" : done ? "bg-white text-wine-900 ring-1 ring-cream-300" : "text-ink/40"}`}>
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${cur ? "bg-cream-50 text-wine-800" : done ? "bg-wine-800 text-cream-50" : "bg-cream-200 text-ink/50"}`}>{done && !cur ? "✓" : s.n}</span>
                <span className={`truncate text-xs font-semibold ${cur ? "" : "hidden sm:inline"}`}><span className="sm:hidden">{s.short}</span><span className="hidden sm:inline">{s.title}</span></span>
              </button>
              {i < STEPS.length - 1 && <span className={`h-0.5 w-3 shrink-0 rounded-full ${i < reached ? "bg-wine-800" : "bg-cream-300"}`} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Guided({ today, ctx }) {
  const qs = useMemo(() => questionsFor(ctx), [ctx]);
  const [answers, setAnswers] = useState(DEFAULT_ANSWERS);
  const [plan, setPlan] = useState(() => planFromAnswers(ctx, DEFAULT_ANSWERS));
  const [answered, setAnswered] = useState(false);
  const [at, setAt] = useState("buy");
  const [reached, setReached] = useState(0);
  const [sent, setSent] = useState(false);
  const refs = { buy: useRef(null), sell: useRef(null), afford: useRef(null), send: useRef(null) };
  const go = (id) => {
    setAt(id);
    setReached((r) => Math.max(r, STEPS.findIndex((s) => s.id === id)));
    setTimeout(() => refs[id].current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const answer = (id, v) => {
    const a = { ...answers, [id]: v };
    setAnswers(a); setPlan(planFromAnswers(ctx, a)); setAnswered(true); setSent(false);
  };
  const result = useMemo(() => scorePlan(ctx, plan), [ctx, plan]);
  const recResult = useMemo(() => scorePlan(ctx, ctx.recommended), [ctx]);
  const idx = STEPS.findIndex((s) => s.id === at);

  return (
    <>
      <Rail at={at} reached={reached} go={go} />
      <div ref={refs.buy} className="scroll-mt-32">
        <BuyStep ctx={ctx} qs={qs} answers={answers} answer={answer} plan={plan} setPlan={(p) => { setPlan(p); setSent(false); }} result={result}
          answered={answered} next={() => go("sell")} />
      </div>
      {idx >= 1 || reached >= 1 ? (
        <div ref={refs.sell} className="scroll-mt-32">
          <SellStep today={today} ctx={ctx} result={result} next={() => go("afford")} />
        </div>
      ) : <div ref={refs.sell} />}
      {reached >= 2 ? (
        <div ref={refs.afford} className="scroll-mt-32">
          <AffordStep today={today} ctx={ctx} plan={plan} result={result} recResult={recResult}
            fix={() => setPlan(affordablePlan(ctx, plan))} next={() => go("send")} />
        </div>
      ) : <div ref={refs.afford} />}
      {reached >= 3 ? (
        <div ref={refs.send} className="scroll-mt-32">
          <SendStep ctx={ctx} result={result} sent={sent} send={() => setSent(true)} />
        </div>
      ) : <div ref={refs.send} />}
    </>
  );
}

function StepCard({ n, kicker, title, sub, children, tone = "white" }) {
  return (
    <section className={`rise mt-5 overflow-hidden rounded-3xl ring-1 ${tone === "dark" ? "bg-wine-950 text-cream-50 ring-wine-900" : "bg-white ring-cream-300"}`}>
      <div className="px-5 pt-5 sm:px-6">
        <div className={`flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] ${tone === "dark" ? "text-cream-200" : "text-wine-700"}`}>
          <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${tone === "dark" ? "bg-cream-50 text-wine-900" : "bg-wine-800 text-cream-50"}`}>{n}</span>{kicker}
        </div>
        <h2 className="mt-2 font-display text-2xl font-bold leading-tight">{title}</h2>
        {sub && <p className={`mt-1 text-[15px] ${tone === "dark" ? "text-cream-200" : "text-muted"}`}>{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Next({ onClick, children, sub }) {
  return (
    <div className="border-t border-cream-200 bg-cream-50 px-4 py-3 sm:px-5">
      <button onClick={onClick} className="cta-glow press flex h-14 w-full items-center justify-between rounded-2xl bg-wine-800 px-5 text-cream-50 shadow-lg hover:bg-wine-700">
        <span className="text-sm font-semibold opacity-85">{sub}</span>
        <span className="text-lg font-bold">{children} →</span>
      </button>
    </div>
  );
}

/* ---------------- 1. Buy ---------------- */
function BuyStep({ ctx, qs, answers, answer, plan, setPlan, result, answered, next }) {
  const [editing, setEditing] = useState(false);
  const lines = result.wines.filter((w) => w.cases > 0);
  const bottles = lines.reduce((s, w) => s + w.units, 0);
  const set = (sku, cases) => setPlan({ ...plan, [sku]: { cases: Math.max(0, cases), include: cases > 0 } });
  const items = [...ctx.items].sort((a, b) => b.per_week - a.per_week);
  return (
    <StepCard n={1} kicker="Buy" title="What should you buy?"
      sub="We already have your sales history. Tell us how you want to play it and we'll turn it into an order.">
      <div className="space-y-5 px-5 pb-5 pt-4 sm:px-6">
        {qs.map((q) => (
          <fieldset key={q.id}>
            <legend className="text-sm font-bold text-ink">{q.q}{q.multi && <span className="ml-1 font-medium text-muted">(pick any)</span>}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {q.options.map((o) => {
                const on = q.multi ? answers[q.id]?.includes(o.v) : answers[q.id] === o.v;
                const pick = () => answer(q.id, q.multi ? (on ? answers[q.id].filter((x) => x !== o.v) : [...(answers[q.id] || []), o.v]) : o.v);
                return (
                  <button key={String(o.v)} onClick={pick} aria-pressed={on}
                    className={`press shrink-0 rounded-2xl px-3.5 py-2.5 text-left ring-1 transition-colors ${on ? "bg-wine-800 text-cream-50 ring-wine-800" : "bg-cream-50 text-ink ring-cream-300 hover:bg-cream-100"}`}>
                    <span className="block text-sm font-semibold">{o.label}</span>
                    {o.hint && <span className={`block text-[11.5px] ${on ? "text-cream-200" : "text-muted"}`}>{o.hint}</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="border-t border-cream-200 bg-cream-50/60 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-ink">{answered ? "Your order" : "Suggested order"}</h3>
          <span className="text-sm font-semibold tabular-nums text-ink">{lines.length} wines · {bottles} bottles · <span className="text-wine-800">{usd(result.order_cost)}</span></span>
        </div>
        <p className="mt-0.5 text-xs text-muted">Built from your sales CSV and your answers. Fastest sellers first.</p>
        <ul className="mt-3 divide-y divide-cream-200 overflow-hidden rounded-2xl bg-white ring-1 ring-cream-300">
          {items.filter((i) => editing || plan[i.sku]?.cases > 0).map((i) => {
            const c = plan[i.sku]?.cases || 0;
            return (
              <li key={i.sku} className={`flex items-center gap-3 px-3 py-2.5 ${c ? "" : "opacity-55"}`}>
                <Bottle name={i.name} sku={i.sku} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-ink">{i.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase ${SPEED[i.speed]}`}>{i.speed}</span>
                    <span>{i.stock} on hand · {i.weeks_left >= 20 ? "20+" : i.weeks_left.toFixed(1)} wks left</span>
                    {i.trending && <span className="rounded-full bg-wine-50 px-1.5 py-0.5 font-semibold text-wine-800">Trending</span>}
                  </div>
                </div>
                {editing ? (
                  <div className="flex items-center rounded-full bg-cream-100 ring-1 ring-cream-300">
                    <button aria-label={`One fewer case of ${i.name}`} disabled={!c} onClick={() => set(i.sku, c - 1)} className="press grid h-9 w-9 place-items-center rounded-full text-lg font-bold text-wine-800 disabled:opacity-30">−</button>
                    <span className="min-w-[2.6rem] text-center text-xs font-bold tabular-nums">{c} cs</span>
                    <button aria-label={`One more case of ${i.name}`} onClick={() => set(i.sku, c + 1)} className="press grid h-9 w-9 place-items-center rounded-full text-lg font-bold text-wine-800">+</button>
                  </div>
                ) : (
                  <span className="text-right text-xs tabular-nums text-muted"><span className="block text-sm font-bold text-ink">{c} cs</span>{usd(c * i.case_size * i.unit_cost)}</span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex gap-2">
          <button onClick={() => setEditing(!editing)} className="press rounded-full px-3 py-1.5 text-xs font-semibold text-wine-800 ring-1 ring-cream-300 hover:bg-cream-100">{editing ? "Done adjusting" : "Adjust cases"}</button>
          <button onClick={() => setPlan(clonePlan(ctx.recommended))} className="press rounded-full px-3 py-1.5 text-xs font-semibold text-muted ring-1 ring-cream-300 hover:bg-cream-100">Reset to recommended</button>
        </div>
      </div>
      <Next onClick={next} sub={`Order ${usd(result.order_cost)}`}>See what it'll sell</Next>
    </StepCard>
  );
}

/* ---------------- 2. Sell ---------------- */
function SellStep({ today, ctx, result, next }) {
  const f = ctx.forecast.slice(0, 28);
  const weeks = [0, 1, 2, 3].map((w) => ({ start: f[w * 7]?.date, rev: f.slice(w * 7, w * 7 + 7).reduce((s, d) => s + d.revenue, 0) })).filter((w) => w.start);
  const total = weeks.reduce((s, w) => s + w.rev, 0);
  const max = Math.max(...weeks.map((w) => w.rev), 1);
  const nearby = (today.trends || []).filter((t) => t.kind === "region");
  const shops = [...new Set(nearby.flatMap((t) => (t.sources || []).map((s) => s.publisher)).filter((p) => p && p !== "You"))];
  const top = nearby.slice(0, 3);
  const lines = result.wines.filter((w) => w.cases > 0).sort((a, b) => b.units - a.units);
  const sellsThrough = lines.filter((w) => w.unsold_units === 0).length;
  return (
    <StepCard n={2} kicker="Predict" title="Here's what you'll sell"
      sub={`String read ${shops.length || "nearby"} wine shops near you and lined them up with your own sales. Next 4 weeks:`}>
      <div className="px-5 pt-4 sm:px-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="font-display text-4xl font-bold tabular-nums text-wine-950">{k(total)}</div>
            <div className="text-sm text-muted">expected sales, next 4 weeks{today.sell?.vs_last_year != null ? ` · ${today.sell.vs_last_year >= 0 ? "+" : ""}${today.sell.vs_last_year}% vs last year this week` : ""}</div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-4 items-end gap-2" style={{ height: 120 }}>
          {weeks.map((w, i) => (
            <div key={w.start} className="flex h-full flex-col justify-end text-center">
              <div className="text-[11px] font-bold tabular-nums text-ink">{k(w.rev)}</div>
              <div className="grow-bar mt-1 rounded-t-lg bg-emerald-600/85" style={{ height: `${(w.rev / max) * 80}%`, animationDelay: `${i * 80}ms` }} />
              <div className="mt-1 text-[10.5px] font-semibold text-muted">wk of {day(w.start)}</div>
            </div>
          ))}
        </div>
      </div>

      {top.length > 0 && (
        <div className="mt-5 px-5 sm:px-6">
          <h3 className="text-sm font-bold text-ink">What's moving at shops near you</h3>
          <div className="no-scrollbar -mx-5 mt-2 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1 items-start sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0">
            {top.map((t) => {
              const src = (t.sources || []).find((s) => s.url && s.publisher !== "You");
              return (
                <div key={t.id} className="w-60 shrink-0 snap-start rounded-2xl bg-cream-50 p-3 ring-1 ring-cream-300 sm:w-auto">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-bold text-ink">{t.name}</span>
                    <span className="text-xs font-bold text-emerald-700">↑ {t.stat}</span>
                  </div>
                  <div className="text-[11.5px] text-muted">{t.statLabel}{t.you?.carry != null ? ` · you carry ${t.you.carry}` : ""}</div>
                  {src && <a href={src.url} target="_blank" rel="noreferrer" className="mt-1.5 block truncate text-[11px] font-semibold text-wine-800 underline decoration-wine-800/30 underline-offset-2">Seen by String on {src.publisher} ↗</a>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-5 px-5 pb-5 sm:px-6">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">Will your order sell?</h3>
          <span className="text-xs font-semibold text-muted">{sellsThrough} of {lines.length} sell through in 4 weeks</span>
        </div>
        <ul className="mt-2 space-y-2">
          {lines.map((w) => {
            const pct = w.units ? Math.round(((w.units - w.unsold_units) / w.units) * 100) : 0;
            return (
              <li key={w.sku} className="rounded-2xl bg-white px-3 py-2.5 ring-1 ring-cream-300">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-semibold text-ink">{w.name}</span>
                  <span className={`shrink-0 text-xs font-bold tabular-nums ${pct >= 100 ? "text-emerald-700" : pct >= 70 ? "text-amber-700" : "text-red-700"}`}>
                    {pct >= 100 ? "Sells out" : `${pct}% sold · ${usd(w.unsold_usd)} left`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-cream-100">
                  <div className={`grow-x h-full rounded-full ${pct >= 100 ? "bg-emerald-500" : pct >= 70 ? "bg-amber-400" : "bg-red-400"}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1 text-[11px] text-muted">{w.units} btl ordered · ~{Math.round(w.demand)} expected to sell{w.missed > 0.5 ? ` · could sell ${Math.round(w.missed)} more` : ""}</div>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11px] text-muted">Forecast from your sales history, weather and String's scrape of nearby shops. Sample data.</p>
      </div>
      <Next onClick={next} sub={`${k(total)} coming in`}>Can I afford it?</Next>
    </StepCard>
  );
}

/* ---------------- 3. Afford + SLA ---------------- */
function AffordStep({ today, ctx, plan, result, recResult, fix, next }) {
  const sla = slaPicture(ctx, result);
  const promo = today.cards?.find((c) => c.type === "promo");
  const slow = (promo?.payload?.lines || []).slice(0, 5);
  const raise = slow.reduce((s, l) => s + l.stock * l.sale_price, 0);
  const fixed = useMemo(() => evaluatePlan(ctx, affordablePlan(ctx, plan)), [ctx, plan]);
  const ok = sla.ok;
  return (
    <StepCard n={3} kicker="Afford · 30-day SLA" title={ok ? "Yes. You can pay every bill on time." : `Not yet. You'd be ${k(sla.toRaise)} short.`}
      sub="New York's SLA rule: every distributor invoice is paid within 30 days of delivery. Here's your next 30 days with this order.">
      <div className="px-5 pt-4 sm:px-6">
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <WineGlass score={result.score} size={130} />
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-semibold leading-snug text-ink">{result.verdict}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              {[
                ["Cash today", sla.start, ""],
                ["Sales coming in", sla.cashIn, "text-emerald-700"],
                [`Bills you already owe (${sla.currentCount})`, -sla.current, "text-red-700"],
                [sla.addedLater && !sla.added ? `This order (due ${day(result.new_invoices[0].due_on)})` : "This order's bills", -(sla.added + sla.addedLater), "text-red-700"],
              ].map(([l, v, c]) => (
                <div key={l} className="rounded-2xl bg-cream-50 px-3 py-2 ring-1 ring-cream-300">
                  <dt className="text-[11px] font-semibold text-muted">{l}</dt>
                  <dd className={`font-display text-lg font-bold tabular-nums ${c || "text-ink"}`}>{v > 0 && c ? "+" : ""}{usd(v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <div className={`mt-4 rounded-2xl px-4 py-3 text-sm ${ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"}`}>
          Lowest point: <b className="tabular-nums">{usd(result.low_point.balance)}</b> on {day(result.low_point.date)}
          {ok ? `, above your ${k(sla.cushion)} cushion.` : `. You want at least ${k(sla.cushion)} in the bank, so raise ${k(sla.toRaise)} first.`}
          {sla.addedLater > 0 && ` ${k(sla.addedLater)} of this order is due after the 30-day window.`}
        </div>
        <div className="mt-4 rounded-2xl bg-white p-3 ring-1 ring-cream-300"><PlanChart result={result} recommended={recResult} /></div>
        <p className="mt-1.5 text-[11px] text-muted">Green: sales in. Red: invoices on their 30-day due dates. Line: your balance (dashed is our recommended plan).</p>
      </div>

      <div className="mt-5 px-5 pb-5 sm:px-6">
        <h3 className="text-sm font-bold text-ink">{ok ? "Free up more cash from old stock" : `Sell old stock to raise ${k(sla.toRaise)}`}</h3>
        <p className="mt-0.5 text-xs text-muted">{ok ? "These sit on your shelf the longest. A small markdown turns them into cash for the next order." : "Run these down until the new plan is safe, or trim the order now."}</p>
        <ul className="mt-2 divide-y divide-cream-200 overflow-hidden rounded-2xl bg-white ring-1 ring-cream-300">
          {slow.map((l) => (
            <li key={l.sku} className="flex items-center gap-3 px-3 py-2.5">
              <Bottle name={l.name} sku={l.sku} className="h-10 w-6" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">{l.name}</div>
                <div className="text-[11px] text-muted">{l.stock} on hand · {l.weeks_of_stock} wks of stock{l.tags?.[0] ? ` · ${l.tags[0].text}` : ""}</div>
              </div>
              <div className="text-right text-xs tabular-nums">
                <div className="font-bold text-ink"><s className="font-medium text-muted">${l.price}</s> ${l.sale_price}</div>
                <div className="text-emerald-700">+{usd(l.stock * l.sale_price)}</div>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted">Selling these down brings in about <b className="text-ink">{usd(raise)}</b>{!ok && (raise >= sla.toRaise ? ", enough to cover the gap." : `. Still ${k(sla.toRaise - raise)} short, so trim the order too.`)}{ok && "."}</span>
          {!ok && <button onClick={fix} className="press rounded-full bg-wine-800 px-4 py-2 text-xs font-semibold text-cream-50">Trim order to fit ({usd(fixed.order_cost)})</button>}
        </div>
      </div>
      <Next onClick={next} sub={`Health ${result.score}/100`}>{ok ? "Looks good, send it" : "Send anyway"}</Next>
    </StepCard>
  );
}

/* ---------------- 4. Send ---------------- */
function SendStep({ ctx, result, sent, send }) {
  const bySupplier = {};
  for (const w of result.wines.filter((x) => x.cases > 0)) (bySupplier[w.supplier] ||= []).push(w);
  const due = Object.fromEntries(result.new_invoices.map((i) => [i.supplier, i.due_on]));
  return (
    <StepCard n={4} kicker="Approve" tone="dark" title={sent ? "Order sent." : `Send ${Object.keys(bySupplier).length} orders, ${usd(result.order_cost)}`}
      sub={sent ? "Your agent will pay each invoice on its due date. Payments are mocked in this demo." : "One tap. Each supplier gets its order, and each invoice is scheduled for its 30-day due date."}>
      <ul className="mt-4 space-y-2 px-5 sm:px-6">
        {Object.entries(bySupplier).map(([s, ws]) => (
          <li key={s} className="flex items-center justify-between gap-3 rounded-2xl bg-wine-900/60 px-4 py-3 ring-1 ring-wine-800">
            <div className="min-w-0">
              <div className="truncate font-semibold">{s}</div>
              <div className="text-xs text-cream-200">{ws.reduce((n, w) => n + w.cases, 0)} cases · pay by {due[s] ? day(due[s]) : "30 days"}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold tabular-nums">{usd(ws.reduce((n, w) => n + w.cost, 0))}</span>
              {sent && <span className="pop grid h-6 w-6 place-items-center rounded-full bg-emerald-400 text-xs font-bold text-wine-950">✓</span>}
            </div>
          </li>
        ))}
      </ul>
      <div className="px-4 py-4 sm:px-5">
        {sent ? (
          <p className="rounded-2xl bg-cream-50/10 px-4 py-3 text-sm text-cream-100">Done. Come back next week and the plan starts from what actually sold.</p>
        ) : (
          <button onClick={send} className="press flex h-14 w-full items-center justify-center rounded-2xl bg-cream-50 text-lg font-bold text-wine-900 shadow-lg hover:bg-white">
            Approve and send
          </button>
        )}
        <p className="mt-2 text-center text-[11px] text-cream-200/80">Sample data. Payments are mocked.</p>
      </div>
    </StepCard>
  );
}
