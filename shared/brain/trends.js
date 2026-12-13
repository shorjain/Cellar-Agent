// Trends for the feed: market signals (data/market_trends.json, built from String scrapes) joined with the
// owner's own numbers. Every trend carries its citations; nothing here is a claim without a source.
//   region trends : nearby shops + Reddit + "you" (your sales in that region vs last year, what you carry)
//   press trends  : trade/news articles + your sales in that category vs last year
//   social        : what collectors are opening on Reddit
import { regionOf } from "../regions.js";

const CATEGORY_LABEL = { wine_red: "red wine", wine_white: "white wine", rose: "rosé", sparkling: "sparkling", spirits: "spirits", aperitif: "aperitifs", beer: "beer", other: "other" };
const pct = (now, then) => (then > 0 ? Math.round((now / then - 1) * 100) : null);
const signed = (n) => (n > 0 ? `+${n}%` : `−${Math.abs(n)}%`);

/** Owner's last 4 weeks vs the same 4 weeks a year earlier, by region (from product names) and by category. */
function yourSales(skus = [], daily = []) {
  const region = new Map();
  for (const s of skus) {
    const r = regionOf(s.name);
    if (!r || s.per_day_same_4w_last_year == null) continue;
    const a = region.get(r) || { now: 0, then: 0 };
    a.now += s.per_day_last_4w || 0; a.then += s.per_day_same_4w_last_year || 0;
    region.set(r, a);
  }
  const cat = {};
  const last = daily.at(-1)?.date;
  if (last) {
    const idx = new Map(daily.map((d, i) => [d.date, i]));
    const end = idx.get(last), lyEnd = daily.findIndex((d) => d.date >= shift(last, -364));
    if (lyEnd >= 27) {
      for (const [i0, key] of [[end, "now"], [lyEnd, "then"]]) {
        for (const d of daily.slice(Math.max(0, i0 - 27), i0 + 1)) for (const [c, v] of Object.entries(d.cat || {})) (cat[c] ||= { now: 0, then: 0 })[key] += v;
      }
    }
  }
  return { region, cat };
}
const shift = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);

