import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { mergeInvoices } from "../lib/invoices.js";
import { usd, fmtDay } from "../lib/format.js";

const compactUSD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const dateKey = (date) => date.toISOString().slice(0, 10);

export default function BillsCalendar({ today, invoices, feed, byInvoice }) {
  const [cash, setCash] = useState(null);
  const [month, setMonth] = useState(() => today.slice(0, 7));
  useEffect(() => {
    let active = true;
    cellar.cash().then((data) => { if (active) setCash(data); });
    return () => { active = false; };
  }, []);

  const bills = mergeInvoices([...invoices, ...(cash?.invoices || []), ...(cash?.later || [])], feed, byInvoice);
  const byDate = new Map();
  for (const bill of bills) {
    if (!byDate.has(bill.due_on)) byDate.set(bill.due_on, []);
    byDate.get(bill.due_on).push(bill);
  }
  const paid = (bill) => bill.status === "paid" || bill.status === "approved";
  const first = new Date(`${month}-01T00:00:00Z`);
  const year = first.getUTCFullYear(), index = first.getUTCMonth();
  const count = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const cells = Math.ceil((first.getUTCDay() + count) / 7) * 7;
  const moveMonth = (offset) => {
    const next = dateKey(new Date(Date.UTC(year, index + offset, 1)));
    setMonth(next.slice(0, 7));
  };

  return (
    <section aria-label="Bills due calendar" className="border-t border-cream-200 px-5 py-5">
      <h2 className="text-lg font-bold text-ink">Bills calendar</h2>
      <div className="mt-3 flex items-center justify-between">
        <button onClick={() => moveMonth(-1)} aria-label="Previous month" className="h-10 w-10 rounded-full text-xl text-sky-900 hover:bg-sky-50">‹</button>
        <h3 aria-live="polite" className="font-semibold text-ink">{first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
        <button onClick={() => moveMonth(1)} aria-label="Next month" className="h-10 w-10 rounded-full text-xl text-sky-900 hover:bg-sky-50">›</button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-muted">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span key={day} className="py-2">{day}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: cells }, (_, cell) => {
          const day = cell - first.getUTCDay() + 1;
          if (day < 1 || day > count) return <div key={cell} />;
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const due = (byDate.get(date) || []).filter((bill) => !paid(bill));
          const total = due.reduce((sum, bill) => sum + bill.amount, 0);
          const label = `${fmtDay(date)}, ${due.length} bills due${due.length ? `, ${usd(total, true)}` : ""}`;
          return (
            <div key={cell} role="img" aria-current={date === today ? "date" : undefined} aria-label={label} title={label}
              className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-sm ${date === today ? "bg-sky-800 font-bold text-white" : due.length ? "bg-sky-50 text-sky-900" : "text-ink"}`}>
              <span>{day}</span>
              <span className="h-4 text-[10px] font-bold leading-4 tabular-nums sm:text-xs">{due.length ? compactUSD.format(total) : ""}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">Total bills due each day</p>
      {!cash && <p className="mt-3 text-xs text-muted">Loading all bills…</p>}
      {(cash?.offline || cash?.empty) && <p className="mt-3 text-xs text-muted">Showing available bills. The full calendar could not be loaded.</p>}
    </section>
  );
}
