// 4-week sales forecast: same days in prior years (aligned by weekday, or by calendar date for holidays)
// x how the business has trended since (recent 8 weeks vs the same weeks back then)
// x weather (Open-Meteo forecast, climatology beyond 16 days; rain effect LEARNED from history)
// x trend signals (String-scraped web + competitor), small and capped.
import { addDays, daysBetween, dow, mean, sum, clamp, r0, usd, FIXED_DAYS, movingHoliday, holidayLabel, thanksgiving } from "./util.js";
import { climatology, weatherMultipliers } from "./weather.js";

const YEARS_BACK = 3;

/**
 * Learn how rain changes walk-in and online sales from history.
 * Each day is compared with dry days of the same weekday in the same month and year.
 */
export function learnRainEffect(daily, weatherByDate, { from = "2022-01-01" } = {}) {
  const buckets = new Map();
  const key = (d) => `${d.date.slice(0, 7)}-${dow(d.date)}`;
  for (const d of daily) {
    if (d.date < from || d.revenue <= 0) continue;
    const w = weatherByDate.get(d.date);
    if (!w || w.precip_mm >= 1) continue;
    const b = buckets.get(key(d)) || { walkin: [], online: [] };
    b.walkin.push(d.walkin); b.online.push(d.online);
    buckets.set(key(d), b);
  }
  const ratios = { heavy: { walkin: [], online: [] }, light: { walkin: [], online: [] } };
  for (const d of daily) {
    if (d.date < from || d.revenue <= 0) continue;
    const w = weatherByDate.get(d.date);
    if (!w || w.precip_mm < 1 || holidayLabel(d.date)) continue;
    const b = buckets.get(key(d));
    if (!b || b.walkin.length < 2) continue;
    const kind = w.precip_mm >= 4 ? "heavy" : "light";
    ratios[kind].walkin.push(d.walkin / mean(b.walkin));
    if (mean(b.online) > 0) ratios[kind].online.push(d.online / mean(b.online));
  }
  const med = (a, dflt) => { if (a.length < 8) return dflt; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  return {
    heavy: { walkin: med(ratios.heavy.walkin, 0.5), online: med(ratios.heavy.online, 1.2), n: ratios.heavy.walkin.length },
    light: { walkin: med(ratios.light.walkin, 0.8), online: med(ratios.light.online, 1.05), n: ratios.light.walkin.length },
  };
}

/** The matching day k years before `day` (same weekday, or same holiday), avoiding holiday collisions. */
export function priorDay(day, k, isSpecial = (d) => !!holidayLabel(d)) {
  const md = day.slice(5);
  const y = +day.slice(0, 4) - k;
  if (FIXED_DAYS[md]) return `${y}${day.slice(4)}`;
  const mh = movingHoliday(day);
  if (mh) return addDays(thanksgiving(y), mh.offset);
  // same weekday 52*k weeks back; step a week if that lands on a holiday (e.g. Dec 30 -> last year's Dec 31)
  const base = addDays(day, -364 * k);
  for (const shift of [0, -7, 7]) { const c = addDays(base, shift); if (!isSpecial(c)) return c; }
  return base;
}

/**
 * @param {object} o
 * @param {Array<{date,revenue,walkin,online,private,cat}>} o.daily  sales history (sales_daily.json days)
 * @param {Array<{date,precip_mm,temp_max_f}>} o.weatherHistory
 * @param {Map<string,object>} [o.weatherForecast]  from fetchWeatherForecast
 * @param {Array} [o.signals]  TrendSignal[]
 * @param {string} o.today  first forecast day is today+1
 * @param {number} [o.days=28]
 */
export function buildForecast({ daily, weatherHistory, weatherForecast = new Map(), signals = [], today, days = 28 }) {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  const wxHist = new Map(weatherHistory.map((w) => [w.date, w]));
  const effects = learnRainEffect(daily, wxHist);
  let firstDay = daily[0].date, lastDay = daily[0].date;
  for (const d of daily) { if (d.date < firstDay) firstDay = d.date; if (d.date > lastDay) lastDay = d.date; }

  // business level now vs k years ago: the last 8 weeks vs the same weeks k years earlier, using only days
  // that exist in both (a 13-month export still compares ~4 weeks); a year needs >= 4 weeks of overlap
  const levelRatio = Array.from({ length: YEARS_BACK + 1 }, (_, k) => {
    if (!k) return 1;
    let now = 0, then = 0, n = 0;
    for (let i = 0; i < 56; i++) {
      const then_d = addDays(lastDay, -i - 364 * k);
      if (then_d < firstDay) break;
      now += byDate.get(addDays(lastDay, -i))?.revenue || 0;
      then += byDate.get(then_d)?.revenue || 0;
      n++;
    }
    return n >= 28 && then > 0 ? now / then : null;
  });

  // category signals -> small revenue multiplier, weighted by each category's share of sales
  const catScore = {};
  for (const s of signals.filter((s) => !s.sku)) catScore[s.category] = (catScore[s.category] || 0) + s.score;
  for (const c of Object.keys(catScore)) catScore[c] = clamp(catScore[c], -1, 1);

  const deweather = (d) => {
    const w = wxHist.get(d.date);
    if (!w) return d;
    const kind = w.precip_mm >= 4 ? "heavy" : w.precip_mm >= 1 ? "light" : null;
    if (!kind) return d;
    return { ...d, walkin: d.walkin / effects[kind].walkin, online: d.online / effects[kind].online };
  };

  const out = [];
  for (let i = 1; i <= days; i++) {
    const date = addDays(today, i);
    const hol = holidayLabel(date);
    const samples = [];
    for (let k = 1; k <= YEARS_BACK; k++) {
      const pd = priorDay(date, k);
      const h = byDate.get(pd);
      if (pd > lastDay || pd < firstDay || levelRatio[k] == null) continue;
      // a missing day inside the history is a day the store was closed (e.g. Christmas)
      if (!h) { samples.push({ k, date: pd, revenue: 0, walkin: 0, online: 0, private: 0, cat: {}, closed: true }); continue; }
      const dw = deweather(h);
      samples.push({ k, date: pd, revenue: h.revenue, walkin: dw.walkin * levelRatio[k], online: dw.online * levelRatio[k], private: (h.private || 0) * levelRatio[k], cat: h.cat || {} });
    }
    // short history (under a year): fall back to the same weekday over the last 4 weeks
    let recent = false;
    if (!samples.length) {
      recent = true;
      for (let back = 0, n = 0; n < 4 && back < 10; back++) {
        const pd = addDays(lastDay, -((dow(lastDay) - dow(date) + 7) % 7) - 7 * back);
        const h = byDate.get(pd);
        if (!h || holidayLabel(pd)) continue;
        const dw = deweather(h);
        samples.push({ k: 0, date: pd, revenue: h.revenue, walkin: dw.walkin, online: dw.online, private: h.private || 0, cat: h.cat || {} });
        n++;
      }
    }
    const closed = date.slice(5) === "12-25" || (samples.length > 0 && samples.every((s) => s.closed));
    const w = weatherForecast.get(date) || climatology(date, weatherHistory);
    const wm = weatherMultipliers(w, effects);
    const baseWalk = mean(samples.map((s) => s.walkin));
    const baseOnline = mean(samples.map((s) => s.online));
    const basePriv = mean(samples.map((s) => s.private));
    // signal multiplier: share-weighted category scores, +-5% max
    const catTot = {};
    for (const s of samples) for (const [c, v] of Object.entries(s.cat)) catTot[c] = (catTot[c] || 0) + v;
    const tot = sum(Object.values(catTot)) || 1;
    const sig = clamp(1 + sum(Object.entries(catScore).map(([c, sc]) => ((catTot[c] || 0) / tot) * 0.08 * sc)), 0.95, 1.05);

    const walkin = closed ? 0 : r0(baseWalk * wm.walkin * sig);
    const online = closed ? 0 : r0(baseOnline * wm.online * sig);
    const priv = closed ? 0 : r0(basePriv);
    const lastYear = samples.find((s) => s.k === 1);

    // why: plain English, most important first
    const why = [];
    if (closed) why.push("Closed: NY liquor stores can't sell on Christmas Day");
    else {
      if (hol) why.push(hol);
      why.push(`same ${hol ? "day" : "weekday"} ${recent ? `the last ${samples.length} weeks` : `the last ${samples.length} year${samples.length > 1 ? "s" : ""}`}: ~${usd(mean(samples.map((s) => s.walkin + s.online + s.private)))}`);
      const trend = recent ? 0 : (levelRatio[1] ?? 1) - 1;
      if (Math.abs(trend) >= 0.05) why.push(`business ${trend > 0 ? "up" : "down"} ${Math.round(Math.abs(trend) * 100)}% vs last year`);
      if (w.source === "open-meteo" && wm.walkin <= 0.9) why.push(`rain likely (${w.precip_prob}%${w.precip_mm ? `, ${w.precip_mm} mm` : ""}): walk-ins ${Math.round((wm.walkin - 1) * 100)}%, online +${Math.round((wm.online - 1) * 100)}%`);
      else if (w.source === "climate" && wm.walkin <= 0.85) why.push(`typical rain risk for this week (${w.precip_prob}%): walk-ins ${Math.round((wm.walkin - 1) * 100)}%`);
      if (dow(date) === 1 || dow(date) === 2) why.push("slow Mon/Tue");
      if (Math.abs(sig - 1) >= 0.01) {
        const top = Object.entries(catScore).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
        why.push(`trend signals ${sig > 1 ? "+" : ""}${Math.round((sig - 1) * 100)}% (${top[0].replace("_", " ")} ${top[1] > 0 ? "up" : "down"})`);
      }
    }
    out.push({
      date,
      revenue: walkin + online + priv,
      walkin,
      online,
      private: priv,
      weather: { precip_prob: w.precip_prob, temp: w.temp, precip_mm: w.precip_mm, source: w.source },
      why: why.join("; "),
      holiday: hol,
      last_year: lastYear ? { date: lastYear.date, revenue: lastYear.revenue } : null,
      factors: { history: r0(baseWalk + baseOnline + basePriv), trend: Math.round((levelRatio[1] ?? 1) * 100) / 100, weather_walkin: Math.round(wm.walkin * 100) / 100, signals: Math.round(sig * 100) / 100 },
    });
  }
  return { days: out, rain_effect: effects, trend_vs_last_year: levelRatio[1] == null ? null : Math.round((levelRatio[1] - 1) * 1000) / 1000, history_through: lastDay };
}

/** Revenue of the same window last year (for scaling SKU demand). */
export function lastYearWindow(daily, fromDay, nDays) {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  return sum(Array.from({ length: nDays }, (_, i) => byDate.get(priorDay(addDays(fromDay, i), 1))?.revenue || 0));
}
export { daysBetween };
