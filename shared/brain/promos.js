// Wines that need to move, with a suggested discount each, as one "promotions" card.
// A wine qualifies when it has real stock and is slow for that stock (weeks of stock at the recent pace),
// or sits in a category String sees trending down in NYC, or a nearby shop sells it for less. Items in the
// current order are excluded. Discounts never take a wine's gross margin below MIN_MARGIN.
// The card carries a ready-to-edit newsletter draft; sending is a demo no-op in the UI.
import { addDays, r2, fmtDay } from "./util.js";

const WINE = new Set(["wine_red", "wine_white", "rose", "sparkling"]);
const MIN_STOCK = 6;
export const MIN_MARGIN = 0.2; // gross margin floor: (sale - cost) / sale >= 20%
const MAX_LINES = 5;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const CAT = { wine_red: "Red", wine_white: "White", rose: "Rosé", sparkling: "Sparkling" };

/** Round down to a .99 shelf price. */
const toShelf = (n) => { const f = Math.floor(n); return r2(n - f >= 0.99 ? f + 0.99 : f - 0.01); };

export function buildPromo({ catalog, data, signals, competitor, order, today }) {
  const sk = Object.fromEntries((data.skus || []).map((s) => [s.sku, s]));
  const inOrder = new Set((order?.lines || []).map((l) => l.sku));
  const catTrend = {};
  for (const t of signals) if (!t.sku && t.score <= -0.3 && (!catTrend[t.category] || t.score < catTrend[t.category].score)) catTrend[t.category] = t;
  const matches = Object.fromEntries((competitor?.price_matches || []).map((m) => [m.sku, m]));

  const lines = [];
  for (const p of catalog) {
    const s = sk[p.sku];
    if (!WINE.has(p.category) || inOrder.has(p.sku) || !s || p.stock < MIN_STOCK || !(p.price > 0)) continue;
    // Never discount what the order flags ▲ (last year these weeks sold >= 1.3x the recent pace).
    if (s.per_day_last_8w > 0 && (s.per_day_next_4w_last_year || 0) >= 1.3 * s.per_day_last_8w) continue;
    // Weeks of stock at the HIGHER of the recent pace and last year's pace for these weeks, so a wine that's about
    // to pick up (the order's ▲ rule) isn't flagged as slow just because the last 8 weeks were quiet.
    const perWeek = Math.max(s.per_day_last_8w || 0, s.per_day_next_4w_last_year || 0) * 7;
    const weeks = perWeek > 0 ? p.stock / perWeek : null;
    const trend = catTrend[p.category];
    const m = matches[p.sku];
    const cheaperNearby = m && m.diff > 0 ? m : null; // diff > 0: they're cheaper
    const slow = weeks == null ? p.stock >= 12 : weeks >= 5;
    if (!slow && !(trend && (weeks == null || weeks >= 3)) && !cheaperNearby) continue;

    let pct = weeks == null || weeks >= 8 ? 20 : weeks >= 6 ? 15 : 10;
    if (trend) pct += 5;
    let sale = toShelf(p.price * (1 - pct / 100));
    const floor = (p.cost || 0) / (1 - MIN_MARGIN);
    while (sale < floor && pct > 5) { pct -= 5; sale = toShelf(p.price * (1 - pct / 100)); }
    if (sale < floor || sale >= p.price) continue;

    const tags = [];
    if (weeks == null) tags.push({ kind: "slow", text: "No sales in 8 weeks", source: "Your sales file" });
    else if (slow) tags.push({ kind: "slow", text: `${Math.round(weeks)} weeks of stock`, detail: `${p.stock} bottles on hand last about ${Math.round(weeks)} weeks, even at last year's pace for these weeks`, source: "Your sales file" });
    if (trend) tags.push({ kind: "trend", text: `${CAT[p.category] || p.category} trending down in NYC`, source: `String · ${host(trend.source_url)}`, url: trend.source_url, detail: trend.reason });
    if (cheaperNearby) tags.push({ kind: "price", text: `${cheaperNearby.store.split(" ")[0]} sells it for $${cheaperNearby.their_price}`, source: `String · ${host(cheaperNearby.url)}`, url: cheaperNearby.url });

    lines.push({
      sku: p.sku, name: p.name, category: p.category, stock: p.stock,
      price: p.price, sale_price: sale, discount_pct: pct, cost: p.cost,
      weeks_of_stock: weeks == null ? null : r2(weeks),
      cash_tied: Math.round(p.stock * (p.cost || 0)),
      score: (weeks == null ? 12 : weeks) + (trend ? 4 : 0) + (cheaperNearby ? 3 : 0),
      tags,
    });
  }
  lines.sort((a, b) => b.score - a.score);
  const picked = lines.slice(0, MAX_LINES).map(({ score, ...l }) => l);
  if (!picked.length) return null;
  const until = addDays(today, 7);
  return { lines: picked, ...promoImpact(picked), until, min_margin: MIN_MARGIN, email: draftEmail(picked, until) };
}

export function draftEmail(lines, until) {
  const subject = `On sale this week: ${lines.length} bottle${lines.length === 1 ? "" : "s"} we love`;
  const body = [
    "Hi there,",
    "",
    `A few bottles from our shelves are on sale through ${fmtDay(until)}:`,
    "",
    ...lines.map((l) => `• ${l.name}: $${l.sale_price.toFixed(2)} (was $${l.price.toFixed(2)})`),
    "",
    "Stop by, or reply to this email and we'll set a bottle aside for you.",
    "",
    "Cheers,",
    "The shop",
  ].join("\n");
  return { subject, body };
}

export function promoCard(promo, { today, now }) {
  if (!promo) return null;
  const n = promo.lines.length;
  return {
    id: `promo-${today}-${promo.lines.map((l) => l.sku).join(".")}`,
    type: "promo",
    title: `Put ${n} wine${n === 1 ? "" : "s"} on sale`,
    body: `${n} slow wine${n === 1 ? "" : "s"}, $${Math.round(promo.cash_tied || 0).toLocaleString("en-US")} tied up in stock.`,
    amount: promo.cash_tied,
    actions: ["approve", "skip"],
    payload: promo,
    created_at: now,
    status: "pending",
  };
}

/** The two numbers on the card: cash tied up in these bottles, and their combined gross margin at regular vs
 *  sale prices (weighted by bottles on hand). */
export function promoImpact(lines) {
  let cost = 0, regular = 0, sale = 0;
  for (const l of lines) { cost += l.stock * (l.cost || 0); regular += l.stock * l.price; sale += l.stock * l.sale_price; }
  const pct = (rev) => (rev > 0 ? Math.round(((rev - cost) / rev) * 1000) / 10 : null);
  return { cash_tied: Math.round(cost), margin_before: pct(regular), margin_after: pct(sale) };
}
