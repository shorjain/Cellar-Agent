// Runs every String scraper into one progress feed: supplier prices, web trends, competitors.
//   npm run scrape   (needs STRING_API_KEY in .env for the stealth browser; search/fetch fall back to keyless)
import { spawnSync } from "node:child_process";

const steps = ["scrape-prices.mjs", "scrape-trends.mjs", "scrape-competitors.mjs", "scrape-industry.mjs", "scrape-social.mjs", "../build-trends.mjs"];
steps.forEach((f, i) => {
  const r = spawnSync(process.execPath, ["--env-file-if-exists=.env", new URL(f, import.meta.url).pathname, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: { ...process.env, ...(i ? { STRING_PROGRESS_APPEND: "1" } : {}) },
  });
  if (r.status) process.exit(r.status);
});
