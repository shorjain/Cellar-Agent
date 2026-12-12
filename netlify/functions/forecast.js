// GET /.netlify/functions/forecast -> { sample, generated_at, days: ForecastDay[] }
// STUB (eng1/scaffold): returns /data/forecast.json. Real model lands in eng1/brain.
import data from "../../data/forecast.json" with { type: "json" };
import { json } from "../../shared/http.js";
export default async () => json(data);
