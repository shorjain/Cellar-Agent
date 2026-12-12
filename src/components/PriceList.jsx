// Suppliers & prices: cheapest distributor per item; tap a row for every quote.
import { useState } from "react";
import { usd } from "../lib/format.js";

export default function PriceList({ products, prices }) {
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const rows = products
    .map((p) => ({ ...p, offers: prices.filter((o) => o.sku === p.sku).sort((a, b) => a.price_per_btl - b.price_per_btl) }))
    .filter((p) => p.offers.length)
    .sort((a, b) => a.name.localeCompare(b.name));
  const shown = all ? rows : rows.slice(0, 8);
  const checked = prices.map((p) => p.scraped_at).sort().at(-1);
  const suppliers = new Set(prices.map((p) => p.supplier)).size;
  const isEst = (o) => o.price_basis === "est_from_nyc_retail";
  const anyEst = prices.some(isEst);

  return (
    <div>
      <p className="text-sm text-muted">
        {suppliers} distributors{checked && ` · checked ${new Date(checked).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })}`}
      </p>
      {anyEst && <p className="mt-1 text-xs text-muted">"est." = estimated from NYC market prices</p>}
      <ul className="mt-3 divide-y divide-cream-300 rounded-2xl border border-cream-300 bg-cream-50">
        {shown.map((p) => {
          const [best, next] = p.offers;
          const isOpen = open === p.sku;
          return (
            <li key={p.sku}>
              <button onClick={() => setOpen(isOpen ? null : p.sku)} aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
                <div className="min-w-0">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="truncate text-sm text-muted">{best.supplier}{next && ` · saves ${usd(next.price_per_btl - best.price_per_btl, true)}/btl`}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-semibold tabular-nums">{usd(best.price_per_btl, true)}</div>
                  <div className="text-xs text-muted">{isEst(best) ? "est. per btl" : "per btl"}</div>
                </div>
              </button>
              {isOpen && (
                <table className="mx-4 mb-3 w-[calc(100%-2rem)] text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-muted">
                      <th className="py-1 font-semibold">Supplier</th>
                      <th className="py-1 text-right font-semibold">$/btl</th>
                      <th className="py-1 text-right font-semibold">Min</th>
                      <th className="py-1 text-right font-semibold">Ships</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {p.offers.map((o) => (
                      <tr key={o.supplier} className="border-t border-cream-200">
                        <td className="py-1.5 pr-2">
                          {o.source_url ? <a className="underline decoration-cream-300" href={o.source_url} target="_blank" rel="noreferrer">{o.supplier}</a> : o.supplier}
                        </td>
                        <td className="py-1.5 text-right">{usd(o.price_per_btl, true)}{isEst(o) && <span className="text-muted"> est.</span>}</td>
                        <td className="py-1.5 text-right">{usd(o.min_order_usd)}</td>
                        <td className="py-1.5 text-right">{o.delivery_days}d</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > 8 && (
        <button onClick={() => setAll(!all)} className="mt-2 h-11 w-full rounded-xl text-sm font-semibold text-wine-800 active:bg-cream-200">
          {all ? "Show fewer" : `Show all ${rows.length} items`}
        </button>
      )}
    </div>
  );
}
