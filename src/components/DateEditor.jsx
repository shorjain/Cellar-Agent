// Edit for payment cards (pick the pay date, never after the 30-day due date)
// and cash-guard cards (how long to hold non-essential reorders).
import { useState } from "react";
import { Sheet } from "./OrderEditor.jsx";
import { addDays } from "../../shared/schema.js";
import { fmtDay, todayNY } from "../lib/format.js";

export default function DateEditor({ card, onSave, onClose }) {
  const p = card.payload || {};
  const isPayment = card.type === "payment";
  const today = todayNY();
  const max = isPayment ? p.invoice.due_on : undefined;
  const initial = isPayment ? p.pay_on || p.invoice.due_on : p.hold_until || addDays(p.low_point?.date || today, 2);
  const [day, setDay] = useState(initial);
  const late = isPayment && day > max;

  return (
    <Sheet title={isPayment ? "Change pay date" : "Adjust the plan"} onClose={onClose}>
      <p className="text-base text-muted">
        {isPayment
          ? `${p.invoice.supplier} invoice ${p.invoice.id}. NY law: it must be paid by ${fmtDay(max)} or the store goes on the delinquent list (COD only).`
          : `Hold non-essential reorders until this date so cash stays above zero through the low point on ${fmtDay(p.low_point.date)}.`}
      </p>
      <label className="mt-5 block text-xs font-semibold uppercase tracking-wide text-muted">
        {isPayment ? "Pay on" : "Hold reorders until"}
      </label>
      <input type="date" value={day} min={today} max={max} onChange={(e) => setDay(e.target.value)}
        className="mt-1 h-14 w-full rounded-xl border border-cream-300 bg-white px-3 text-lg" />
      {late && <p className="mt-2 text-sm font-semibold text-red-700">That is after the due date. Pick {fmtDay(max)} or earlier.</p>}
      <div className="mt-6 flex gap-2">
        <button onClick={onClose} className="h-14 rounded-xl px-5 text-lg font-medium text-muted">Cancel</button>
        <button disabled={!day || late}
          onClick={() => onSave({ payload: { ...p, [isPayment ? "pay_on" : "hold_until"]: day }, amount: card.amount })}
          className="h-14 flex-1 rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 disabled:opacity-40">
          Save
        </button>
      </div>
    </Sheet>
  );
}
