// Order shop: the whole catalog as a store you restock from, with one live meter on top.
//
// The idea: on net-30 the distributor lends you the wine for 30 days. A bottle that sells before its invoice is due
// cost you nothing out of pocket; a bottle still on the shelf on bill day is paid from savings. So every case has a
// dollar value by its bill day, and the order as a whole either pays for itself or doesn't.
//
// shopContext() (server) turns one brain run into a small JSON picture of all wines: stock, price, cost, case size,
// arrival day and a demand rate (same formula as the order: skuDemand = same weeks last year x this year's forecast
// x trend signals, spread over the days like forecast revenue). Everything below it is pure and cheap, so the
// browser re-runs it on every click and on every hover.
import { skuDemand, arrivalDate } from "./order.js";
import { projectCash, orderInvoices } from "./cash.js";
import { addDays, daysBetween, r2, sum, clamp } from "./util.js";
import { regionOf } from "../regions.js";

export const SHOP_DAYS = 45; // forecast window: long enough to reach a bill due 30 days after a 1-3 day delivery
const DEFAULT_DELIVERY_DAYS = 2;
const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const SHOP_LABEL = { flatiron: "Flatiron Wines", chambers: "Chambers Street Wines" };

/**
 * Market research (data/market_trends.json, from String scrapes of nearby shops, trade press and Reddit) as
 * {news: {id: item}, regionSig: {region: TrendSignal-like}}. A region selling fast at a nearby shop nudges demand
 * for the wines from that region (score from the item's weight, so +7% to +15% through skuDemand's 0.2 x score).
 */
function research(market) {
  const news = {}, regionSig = {}, byRegion = {}, byCategory = {};
  for (const i of market?.items || []) {
    const sources = (i.sources || []).slice(0, 3).map((s) => ({ title: s.title, publisher: s.publisher || host(s.url), url: s.url, quote: s.quote || null }));
    news[i.id] = { id: i.id, kind: i.kind, title: i.title, detail: i.detail || "", stat: i.stat || "", direction: i.direction, about: i.region || i.theme || "", sources };
    if (i.region) (byRegion[i.region] ||= []).push(i.id);
    if (i.kind === "press" && i.category && i.direction !== "news") (byCategory[i.category] ||= []).push(i.id);
    if (i.kind === "nearby" && i.region && i.direction === "up") {
      const score = r2(clamp(0.25 * (i.weight || 0), 0, 0.75));
      if (!regionSig[i.region] || score > regionSig[i.region].score) {
        const who = SHOP_LABEL[i.id.split("-")[0]] || "a nearby shop";
        regionSig[i.region] = { score, reason: `${i.region} is selling fast at ${who}: ${i.detail}`, source_url: i.sources?.[0]?.url || null, news_id: i.id };
      }
    }
  }
  return { news, regionSig, byRegion, byCategory };
}

const norm = (s = "") => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * @param {object} o {today, nowMin, store, startingCash, forecastDays (extended), invoices, products, skuVelocity,
 *                    supplierPrices, signals, lyRevenue(nDays), sample}
 */
