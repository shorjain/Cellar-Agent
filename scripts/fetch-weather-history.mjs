// Caches daily NYC weather history (Open-Meteo archive, free, no key) to data/weather_history.json.
//   node scripts/fetch-weather-history.mjs [start] [end]
// Used by the sales generator (rain cuts walk-ins) and by the forecast to learn the rain effect.
import { writeFile } from "node:fs/promises";

const lat = process.env.STORE_LAT || "40.7308", lon = process.env.STORE_LON || "-73.9973";
const start = process.argv[2] || "2020-01-01";
const end = process.argv[3] || new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${start}&end_date=${end}` +
  "&daily=precipitation_sum,precipitation_hours,temperature_2m_max&timezone=America%2FNew_York&temperature_unit=fahrenheit&precipitation_unit=mm";
const r = await fetch(url);
if (!r.ok) throw new Error(`Open-Meteo ${r.status}: ${await r.text()}`);
const { daily } = await r.json();
const days = daily.time.map((date, i) => ({
  date,
  precip_mm: daily.precipitation_sum[i] ?? 0,
  precip_hours: daily.precipitation_hours[i] ?? 0,
  temp_max_f: daily.temperature_2m_max[i] ?? null,
}));
const out = { source: "Open-Meteo archive (ERA5)", source_url: "https://open-meteo.com/en/docs/historical-weather-api", lat: +lat, lon: +lon, fetched_at: new Date().toISOString(), days };
await writeFile(new URL("../data/weather_history.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(`weather_history.json: ${days.length} days ${start}..${end}`);
