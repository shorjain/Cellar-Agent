// UI-side order helpers: recompute an edited order and turn an approved order into invoices.
// Invoice due date follows the NY SLA rule from shared/schema.js: due_on = delivered_on + 30 days.
import { addDays, dueOn } from "../../shared/schema.js";
import suppliers from "../../data/suppliers.json";
import supplierPrices from "../../data/supplier_prices.json";
import { round2, todayNY, nowHHMM, usd } from "./format.js";

export const supplierMeta = (name) => suppliers.find((s) => s.supplier === name);

/** All supplier offers for a SKU, cheapest first. */
export const offersFor = (sku) =>
  supplierPrices.filter((p) => p.sku === sku).sort((a, b) => a.price_per_btl - b.price_per_btl);

const minOrder = (supplier, sku) =>
  supplierMeta(supplier)?.min_order_usd ?? supplierPrices.find((p) => p.supplier === supplier && p.sku === sku)?.min_order_usd ?? 0;

export const withTotal = (line) => ({ ...line, total: round2(line.cases * line.case_size * line.unit_price) });

/** Per-supplier totals with the distributor's minimum order check. */
export function bySupplier(lines) {
  const groups = new Map();
  for (const l of lines) {
    if (!l.cases) continue;
    const g = groups.get(l.supplier) || { supplier: l.supplier, total: 0, min_order_usd: minOrder(l.supplier, l.sku) };
    g.total = round2(g.total + l.total);
    groups.set(l.supplier, g);
  }
  return [...groups.values()].map((g) => ({ ...g, meets_min: g.total >= g.min_order_usd }));
}

export const orderTotal = (lines) => round2(lines.reduce((s, l) => s + (l.cases ? l.total : 0), 0));

/** Persist an inline cart edit with the same totals used for approval and supplier invoices. */
export function editOrderQuantity(card, sku, cases) {
  if (!Number.isSafeInteger(cases) || cases < 0) return null;
  const lines = card.payload.lines.map((line) => line.sku === sku ? withTotal({ ...line, cases }) : line);
  const total = orderTotal(lines);
  const count = lines.filter((line) => line.cases > 0).length;
  return {
    payload: { ...card.payload, lines, total, by_supplier: bySupplier(lines) },
    amount: total,
    title: card.title.replace(/\d+ items?/, `${count} item${count === 1 ? "" : "s"}`).replace(/\$[\d,]+(\.\d+)?(?!.*\$)/, usd(total)),
  };
}

/**
 * One invoice per supplier. Orders placed after a supplier's cutoff go out the next day.
 * @returns {import("../../shared/schema.js").Invoice[]}
 */
export function invoicesFromOrder(cardId, lines, orderedOn = todayNY(), now = nowHHMM()) {
  return bySupplier(lines).map((g, i) => {
    const meta = supplierMeta(g.supplier) || {};
    const sendDay = meta.cutoff_time && now > meta.cutoff_time ? addDays(orderedOn, 1) : orderedOn;
    const delivered_on = addDays(sendDay, meta.delivery_days ?? 1);
    return {
      id: `INV-${cardId.replace(/^card-/, "").toUpperCase()}-${i + 1}`,
      supplier: g.supplier,
      amount: g.total,
      delivered_on,
      due_on: dueOn(delivered_on),
      status: "scheduled",
      source_card: cardId,
    };
  });
}
