// GET /.netlify/functions/forecast[?today=YYYY-MM-DD]
//   -> { sample, generated_at, today, days: ForecastDay[] (28; + private, holiday, last_year, factors, weather.precip_mm/source),
//        rain_effect, trend_vs_last_year, history_through, data_sources }
// History (same days prior years, trend-adjusted) x Open-Meteo weather (learned rain effect) x String trend signals.
import { brain, dataSources, emptyState } from "../../shared/brain/index.js";
import { json } from "../../shared/http.js";

export default async (req) => {
  const empty = await emptyState();
  if (empty) return json(empty);
  const today = new URL(req.url).searchParams.get("today") || undefined;
  const b = await brain({ today });
  const { days, rain_effect, trend_vs_last_year, history_through } = b.forecast;
  return json({ sample: b.data.sample, generated_at: new Date().toISOString(), today: b.today, days, rain_effect, trend_vs_last_year, history_through, data_sources: dataSources(b) });
};
