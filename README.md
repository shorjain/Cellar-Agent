# local-biz-kit (eeg/hack 2026)

Order-ahead + deals + paid membership + vendor dashboard for a real local business.
Everything business-specific lives in **one file**: [`shared/business.config.js`](shared/business.config.js).
The default config is a NYC halal cart.

| Page | What it does |
|---|---|
| `/` | Customer page: open/closed, live queue, today's deals, menu, order ahead with a pickup slot, join the membership |
| `/order/XXXX` | Live order ticket (Received → On the grill → Ready → Picked up), loyalty stamps |
| `/vendor` | Vendor dashboard (PIN): incoming orders with a beep, one-tap status, pause orders, toggle deals and sold-out items, members, Whop payment events, today's stats |
| `/sign` | Printable QR sign for the cart: "Scan to skip the line" |

**Stack:** Vite + React, Netlify Functions (`netlify/functions`), Netlify Blobs for storage (no database to set up), Whop sandbox for membership checkout + webhook.

## Run it

```bash
npm install
npm run build && npm run serve      # http://localhost:8888, in-memory data, no Netlify account needed
# or, with real Blobs storage and hot reload:
npx netlify-cli dev                 # http://localhost:8888
```

Vendor PIN defaults to `1234` (set `VENDOR_PIN`).

## Adapt to a new business (10 minutes)

Edit `shared/business.config.js`: `name`, `tagline`, `location`, `theme` colors + emoji, `hours`, `menu`, `deals`, `loyalty`, `membership`.
Prices in the config are the prices the server charges. Deal types: `category_off`, `item_price`, `percent`, `info`, each with optional `before`/`after` times.

## Whop (sandbox)

Without keys, "Join" runs in **demo mode** (member is activated directly, so the demo still works end to end).
To use real Whop sandbox checkout:

1. On sandbox.whop.com create a business and a product with a monthly plan (e.g. $9.99). Copy the plan id (`plan_...`) and business id (`biz_...`).
2. Create an API key. Add a webhook pointing to `https://<site>.netlify.app/api/whop-webhook` with events `payment.succeeded`, `membership.activated`, `membership.deactivated`. Copy its secret (`ws_...`).
3. Set env vars in Netlify (Site settings → Environment variables), see `.env.example`:
   `WHOP_API_KEY`, `WHOP_PLAN_ID`, `WHOP_COMPANY_ID`, `WHOP_WEBHOOK_SECRET`, `WHOP_API_BASE=https://sandbox-api.whop.com/api/v1`.
4. Pay with test card `4242 4242 4242 4242`. The webhook marks the phone number as a member; the next order gets member pricing and double stamps.

Flow: `POST /api/checkout` creates a Whop checkout configuration with `{phone,email}` metadata and redirects to its `purchase_url`
→ Whop sends `payment.succeeded` to `/api/whop-webhook` (Standard Webhooks signature verified)
→ member saved → perks applied server-side on the next order.

## Deploy to Netlify

Connect the repo in Netlify (build command and publish dir come from `netlify.toml`), or `npx netlify-cli deploy --prod`. Blobs storage works with no setup.

## API

| Endpoint | |
|---|---|
| `GET /api/state` | open, live deals, sold out, pickup slots, queue size |
| `POST /api/orders` / `GET /api/orders?id=` | place order (server re-prices) / order status |
| `GET /api/member?phone=` | membership + stamps |
| `POST /api/checkout` | Whop checkout URL (or demo activation) |
| `POST /api/whop-webhook` | Whop events |
| `GET/POST /api/vendor` | dashboard data / actions (header `x-vendor-pin`) |

## Cellar Agent (eeg/hack): data contract + endpoints

See `CLAUDE.md` for team rules and `shared/schema.js` for every shape. Mocks live in `/data` (Sample data).

| Endpoint | Returns | Mock |
|---|---|---|
| `GET /.netlify/functions/forecast` | `{sample, days: ForecastDay[]}` | data/forecast.json |
| `POST /.netlify/functions/suggest-order` | `{sample, lines: OrderLine[], total, by_supplier, capped_by_cash, card}` | data/suggest_order.json |
| `GET /.netlify/functions/cash` | `{sample, days, low_point, invoices, cards: AgentCard[]}` | data/cash.json |
| `GET /.netlify/functions/string-progress?since=N` | `{running, mode, events[]}` | data/string_progress.json |

UI helper `src/lib/cellar.js` calls each endpoint and falls back to the mock, so `npm run dev:ui` works with zero keys.
`npm run mocks` regenerates mocks, `npm run check:data` validates them, `/debug` shows raw endpoint output.
`npm run build && PORT=8899 npm run serve` runs UI + functions locally without the Netlify CLI.