export function shopContext(o) {
  const { today, nowMin, store, products, skuVelocity, supplierPrices = [], signals = [] } = o;
  const days = o.forecastDays.slice(0, SHOP_DAYS);
  const fcRev = sum(days.map((d) => d.revenue));
  const ly = o.lyRevenue(days.length);
  const R = research(o.market);
  // join on sku first, then on the normalized name (sales files and catalogs name the same wine differently)
  const velBy = new Map(), velByName = new Map();
  for (const v of skuVelocity) { velBy.set(v.sku, v); velByName.set(norm(v.name), v); }
  const offersBy = new Map(), offersByName = new Map();
  const byName = new Map(products.map((p) => [p.sku, norm(p.name)]));
  for (const sp of supplierPrices) {
    (offersBy.get(sp.sku) || offersBy.set(sp.sku, []).get(sp.sku)).push(sp);
    const n = byName.get(sp.sku);
    if (n) (offersByName.get(n) || offersByName.set(n, []).get(n)).push(sp);
  }

  let matched = 0;
  const items = [];
  for (const p of products) {
    if (!p.price) continue;
    const v = velBy.get(p.sku) || velByName.get(norm(p.name));
    if (v) matched++;
    const offers = [...(offersBy.get(p.sku) || offersByName.get(norm(p.name)) || [])].sort((a, b) => a.price_per_btl - b.price_per_btl);
    const best = offers[0] || {
      supplier: "Your distributor", price_per_btl: p.cost, case_size: p.case_size || 12,
      cutoff_time: store.order?.cutoff_time || "16:00", delivery_days: DEFAULT_DELIVERY_DAYS, estimated: true,
    };
    const arrives = arrivalDate(today, nowMin, best);
    // a wine from a region that's selling fast nearby gets that region's signal (unless it has its own)
    const region = regionOf(p.name);
    const rSig = region && R.regionSig[region];
    const sigs = v && rSig && !signals.some((s) => s.sku === v.sku) ? [...signals, { sku: v.sku, category: p.category, ...rSig }] : signals;
    const dem = v ? skuDemand({ sku: v, forecastDays: days, lyRevenueWindow: ly, nDays: days.length, signals: sigs }) : { total: 0, sigMult: 1 };
    const catSigs = signals.filter((s) => !s.sku && s.category === p.category);
    const catSig = [...catSigs].sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0];
    items.push({
      sku: p.sku, name: p.name, category: p.category, stock: p.stock || 0,
      price: p.price, cost: r2(best.price_per_btl ?? p.cost), case_size: best.case_size || p.case_size || 12,
      supplier: best.supplier, cost_from: offers[0] ? "supplier" : "catalog",
      arrives, a: clamp(days.findIndex((d) => d.date >= arrives), 0, days.length - 1),
      // bottles per forecast dollar: demand on day i = k x revenue[i] (skuDemand spreads it that way)
      k: fcRev > 0 ? dem.total / fcRev : 0,
      trend: r2((dem.sigMult || 1) - 1),
      trend_reason: dem.skuSig?.reason || (dem.sigMult !== 1 ? catSig?.reason : null) || null,
      matched: !!v,
      why: whyOf({ v, region, dem, catSigs, catSig, R, category: p.category }),
    });
  }
  return {
    today, terms: store.payment_terms_days ?? 30, sample: !!o.sample,
    fee: store.card_fee_rate || 0, share: store.supplier_share ?? 1, cushion: store.cushion_usd ?? 0,
    starting_cash: o.startingCash,
    days: days.map((d) => ({ date: d.date, revenue: Math.round(d.revenue) })),
    invoices: o.invoices.filter((i) => i.status !== "paid" && i.status !== "failed")
      .map(({ id, supplier, amount, delivered_on, due_on, status }) => ({ id, supplier, amount, delivered_on, due_on, status })),
    // the store-wide season factor every wine's pace is scaled by (forecast vs the same days last year)
    season: { scale: ly > 0 ? r2(fcRev / ly) : 1, forecast: Math.round(fcRev), last_year: Math.round(ly) },
    news: R.news,
    matched, total: items.length, items,
  };
}

/**
 * The parts of one wine's demand estimate, for the card's "why" panel: base pace (which history it came from),
 * each trend adjustment with its source, and the research items about its region or category (news ids).
 */
function whyOf({ v, region, dem, catSigs, catSig, R, category }) {
  const lyRate = v?.per_day_next_4w_last_year ?? null, recent = v?.per_day_last_8w ?? null;
  const fromLy = lyRate > 0;
  const trend = [];
  if (dem.skuSig?.score) trend.push({ pct: r2(0.2 * dem.skuSig.score), reason: dem.skuSig.reason, url: dem.skuSig.source_url || null, news_id: dem.skuSig.news_id || null });
  const catSum = clamp(sum(catSigs.map((s) => s.score)), -1, 1);
  if (v && catSum) trend.push({ pct: r2(0.1 * catSum), reason: catSig.reason, url: catSig.source_url || null });
  const news = [...(region ? R.byRegion[region] || [] : []), ...(R.byCategory[category] || [])];
  return {
    region: region || null,
    base: v ? r2(fromLy ? lyRate : recent) : 0, base_from: v ? (fromLy ? "last_year" : "recent") : null,
    last_year: lyRate, recent,
    trend, news: [...new Set(news)].slice(0, 4),
  };
}

