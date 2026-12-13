// Writes the endpoint-shaped mocks the UI falls back to (data/forecast.json, cash.json, suggest_order.json,
// agent_cards.json) from the real brain, so offline/demo mode shows the same numbers as the live functions.
//   node scripts/snapshot-brain.mjs            (uses settings.json cash_as_of as "today"; DEMO_TODAY overrides)
import { readFile, writeFile } from "node:fs/promises";
const DATA = new URL("../data/", import.meta.url);
const store = JSON.parse(await readFile(new URL("settings.json", DATA), "utf8"));
process.env.DEMO_TODAY ||= store.cash_as_of;
const { brain, dataSources } = await import("../shared/brain/index.js");
const { addDays } = await import("../shared/brain/util.js");
const b = await brain({ nowMin: 11 * 60, sampleOnly: true }); // UI fallback mocks always show the sample
const at = new Date().toISOString();
const ds = dataSources(b);
const open = b.invoices.filter((i) => i.status !== "paid");
const { days, rain_effect, trend_vs_last_year, history_through } = b.forecast;
const out = {
  "forecast.json": { sample: true, generated_at: at, today: b.today, days, rain_effect, trend_vs_last_year, history_through, data_sources: ds },
  "cash.json": {
    sample: true, generated_at: at, today: b.today, starting_balance: b.startingCash, daily_opex: 0,
    cushion: b.store.cushion_usd, fixed_outflows: [],
    status: b.cash.status, days: b.cash.days, low_point: b.cash.low_point, low_point_45: b.cash.low_point_45,
    invoices: [...b.invoices.filter((i) => i.status === "paid" && i.due_on >= addDays(b.today, -14)), ...open.filter((i) => i.due_on <= b.cash.end)], later: open.filter((i) => i.due_on > b.cash.end), cards: b.cards, data_sources: ds,
  },
  "suggest_order.json": { sample: true, generated_at: at, today: b.today, ...b.order, card: b.cards.find((c) => c.type === "order") || null },
  "agent_cards.json": b.cards,
};
for (const [f, v] of Object.entries(out)) await writeFile(new URL(f, DATA), JSON.stringify(v, null, 2) + "\n");
console.log(`snapshot for ${b.today}: ${b.cards.length} cards, order ${Math.round(b.order.total)}, low ${b.cash.low_point_45.date} ${Math.round(b.cash.low_point_45.balance)} (${b.weatherSource})`);
