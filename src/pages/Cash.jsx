// Cash: money set aside for suppliers (sales in, invoices out), the sales forecast, and supplier prices.
import { useEffect, useMemo, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { loadFeedState } from "../lib/feedStore.js";
import { projectCash, kusd } from "../lib/cashView.js";
import { usd, fmtDay } from "../lib/format.js";
import CashChart from "../components/CashChart.jsx";
import BillCalendar from "../components/BillCalendar.jsx";
import ForecastChart, { RAINY } from "../components/ForecastChart.jsx";
import PriceList from "../components/PriceList.jsx";
import EmptyState, { notReady } from "../components/EmptyState.jsx";
import { navigate } from "../App.jsx";

export default function Cash() {
  const [cash, setCash] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [day, setDay] = useState(null);
  const [fday, setFday] = useState(null);
  useEffect(() => {
    cellar.cash().then((c) => (notReady(c) ? setBlocked(c) : setCash(c)));
    cellar.forecast().then((f) => !notReady(f) && setForecast(f));
  }, []);
  const view = useMemo(() => (cash ? projectCash(cash, loadFeedState()) : null), [cash]);
  useEffect(() => { if (view && !day) setDay(view.low.date); }, [view, day]);
  useEffect(() => {
    if (forecast && !fday) setFday((forecast.days.find((d) => d.weather.precip_prob >= RAINY) || forecast.days[0]).date);
  }, [forecast, fday]);

  const sel = view?.days.find((d) => d.date === day);
  const fsel = forecast?.days.find((d) => d.date === fday);

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6">
      <header className="flex items-center justify-between">
        <div>
          <button onClick={() => navigate("/")} className="text-sm font-semibold text-wine-700">‹ Feed</button>
          <h1 className="font-display text-3xl text-wine-950">Cash by day</h1>
        </div>
      </header>

      {blocked && <EmptyState data={blocked} />}
      {!view && !blocked && <p className="mt-8 text-muted">Loading…</p>}
      {view && (
        <>
          <section className="mt-6">
            <div className="text-sm font-medium text-muted">Lowest money for suppliers, next {view.days.length} days</div>
            <div className={`text-5xl font-bold ${view.low.balance < view.cushion ? "text-red-700" : "text-ink"}`}>{usd(view.low.balance)}</div>
            <div className="mt-1 text-base text-muted">
              {fmtDay(view.low.date)}
              {view.low.balance < view.cushion && <span className="font-semibold text-red-700"> · {usd(view.cushion - view.low.balance)} under cushion</span>}
            </div>
          </section>

          <Card title="Money for suppliers">
            <CashChart days={view.days} cushion={view.cushion} selected={day} onSelect={setDay} />
            <p className="mt-1 text-xs text-muted">Sales coming in (the part you keep for suppliers) minus bills on their due dates. Cushion = safety buffer ({usd(view.cushion)}).</p>
          </Card>

          <Card title="Bills">
            <BillCalendar days={view.days} cushion={view.cushion} selected={day} onSelect={setDay} />
            {sel && <DayDetail day={sel} cushion={view.cushion} />}
            {view.later.length > 0 && (
              <p className="mt-3 text-sm text-muted">
                Also due after {fmtDay(view.days.at(-1).date)}: {view.later.map((i) => `${i.supplier} ${usd(i.amount)} (${fmtDay(i.due_on)})`).join(", ")}
              </p>
            )}
          </Card>
        </>
      )}

      {forecast && (
        <Card title="Sales forecast">
          <ForecastChart days={forecast.days} selected={fday} onSelect={setFday} />
          {fsel && (
            <div className="mt-3 rounded-xl bg-cream-100 p-3">
              <div className="flex items-baseline justify-between">
                <span className="font-semibold">{fmtDay(fsel.date)}</span>
                <span className="text-lg font-bold">{usd(fsel.revenue)}</span>
              </div>
              <div className="mt-1 text-sm text-muted">
                Walk-in {usd(fsel.walkin)} · Online {usd(fsel.online)}{fsel.private ? ` · Private ${usd(fsel.private)}` : ""} · {fsel.weather.precip_prob}% rain · {fsel.weather.temp}°F
              </div>
              <div className="mt-1 text-sm">{fsel.why}</div>
            </div>
          )}
        </Card>
      )}

      <Card title="Suppliers & prices">
        <PriceList products={cellar.products()} prices={cellar.supplierPrices()} />
      </Card>
    </main>
  );
}

function Card({ title, children }) {
  return (
    <section className="mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-sm">
      <h2 className="mb-3 font-display text-xl text-wine-950">{title}</h2>
      {children}
    </section>
  );
}

function DayDetail({ day, cushion }) {
  const short = day.balance < cushion;
  return (
    <div className={`mt-3 rounded-xl p-3 ${short ? "bg-red-50" : "bg-cream-100"}`}>
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">{fmtDay(day.date)}</span>
        <span className={`text-lg font-bold tabular-nums ${short ? "text-red-700" : ""}`}>{usd(day.balance)} for suppliers</span>
      </div>
      {day.payments.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Nothing due. Sales in: {kusd(day.inflow)}.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {day.payments.map((p, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {p.kind === "invoice" ? p.supplier : p.label}
                {p.fromApproval && <span className="ml-1.5 rounded bg-wine-100 px-1.5 text-xs text-wine-800">your order</span>}
                {p.status === "approved" && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 text-xs text-emerald-900">approved</span>}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{usd(p.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
