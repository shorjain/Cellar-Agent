// Calendar of what has to be paid each day. Red days: money for suppliers is under the cushion.
import { kusd } from "../lib/cashView.js";
import { addDays } from "../../shared/schema.js";
import { todayNY } from "../lib/format.js";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

export default function BillCalendar({ days, cushion, selected, onSelect }) {
  if (!days.length) return null;
  const byDate = Object.fromEntries(days.map((d) => [d.date, d]));
  const first = days[0].date;
  const start = addDays(first, -new Date(first + "T00:00:00Z").getUTCDay());
  const end = days.at(-1).date;
  const cells = [];
  for (let d = start; d <= end || cells.length % 7; d = addDays(d, 1)) cells.push(d);
  const today = todayNY();

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted">
        {WEEKDAYS.map((w, i) => <div key={i}>{w}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((date) => {
          const d = byDate[date];
          if (!d) return <div key={date} className="h-14 rounded-lg" />;
          const short = d.balance < cushion;
          const isSel = date === selected;
          return (
            <button key={date} onClick={() => onSelect(date)} aria-pressed={isSel}
              aria-label={`${date}${d.due ? `, ${kusd(d.due)} due` : ""}${short ? ", cash short" : ""}`}
              className={`flex h-14 flex-col items-center justify-start rounded-lg pt-1 text-xs transition
                ${short ? "bg-red-100 text-red-900" : d.due ? "bg-cream-200" : "bg-cream-50"}
                ${isSel ? "ring-2 ring-wine-800" : date === today ? "ring-1 ring-muted" : ""}`}>
              <span className="font-medium">{Number(date.slice(8))}</span>
              {d.due > 0 && <span className="mt-0.5 font-semibold tabular-nums">{kusd(d.due)}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-cream-200" /> Bills due</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-100 ring-1 ring-red-300" /> Under cushion</span>
      </div>
    </div>
  );
}
