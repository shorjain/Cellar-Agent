// Pricing + time helpers shared by the browser and the functions.
// The server always re-prices, so the browser total is only a preview.
import business from "./business.config.js";

const round = (n) => Math.round(n * 100) / 100;

// "HH:MM" of `date` in the business's timezone
export function localHHMM(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: business.hours.timezone,
  }).format(date);
}

// "YYYY-MM-DD" of `date` in the business's timezone (late-night orders stay on the right day)
export function localDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: business.hours.timezone }).format(date);
}

export const toMin = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const fromMin = (m) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function isOpenNow(date = new Date(), forcedClosed = false) {
  if (forcedClosed) return false;
  const now = toMin(localHHMM(date));
  return now >= toMin(business.hours.open) && now <= toMin(business.hours.close);
}

export function dealIsLive(deal, date = new Date(), overrides = {}) {
  const on = overrides[deal.id] ?? deal.active;
  if (!on) return false;
  const now = toMin(localHHMM(date));
  if (deal.before && now >= toMin(deal.before)) return false;
  if (deal.after && now < toMin(deal.after)) return false;
  return true;
}

// Upcoming pickup slots ("HH:MM") for today
export function pickupSlots(date = new Date()) {
  const { slotMinutes, leadMinutes } = business.pickup;
  const now = toMin(localHHMM(date)) + leadMinutes;
  const start = Math.max(Math.ceil(now / slotMinutes) * slotMinutes, toMin(business.hours.open));
  const end = toMin(business.hours.close);
  const out = [];
  for (let m = start; m <= end && out.length < 24; m += slotMinutes) out.push(fromMin(m));
  return out;
}

/**
 * items: [{ id, qty }]
 * opts: { date, isMember, dealOverrides, soldOut: {id:true} }
 */
export function priceOrder(items, { date = new Date(), isMember = false, dealOverrides = {}, soldOut = {} } = {}) {
  const byId = Object.fromEntries(business.menu.map((m) => [m.id, m]));
  const lines = [];
  const errors = [];
  for (const { id, qty } of items || []) {
    const item = byId[id];
    const q = Math.max(0, Math.min(20, Math.floor(Number(qty) || 0)));
    if (!item || !q) continue;
    if (soldOut[id]) errors.push(`${item.name} is sold out`);
    lines.push({ id, name: item.name, category: item.category, qty: q, unit: item.price });
  }

  const discounts = [];
  const liveDeals = business.deals.filter((d) => dealIsLive(d, date, dealOverrides));

  for (const d of liveDeals) {
    if (d.type === "item_price") {
      const line = lines.find((l) => l.id === d.itemId);
      if (line && d.price < line.unit) {
        discounts.push({ label: d.title, amount: round((line.unit - d.price) * line.qty) });
      }
    } else if (d.type === "category_off") {
      const n = lines.filter((l) => l.category === d.category).reduce((s, l) => s + l.qty, 0);
      if (n) discounts.push({ label: d.title, amount: round(n * d.amount) });
    } else if (d.type === "percent") {
      const sub = lines.reduce((s, l) => s + l.unit * l.qty, 0);
      discounts.push({ label: d.title, amount: round((sub * d.percent) / 100) });
    }
  }

  const m = business.membership;
  if (isMember && m.enabled) {
    if (m.freeDrinkWithCategory) {
      const mains = lines.filter((l) => l.category === m.freeDrinkWithCategory).reduce((s, l) => s + l.qty, 0);
      const drinks = lines.filter((l) => l.category === "Drinks").flatMap((l) => Array(l.qty).fill(l.unit)).sort((a, b) => b - a);
      const free = drinks.slice(0, mains).reduce((s, p) => s + p, 0);
      if (free) discounts.push({ label: `${m.name}: free drink`, amount: round(free) });
    }
    const sub = lines.reduce((s, l) => s + l.unit * l.qty, 0) - discounts.reduce((s, d) => s + d.amount, 0);
    if (m.percentOff) discounts.push({ label: `${m.name}: ${m.percentOff}% off`, amount: round((sub * m.percentOff) / 100) });
  }

  const subtotal = round(lines.reduce((s, l) => s + l.unit * l.qty, 0));
  const discount = round(Math.min(subtotal, discounts.reduce((s, d) => s + d.amount, 0)));
  const total = round(subtotal - discount);
  const stamps = business.loyalty.enabled && lines.length ? (isMember ? m.stampMultiplier || 1 : 1) : 0;
  return { lines, discounts, subtotal, discount, total, stamps, errors };
}

export const money = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: business.currency }).format(n);

export const normalizePhone = (p) => String(p || "").replace(/\D/g, "").slice(-10);
