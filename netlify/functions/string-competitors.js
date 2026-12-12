// GET /.netlify/functions/string-competitors
//   -> competitor_insights.json: {scraped_at, stores{chambers,flatiron,usw}, price_positioning[], price_matches[],
//      distributors[], flatiron_best_sellers[], signals: TrendSignal[] (source:"competitor"), headlines: string[]}
// Scraped with String from Chambers Street Wines, Flatiron Wines NYC and Union Square Wines (scripts/string/scrape-competitors.mjs).
import data from "../../data/competitor_insights.json" with { type: "json" };
import { json } from "../../shared/http.js";
export default async () => json(data);
