# Crumbs: free food radar for NYC colleges (eeg/hack 2026)

Clubs post free-food flyers on Instagram. Crumbs reads them, checks they're real, and puts them on a live map of New York, marking which events your student ID actually gets you into.

| Track | How Crumbs uses it |
|---|---|
| **String** | Pulls clubs' Instagram posts, reads bios to verify club ownership, cross-checks campus event calendars (`netlify/lib/string.js`) |
| **Whop** | "Crumbs for Clubs" $9/mo subscription: checkout + signed webhook switch the club's plan on/off (`netlify/functions/checkout.js`, `whop-webhook.js`) |
| **Netlify** | Functions for the API, a background function for the scan, a scheduled function every 20 min, Blobs for storage |
| **Vert (UI/UX)** | Hand-styled night map of NYC rotated to Manhattan's grid, pixel food sprites, a radar sweep that pings each pin as it passes, works entirely from the keyboard |

## How an event gets on the map
1. **String** fetches new posts from the watched Instagram accounts (`shared/orgs.js` + `SCAN_HANDLES` + every claimed club).
2. **Claude** (`claude-opus-5-5`, structured output) reads the flyer image and caption: is it free food, what, when, where, who gets in.
3. The room is matched to a real campus building (`shared/campus.js`). If it can't be placed, the event is dropped.
4. **Trust score** (`shared/trust.js`) adds up the signals: club verified via a code in its bio, a known campus org, also listed on the campus calendar, a real room, flyer and caption agreeing, a fresh post. It subtracts for red flags: asking for payment, a date that already passed, a brand-new account. On-site check-ins (within 150 m of the room, during the event) raise the score, and "it's gone" reports lower it.
5. Score ≥ 65 shows as **Verified**, 25–64 as **Likely real**, and anything below is hidden unless you turn on "Unverified".

## Access
Users pick the IDs in their wallet (NYU, Columbia, Barnard, CUNY, New School, Cooper, Fordham, Pratt). Every event shows "Your NYU ID gets you in", "Needs Columbia ID", or "RSVP required". Events you can't enter are dimmed on the map. Demo link: `/?ids=nyu`.

## Run it
```bash
npm install
npm run build && npm run serve      # http://localhost:8888, in-memory data, no accounts needed
# or with real Netlify Blobs + functions:
npx netlify-cli dev
```
With no keys, the app runs on sample events (clearly labeled) and demo-mode Whop/verification, so the whole flow still works.

## Keys (`.env.example`)
- `STRING_API_KEY`: portal.usestring.ai
- `ANTHROPIC_API_KEY`: Claude, for reading flyers
- `SCAN_HANDLES`: Instagram handles to watch, comma separated (or add them in `shared/orgs.js`)
- `WHOP_API_KEY`, `WHOP_PLAN_ID`, `WHOP_COMPANY_ID`, `WHOP_WEBHOOK_SECRET`: Whop sandbox. Webhook URL: `https://<site>.netlify.app/api/whop-webhook`, events `payment.succeeded`, `membership.activated`, `membership.deactivated`
- `DATA_MODE`: `mixed` (default), `live`, or `sample`

## Demo script (3 min)
1. Open `/?ids=nyu`. The countdown shows the next free meal you can get into, and the radar sweep pings pins.
2. Press `J` to step through events. Open one and show the flyer, the entry check, and "How we know it's real".
3. Turn on **Unverified** and open "FREE PIZZA GIVEAWAY". It asks for card details, so it scores 0.
4. Press **Scan now**: the ticker shows String → Claude → found.
5. Go to `/clubs`, claim `@sample.nyu.csa`, verify, subscribe with Whop, and post leftovers. Back on the map, a **LEFTOVERS** toast appears and the pin blinks.

## Keyboard
`J`/`K` move · `↵` open · `esc` close · `1 2 3` Now / Next 3h / Today · `/` search · `I` IDs · `L` leftovers · `R` recenter · `?` help

## API
| Endpoint | |
|---|---|
| `GET /api/events` | events with trust scores + scan log |
| `POST /api/events` | `{id, action: "here" \| "gone" \| "leftovers"}` |
| `POST /api/scan` | queue a scan (background function) |
| `GET/POST /api/clubs` | claim, verify (bio code via String), status |
| `POST /api/checkout` | Whop checkout for Crumbs for Clubs |
| `POST /api/whop-webhook` | Whop events (Standard Webhooks signature) |
