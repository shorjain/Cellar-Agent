// Weather for the forecast: Open-Meteo daily forecast (free, no key, up to 16 days), then climatology
// from data/weather_history.json (how often it rained on these calendar days in past years) beyond that.
import { addDays, mean } from "./util.js";

let cache = { key: "", at: 0, days: null };

/** @returns {Promise<Map<string,{precip_prob:number, precip_mm:number, temp:number, source:"open-meteo"}>>} */
export async function fetchWeatherForecast({ lat, lon, timeoutMs = 4000 } = {}) {
  const key = `${lat},${lon}`;
  if (cache.key === key && Date.now() - cache.at < 3600000 && cache.days) return cache.days;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    "&daily=precipitation_probability_max,precipitation_sum,temperature_2m_max&timezone=America%2FNew_York&temperature_unit=fahrenheit&forecast_days=16";
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`open-meteo ${r.status}`);
  const { daily } = await r.json();
  const days = new Map(daily.time.map((d, i) => [d, {
    precip_prob: Math.round(daily.precipitation_probability_max[i] ?? 0),
    precip_mm: Math.round((daily.precipitation_sum[i] ?? 0) * 10) / 10,
    temp: Math.round(daily.temperature_2m_max[i] ?? 45),
    source: "open-meteo",
  }]));
  cache = { key, at: Date.now(), days };
  return days;
}

/** Climatology for a calendar day: share of past years with >=1 mm within +-3 days, typical rain amount and temperature. */
export function climatology(day, history) {
  const md = (d) => d.slice(5);
  const want = new Set([-3, -2, -1, 0, 1, 2, 3].map((o) => md(addDays(day, o))));
  const rows = history.filter((h) => want.has(md(h.date)));
  if (!rows.length) return { precip_prob: 30, precip_mm: 1, temp: 45, source: "climate" };
  const wet = rows.filter((h) => h.precip_mm >= 1);
  return {
    precip_prob: Math.round((100 * wet.length) / rows.length),
    precip_mm: Math.round(mean(wet.map((h) => h.precip_mm)) * 10) / 10 || 0,
    temp: Math.round(mean(rows.map((h) => h.temp_max_f).filter((t) => t != null))),
    source: "climate",
  };
}

/**
 * Expected multipliers on walk-in / online sales for a day's weather, using the rain effects learned from history.
 * P(heavy) is the rain probability when the forecast amount is >= 4 mm, else a small share of it.
 */
export function weatherMultipliers(w, effects) {
  const p = (w.precip_prob || 0) / 100;
  const pHeavy = w.precip_mm >= 4 ? p : w.precip_mm >= 2 ? p * 0.5 : p * 0.15;
  const pLight = Math.max(0, p - pHeavy);
  return {
    walkin: 1 - pHeavy * (1 - effects.heavy.walkin) - pLight * (1 - effects.light.walkin),
    online: 1 + pHeavy * (effects.heavy.online - 1) + pLight * (effects.light.online - 1),
    pHeavy, pLight,
  };
}