// ---------- per wine ----------

const demandOn = (ctx, it, i) => it.k * ctx.days[i].revenue;
const dueIdx = (ctx, it) => Math.min(ctx.days.length, it.a + ctx.terms);
const net = (ctx, it) => it.price * (1 - ctx.fee);

/** Demand before the order lands, and between landing and the bill's due date. Memoized on the item. */
export function windows(ctx, it) {
  if (it._w) return it._w;
  let before = 0, win = 0;
  for (let i = 0; i < dueIdx(ctx, it); i++) (i < it.a ? (before += demandOn(ctx, it, i)) : (win += demandOn(ctx, it, i)));
  const atArrival = Math.max(0, it.stock - before);
  Object.defineProperty(it, "_w", { value: { before, win, atArrival, room: win - atArrival }, enumerable: false });
  return it._w;
}

/** Bottles of an order of `units` that sell before its bill is due (the shelf's own stock sells first). */
export const soldInTime = (ctx, it, units) => clamp(windows(ctx, it).room, 0, units);

/**
 * What the next case does by its bill day, in dollars: the bottles of it that sell in time x price after card fees,
 * minus the case's cost. + it pays its own bill with money left over; - you front some of it from savings.
 */
export function nextCase(ctx, it, casesInCart = 0) {
  const have = casesInCart * it.case_size, cs = it.case_size;
  const sells = soldInTime(ctx, it, have + cs) - soldInTime(ctx, it, have);
  return { value: Math.round(sells * net(ctx, it) - cs * it.cost), sells: Math.round(sells * 10) / 10, covered: sells < 0.5 };
}

/** Days until the shelf is empty at the forecast pace (no order). null = lasts the whole window. */
export function runsOutIn(ctx, it) {
  if (it.stock <= 0) return 0;
  let left = it.stock;
  for (let i = 0; i < ctx.days.length; i++) { left -= demandOn(ctx, it, i); if (left < 0) return daysBetween(ctx.today, ctx.days[i].date); }
  return null;
}

/** Bottles a week at the forecast pace. */
export const perWeek = (ctx, it) => (7 * it.k * sum(ctx.days.map((d) => d.revenue))) / ctx.days.length;

// ---------- the order ----------

/** Day-by-day walk for one wine with `units` arriving: bottles of the order sold each day (the shelf sells first). */
function walk(ctx, it, units) {
  let shelf = it.stock, ord = 0;
  const fromOrder = new Array(ctx.days.length).fill(0), missed = new Array(ctx.days.length).fill(0);
  for (let i = 0; i < ctx.days.length; i++) {
    if (i === it.a) ord = units;
    const d = demandOn(ctx, it, i);
    const a = Math.min(shelf, d); shelf -= a;
    const b = Math.min(ord, d - a); ord -= b;
    fromOrder[i] = b; missed[i] = d - a - b;
  }
  return { fromOrder, missed };
}

/**
 * The meter for a cart ({[sku]: cases}).
 * bill        what this order's invoices total
 * back        what its bottles bring in before each bill is due (after card fees)
 * profit      margin on those bottles (back minus their cost)
 * savings     part of the bill paid from money you already had (bill - back, when positive)
 * missed      sales you'd miss to empty shelves between delivery and bill day, across every wine (retail)
 * paysOffBy   the day this order's own sales cover its bills (null if they don't in time)
 * cash        daily balance: today's money + forecast sales - every invoice on its due date, this order's too
 */