export function buildTrends({ market, skus, daily, catalog, salesFile }) {
  if (!market?.items?.length) return [];
  const yours = yourSales(skus, daily);
  const carry = new Map();
  for (const p of catalog) { const r = regionOf(p.name); if (r) { const c = carry.get(r) || { n: 0, stock: 0 }; c.n++; c.stock += p.stock || 0; carry.set(r, c); } }
  const youCite = salesFile ? { title: `Your sales file (${salesFile})`, publisher: "You", quote: "Last 4 weeks vs the same 4 weeks last year" } : null;

  // ---- by region ----
  const regions = new Map();
  for (const i of market.items.filter((i) => i.region)) regions.set(i.region, [...(regions.get(i.region) || []), i]);
  const out = [];
  for (const [region, list] of regions) {
    const strong = list.filter((i) => i.kind === "nearby").sort((a, b) => b.weight - a.weight);
    if (!strong.length) continue;
    const social = list.filter((i) => i.kind === "social");
    const y = yours.region.get(region), c = carry.get(region);
    const change = y ? pct(y.now, y.then) : null;
    const evidence = strong.map((i) => ({ who: i.id.startsWith("flatiron") ? "Flatiron" : "Chambers St.", text: i.id.startsWith("flatiron") ? `${i.stat} in 3 days` : i.detail.match(/(\d+) already sold out/) ? `${i.stat} · ${i.detail.match(/(\d+) already sold out/)[1]} sold out` : i.stat }));
    if (social.length) evidence.push({ who: "Reddit", text: `${social.length} post${social.length > 1 ? "s" : ""}` });
    evidence.push({ who: "You", text: [change != null && Math.abs(change) >= 5 ? `${signed(change)} vs last year` : null, c ? `carry ${c.n}` : "carry none"].filter(Boolean).join(" · "), gap: !c || c.n <= 2 });
    out.push({
      id: `region-${region}`, kind: "region", name: region, direction: "up",
      stat: strong[0].stat, statLabel: strong[0].id.startsWith("flatiron") ? "at Flatiron, 3 days" : "at Chambers St., 2 weeks",
      evidence, you: { carry: c?.n || 0, stock: c?.stock || 0, change },
      sources: [...strong.flatMap((i) => i.sources.map((s) => ({ ...s, why: i.detail }))), ...social.flatMap((i) => i.sources), ...(youCite && change != null ? [{ ...youCite, quote: `${youCite.quote}: ${signed(change)}` }] : [])],
      weight: strong.reduce((s, i) => s + i.weight, 0) + social.length * 0.3 + (!c || c.n <= 2 ? 0.5 : 0),
    });
  }

  // ---- trade press ----
  for (const i of market.items.filter((i) => i.kind === "press")) {
    const y = i.category && i.category !== "other" ? yours.cat[i.category] : null;
    const change = y ? pct(y.now, y.then) : null;
    const evidence = [{ who: "Press", text: `${i.sources.length} outlets` }];
    if (change != null) evidence.push({ who: "You", text: `${CATEGORY_LABEL[i.category]} ${signed(change)} vs last year` });
    out.push({
      id: i.id, kind: "press", name: i.theme, direction: i.direction, stat: i.stat, statLabel: "industry",
      evidence, you: { change }, sources: [...i.sources, ...(youCite && change != null ? [{ ...youCite, quote: `${youCite.quote}: ${CATEGORY_LABEL[i.category]} ${signed(change)}` }] : [])],
      weight: i.weight,
    });
  }

  // ---- social ----
  for (const i of market.items.filter((i) => i.kind === "social" && !i.region)) {
    out.push({ id: i.id, kind: "social", name: i.theme, direction: "mixed", stat: i.stat, statLabel: "Reddit, this week", evidence: [{ who: "Reddit", text: i.stat }], sources: i.sources, weight: i.weight });
  }

  // interleave so the feed mixes local and industry: best region, best press, ...
  const byW = (a, b) => b.weight - a.weight;
  const reg = out.filter((t) => t.kind === "region").sort(byW), press = out.filter((t) => t.kind === "press").sort(byW), soc = out.filter((t) => t.kind === "social");
  const mixed = [];
  while (reg.length || press.length) { if (reg.length) mixed.push(reg.shift()); if (reg.length) mixed.push(reg.shift()); if (press.length) mixed.push(press.shift()); }
  mixed.splice(3, 0, ...soc);
  return mixed.map(({ weight, ...t }) => ({ ...t, advice: adviceFor(t) }));
}

/**
 * What the agent would tell the owner to do about one trend: a short verb (the action) and one sentence
 * in plain words. The numbers behind it stay on the trend's evidence and sources.
 */
export function adviceFor(t) {
  const who = (t.statLabel?.replace(/^at /, "").split(",")[0] || "nearby shops").replace(/\.$/, "");
  const carry = t.you?.carry, change = t.you?.change;
  if (t.kind === "region") {
    if (carry != null && carry <= 3) return { verb: "Stock up", text: `${t.name} is flying off the shelf at ${who}. You only carry ${carry}. Add a few bottles before the weekend.` };
    if (change != null && change <= -10) return { verb: "Win it back", text: `Shops nearby can't keep ${t.name} in stock, but yours is down ${Math.abs(change)}% on last year. Put one on the counter this week.` };
    if (change != null && change >= 10) return { verb: "Keep it stocked", text: `${t.name} is hot nearby and up ${change}% for you too. Don't run out.` };
    return { verb: "Watch", text: `${t.name} is moving at ${who}. You're in line with last year, so hold steady.` };
  }
  if (t.kind === "social") return { verb: "Listen in", text: "Collectors on Reddit are sharing what they're opening this week. Worth a look before your next order." };
  if (t.direction === "news") return { verb: "Heads up", text: /tariff/i.test(t.name) ? "The trade press is covering tariffs on European wine. Stock your best-selling imports before prices move." : `The trade press is covering ${t.name.toLowerCase()}.` };
  if (t.direction === "down") return { verb: "Go easy", text: `${t.name} is slowing across the industry. Order lean.` };
  if (change != null && change > 0) return { verb: "Lean in", text: `${t.name} is growing across the industry and up ${change}% for you too. Give it more shelf.` };
  return { verb: "Try it", text: `${t.name} is growing across the industry${change != null && change < 0 ? `, but yours is down ${Math.abs(change)}%` : ""}. Worth a small shelf.` };
}
