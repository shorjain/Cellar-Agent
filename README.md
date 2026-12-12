# Cellar Agent

**An AI agent that runs the back office of a wine and liquor store, so the owner only has to tap Approve.**

Built at eeg/hack 2026 for a real high-end wine and liquor store near NYU in Manhattan.

## The problem

- **New York's 30-day rule.** Under NY State Liquor Authority rules, every distributor invoice must be paid within 30 days of delivery. Miss one and the store is publicly listed as delinquent. Then every distributor in the state can sell to it only for cash on delivery (COD). One late payment can choke a small store's inventory.
- **Cash is hard to see 4 weeks out.** Big December buying, the quarterly sales tax, January rent and the January slowdown all land at once. The owner has to predict cash a month ahead to know which orders they can afford.
- **Sales swing with weather and the calendar.** Rain cuts walk-in traffic about 50%. Mondays and Tuesdays are slow. December gifting, Thanksgiving and New Year's Eve spike. Rosé sells all summer and stops in winter. NYU students leave for break.
- **Ten distributors, ten price lists.** The same bottle costs different amounts from different distributors. Each has its own minimum order, 4pm cutoff and delivery day. Comparing them by hand takes hours.

## What Cellar Agent does

The owner gets a **feed of agent cards, not a dashboard**. Each card is a decision the agent already worked out: **Approve**, **Edit** or **Skip**.

1. **Forecast.** It predicts daily sales for the next 4 weeks. It starts from the same weeks in prior years, adjusts for recent trend, then applies the live weather forecast (Open-Meteo) and current trend signals. Every day carries a plain-English "why".
2. **Find the cheapest supplier.** It uses the String stealth browser to scrape distributor and wholesale price listings, plus trend signals: NYC wine-bar lists near NYU, retailer "trending" pages, r/wine, NYU and holiday events.
3. **Draft orders.** It needs forecast demand minus stock, rounded up to whole cases (Aperol comes in 6-bottle cases). It picks the cheapest supplier that meets the minimum order and the 4pm next-day cutoff. It caps the order so projected cash never drops below $0 on any invoice due date.
4. **Schedule payments.** It projects the daily cash balance against every invoice due date (delivery + 30 days). It schedules each payment on its due date and warns early when cash gets tight.

**Card types:** `order`, `cash_warning`, `payment`, `trend`, `info`.

## Demo mode

Everything runs with **zero API keys**:
- Sales history, prices and invoices are **Sample data**, labeled as such in the UI. The owner's real sales CSV can replace the sample through the importer.
- Scrapes replay from the cache in `/data`.
- **Payments are mocked.** No money moves.
- Membership and billing use **Whop**.

## Stack

- **Front end:** Vite, React and Tailwind.
- **Back end:** Netlify Functions in `netlify/functions`.
- **Scraping:** the String stealth browser (Playwright over CDP), plus String search and fetch.
- **Weather:** Open-Meteo (free, no key).
- **Billing:** Whop.
- **Chat:** Claude.

## Run it

```bash
npm install
npm run dev:ui                          # UI only; reads /data mocks
npm run build && PORT=8899 npm run serve  # UI + functions locally, no Netlify CLI needed
npx netlify-cli dev                     # full Netlify dev
```

Refresh live market data with `npm run scrape` (String; see [data/README.md](data/README.md)). The demo runs from the cached results in `/data`.

Useful scripts: `npm run mocks` regenerates the sample mocks. `npm run check:data` validates them against the schema. `npm test` runs the unit tests. Open `/debug` to see the raw endpoint output.

Environment variables are listed in `.env.example`. All are optional.

## Data contract

[`shared/schema.js`](shared/schema.js) is the source of truth: `SaleRow`, `Product`, `SupplierPrice`, `TrendSignal`, `ForecastDay`, `OrderLine`, `Invoice`, `AgentCard`.

| Endpoint | Returns | Mock |
|---|---|---|
| `GET /.netlify/functions/forecast` | `{sample, days: ForecastDay[]}` | data/forecast.json |
| `POST /.netlify/functions/suggest-order` | `{sample, lines: OrderLine[], total, by_supplier, capped_by_cash, card}` | data/suggest_order.json |
| `GET /.netlify/functions/cash` | `{sample, days, low_point, invoices, cards: AgentCard[]}` | data/cash.json |
| `GET /.netlify/functions/string-progress?since=N` | `{running, mode, events[]}` | data/string_progress.json |

`src/lib/cellar.js` calls each endpoint and falls back to the mock if the endpoint is unavailable.

## Team

Two engineers, each running Claude Code in parallel. See [`CLAUDE.md`](CLAUDE.md) for file ownership and git rules.
- **ENG1:** data, String scraping, forecast, order and cash logic.
- **ENG2:** agent feed UI, Netlify deploy, Whop, chat.