export function meter(ctx, cart) {
  const H = ctx.days.length;
  const lines = [];
  let bill = 0, back = 0, cost = 0, missed = 0;
  const inflowByDay = new Array(H).fill(0);
  for (const it of ctx.items) {
    const cases = cart[it.sku] || 0, units = cases * it.case_size;
    missed += Math.max(0, windows(ctx, it).room - units) * it.price;
    if (!units) continue;
    const w = walk(ctx, it, units), due = dueIdx(ctx, it);
    const u = soldInTime(ctx, it, units);
    for (let i = it.a; i < due; i++) inflowByDay[i] += w.fromOrder[i] * net(ctx, it);
    bill += units * it.cost; back += u * net(ctx, it); cost += u * it.cost;
    lines.push({ sku: it.sku, name: it.name, cases, units, case_size: it.case_size, unit_cost: it.cost, total: r2(units * it.cost), supplier: it.supplier, arrives: it.arrives, sells_in_time: Math.round(u) });
  }

  // the day this order's own sales cover its bills
  let run = 0, paysOffBy = null;
  if (bill > 0) for (let i = 0; i < H; i++) { run += inflowByDay[i]; if (run >= bill - 0.5) { paysOffBy = ctx.days[i].date; break; } }

  // cash: the same picture as the Finances tab (forecast sales in, every bill out on its due date: the forecast
  // already assumes the shelves stay stocked) plus this order's bills. Its floor is how much you can buy.
  const arrivals = {};
  for (const l of lines) if (!arrivals[l.supplier] || l.arrives > arrivals[l.supplier]) arrivals[l.supplier] = l.arrives;
  const extra = orderInvoices(lines, arrivals, ctx.terms);
  const proj = projectCash({ today: ctx.today, startingCash: ctx.starting_cash, forecastDays: ctx.days, invoices: ctx.invoices, extraInvoices: extra, store: { card_fee_rate: ctx.fee, supplier_share: ctx.share }, horizon: H });
  const cash = proj.days.map((d) => ({ date: d.date, balance: Math.round(d.balance), due: d.invoices_due.filter((id) => id.startsWith("PENDING")).length > 0 }));
  const low = cash.reduce((m, d) => (d.balance < m.balance ? d : m), cash[0]);
  const shortDay = cash.find((d) => d.balance < ctx.cushion);
  const allInv = [...ctx.invoices, ...extra];
  const shortBill = shortDay && ([...allInv].filter((i) => i.due_on <= shortDay.date).sort((a, b) => (a.due_on < b.due_on ? 1 : a.due_on > b.due_on ? -1 : b.amount - a.amount))[0] || null);

  const m = {
    bill: Math.round(bill), back: Math.round(back), profit: Math.round(back - cost), savings: Math.round(Math.max(0, bill - back)),
    net: Math.round(back - bill), missed: Math.round(missed), paysOffBy, cases: sum(lines.map((l) => l.cases)),
    lines, invoices: extra, cash, low, cushion: ctx.cushion,
    short: shortDay ? { date: shortDay.date, by: Math.round(ctx.cushion - shortDay.balance), bill: shortBill ? { supplier: shortBill.supplier, amount: shortBill.amount, due_on: shortBill.due_on } : null } : null,
  };
  m.state = m.short ? "short" : !bill ? "empty" : m.net >= 0 ? "pays" : "fronts";
  return m;
}

/**
 * The best order by the same yardstick: keep adding the case with the highest value by bill day while it's positive
 * (it sells through before its bill) and the balance stays above the cushion on every day.
 */
export function bestOrder(ctx, { maxCases = 400 } = {}) {
  const cart = {};
  const banned = new Set();
  let low = meter(ctx, cart).low.balance;
  for (let n = 0; n < maxCases; n++) {
    let pick = null, bestV = 0;
    for (const it of ctx.items) {
      if (banned.has(it.sku)) continue;
      const v = nextCase(ctx, it, cart[it.sku] || 0).value;
      if (v > bestV) { bestV = v; pick = it; }
    }
    if (!pick) break;
    cart[pick.sku] = (cart[pick.sku] || 0) + 1;
    // checking cash every add is cheap enough; a case that would take the balance under the cushion (or deeper
    // under it, if bills already on the books do that) is undone and the wine dropped
    const m = meter(ctx, cart);
    if (m.short && m.low.balance < Math.min(low, ctx.cushion)) { cart[pick.sku]--; if (!cart[pick.sku]) delete cart[pick.sku]; banned.add(pick.sku); }
    else low = Math.min(low, m.low.balance);
  }
  return cart;
}

export { addDays };
