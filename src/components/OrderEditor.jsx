// Full-screen order editor: change cases and supplier per line, see totals and minimums live.
import { useState } from "react";
import { offersFor, withTotal, bySupplier, orderTotal } from "../lib/orders.js";
import { usd } from "../lib/format.js";

export default function OrderEditor({ card, onSave, onClose }) {
  const [lines, setLines] = useState(card.payload.lines.map((l) => ({ ...l })));
  const set = (sku, patch) => setLines((ls) => ls.map((l) => (l.sku === sku ? withTotal({ ...l, ...patch }) : l)));
  const groups = bySupplier(lines);
  const total = orderTotal(lines);

  const save = () => {
    const kept = lines.map(withTotal);
    const items = kept.filter((l) => l.cases > 0).length;
    // Keep the agent's headline but make its item count and dollar figure match the edit
    const title = card.title
      .replace(/\d+ items?/, `${items} item${items === 1 ? "" : "s"}`)
      .replace(/\$[\d,]+(\.\d+)?(?!.*\$)/, usd(total));
    onSave({ payload: { ...card.payload, lines: kept, by_supplier: bySupplier(kept) }, amount: total, title });
  };

  return (
    <Sheet title="Edit order" onClose={onClose}>
      <ul className="space-y-3">
        {lines.map((l) => {
          const offers = offersFor(l.sku);
          if (!offers.some((o) => o.supplier === l.supplier))
            offers.unshift({ supplier: l.supplier, price_per_btl: l.unit_price, case_size: l.case_size });
          return (
            <li key={l.sku} className={`rounded-2xl border border-cream-300 bg-cream-50 p-4 ${l.cases ? "" : "opacity-60"}`}>
              <div className="font-semibold">{l.name}</div>
              <div className="text-sm text-muted">{l.reason}</div>

              <label className="mt-3 block text-xs font-semibold uppercase tracking-wide text-muted">Supplier</label>
              <select value={l.supplier}
                onChange={(e) => {
                  const o = offers.find((x) => x.supplier === e.target.value);
                  set(l.sku, { supplier: o.supplier, unit_price: o.price_per_btl, case_size: o.case_size });
                }}
                className="mt-1 h-12 w-full rounded-xl border border-cream-300 bg-white px-3 text-base">
                {offers.map((o) => (
                  <option key={o.supplier} value={o.supplier}>
                    {o.supplier} · {usd(o.price_per_btl, true)}/btl{o === offers[0] ? " (cheapest)" : ""}
                  </option>
                ))}
              </select>

              <div className="mt-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Step label="One case fewer" onClick={() => set(l.sku, { cases: Math.max(0, l.cases - 1) })}>−</Step>
                  <div className="w-20 text-center">
                    <div className="text-2xl font-bold tabular-nums">{l.cases}</div>
                    <div className="text-xs text-muted">cases of {l.case_size}</div>
                  </div>
                  <Step label="One case more" onClick={() => set(l.sku, { cases: l.cases + 1 })}>+</Step>
                </div>
                <div className="text-lg font-semibold tabular-nums">{usd(l.cases * l.case_size * l.unit_price)}</div>
              </div>
            </li>
          );
        })}
      </ul>

      <section className="mt-5 rounded-2xl bg-cream-200 p-4">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">By supplier</h3>
        <ul className="mt-2 space-y-1">
          {groups.map((g) => (
            <li key={g.supplier} className="flex justify-between gap-2 text-sm">
              <span>{g.supplier}</span>
              <span className={`tabular-nums ${g.meets_min ? "" : "text-amber-800"}`}>
                {usd(g.total)}{g.meets_min ? "" : ` (min ${usd(g.min_order_usd)})`}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex justify-between border-t border-cream-300 pt-3 text-lg font-bold">
          <span>Total</span>
          <span className="tabular-nums">{usd(total)}</span>
        </div>
      </section>

      <div className="sticky bottom-0 -mx-4 mt-5 flex gap-2 bg-cream-100/95 px-4 py-4 backdrop-blur">
        <button onClick={onClose} className="h-14 rounded-xl px-5 text-lg font-medium text-muted">Cancel</button>
        <button onClick={save} disabled={total === 0}
          className="h-14 flex-1 rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 disabled:opacity-40">
          Save changes
        </button>
      </div>
    </Sheet>
  );
}

function Step({ children, label, onClick }) {
  return (
    <button aria-label={label} onClick={onClick}
      className="h-12 w-12 rounded-full border-2 border-wine-800 text-2xl font-semibold text-wine-800 active:bg-wine-50">
      {children}
    </button>
  );
}

export function Sheet({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-cream-100" role="dialog" aria-modal="true" aria-label={title}>
      <div className="mx-auto max-w-xl px-4 pb-4">
        <header className="sticky top-0 z-10 -mx-4 flex items-center justify-between bg-cream-100/95 px-4 py-4 backdrop-blur">
          <h2 className="font-display text-2xl text-wine-950">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="h-11 w-11 rounded-full text-2xl text-muted active:bg-cream-200">×</button>
        </header>
        {children}
      </div>
    </div>
  );
}
