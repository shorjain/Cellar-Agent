# NO-FDE project: idea brainstorm

## Crumbs: Free Food Radar, made ambitious (v5)

A map is just the base. What makes it impressive:

1. **It reads flyers, not just portals.** Most free food is announced in Instagram posts and flyer images, not in
   event listings. String scrolls club Instagram pages and campus portals; a vision model (Claude) reads each flyer and
   extracts *what food, when, where, RSVP required?, dietary tags (halal / vegan / kosher)*. "Free food" is often
   buried in the fine print.
2. **It fits food around your schedule.** Import your class calendar (.ics). Crumbs finds your gaps and builds a route:
   "12:10 pizza at Silver → 1:30 dumplings at Kimmel → class at 2". Lunch crawls across campuses.
3. **An agent RSVPs for you.** Many events need an Engage/CampusGroups/Eventbrite RSVP. String fills it in automatically
   when you tap "I'm going."
4. **Leftover alerts.** When an event ends, the club taps "leftovers" and students nearby get a ping:
   "6 trays of pad thai, room 402, 15 min." Live food waste saved is the headline number.
5. **Clubs pay (Whop).** Clubs run dues and tickets through Whop. **Crumbs for Clubs ($10/mo)** gives a turnout forecast
   ("order 6 pizzas, not 10"), RSVP-to-attendance stats, leftover broadcasts, and a "boost" to promote events.
   Webhooks unlock the club dashboard.

| Track | Role |
|---|---|
| String | Instagram + campus portal scraping, auto-RSVP form filling |
| Whop | Two-sided: club memberships/dues + Crumbs for Clubs subscription + webhooks |
| Bilt | Students/neighborhoods; fallback "nothing free nearby? cheapest good food on your block" |
| Netlify | Scheduled scrape every 15 min, Functions for RSVP/webhooks, Blobs for events |
| Vert | Live map + "next free meal in 12 min" countdown + route timeline |

**MVP for Sunday 8am:** (1) flyer reading + map, (2) schedule-gap route, (4) leftover ping, (5) Whop club plan.
Auto-RSVP (3) is a stretch goal; show it on one portal only.

**Demo:** a real flyer scraped from Instagram → Claude pulls out "free halal biryani, 6pm" → it appears on the map →
the route fits it between classes → the event ends → leftover ping → club dashboard: "you'd have saved $40 ordering 6 pizzas."

---

## More creative use cases (v4)

| # | Idea | String | Whop | Bilt |
|---|---|---|---|---|
| ⭐ 1 | **The Price Is Rent:** a daily Wordle-style game. Guess the rent of 5 real, live NYC listings from photos alone. Streaks, friend leaderboards, share cards ("I'm a $340-off rent expert") | Pulls fresh listings and photos every day | $3/mo Pro: unlimited rounds, neighborhood packs, private dorm leagues | Rent is literally Bilt's business. Its judges would love it |
| ⭐ 2 | **Apartment Ghosts:** "who lived here before?" Enter your address to get your building's biography: old listings and past rents, past businesses in the storefront, old photos, news stories, landmark records | Digs through old listings, archives and news pages | $5 printable "Building Biography" poster / $4/mo for unlimited reports | Renters' connection to their home. A great Bilt story |
| ⭐ 3 | **Free Food Radar:** every free-food event across NYU, Columbia, CUNY and The New School, on one live map | Scrapes campus event portals (Engage, CampusGroups), which have no public API | Clubs collect dues and sell event tickets through Whop | Students and neighborhoods |
| 4 | **Ghost Kitchen Detector:** is that "restaurant" on delivery apps actually 12 brands sharing one kitchen? Shows the real kitchen, health grade and sister brands | Cross-references delivery listings, addresses and inspection pages | $2/mo browser-extension Pro | Dining |
| 5 | **Line Lord:** pay a student to wait in line for you (sneaker drops, Broadway rush, Levain, sample sales) | Monitors drops and live lines | Marketplace payments and payouts | Neighborhood spending |
| 6 | **Noise Forecast:** "how loud will my block be tonight?" Combines construction permits, events, bar schedules and 311 history | Permits, event and bar pages | $3/mo alerts ("jackhammer at 7am tomorrow") | Renters choosing a home |
| 7 | **Bodega Cat Atlas:** a map and fan club of NYC bodega cats | Pulls in Instagram bodega-cat accounts | Fan-club memberships, sticker packs, merch | Local businesses |
| 8 | **Sublet Shield:** checks a summer sublet listing for scams (reused photos, fake landlord, price too good to be true) | Reverse-checks the listing across sites | $5 per check, or a student plan | Renters, high trust |

**Pick:** **The Price Is Rent.** It's instantly understandable, addictive in a 3-minute demo, uses String every day, has a clear Whop subscription,
and speaks straight to Bilt. Possible tagline: "Think you know NYC rent?" **Apartment Ghosts** is the most original runner-up.

---

## Creative NYC / student ideas (v3)

### ⭐ 1. Sidequest NYC: the city as a daily game
Every morning you get 3 real, live quests built from what's actually happening in NYC today: "a bakery in the LES
is giving away croissants until 11", "a free rooftop film tonight", "a new ramen spot opened on your block".
Check in with a photo, earn XP, climb leaderboards by dorm, school or neighborhood, and build a streak.
- **String:** finds the day's quest material on sites with no APIs (shop sites, event pages, openings, sample sales) and turns it into quests
- **Whop:** a **$4/mo Season Pass** for premium quests, bigger rewards and private dorm/club leagues; webhooks unlock tiers. Local businesses could later pay for sponsored quests
- **Bilt:** Bilt already rewards spending in your neighborhood; this gets people *exploring* it. Quests at local businesses are Bilt Neighborhood energy
- **Netlify:** a scheduled function builds the quests each morning, with Blobs for streaks and leaderboards
- **Vert:** game UI (quest cards, XP bar, streak flame, map) is the easiest way to look polished

### 2. Stoop Radar: free NYC furniture before someone else grabs it
Stooping (picking up furniture people leave on the curb) is a real NYC culture. Posts are scattered across Craigslist free, Instagram stoop
accounts and Facebook groups. Stoop Radar puts them on one live map, with how far each piece is and how fresh the post is.
- **String:** watches all the sources and pulls photos and locations
- **Whop:** **$3/mo Stoop Pro** for instant alerts on what you're hunting ("mid-century chair, under 1 mile")
- **Bilt:** new renters furnishing apartments, and move-in/move-out season
- **Demo:** an alert fires, the map shows the piece, you hit "claim" and get walking directions

### 3. $20 Tonight: the broke student's night planner
"I have $20, 4 hours and I'm in the East Village." It builds a full night: happy hour → free event → late-night
slice, all live, all within budget, with a walking route.
- **String:** gathers live happy hours, student discounts, open tables and free events
- **Whop:** a $3/mo "Night Pass" with saved plans, group plans and partner discounts
- **Bilt:** neighborhood spending and dining
- **Risk:** close to String's own "free NYC events" example

### 4. Lottery Radar: every NYC lottery you qualify for
Housing Connect affordable-housing lotteries matched to your income and household size, plus Broadway $30 rush and lottery
tickets, all in one place with reminders.
- **String:** reads the lottery listings and eligibility rules
- **Whop:** a $3/mo plan for alerts and eligibility matching
- **Bilt:** affordable housing fits Bilt's rent business very well
- **Risk:** don't auto-enter lotteries; most of them ban automated entries. Use reminders plus one-tap open instead

### 5. Roomie Score: compatibility check before you sign a lease together
Both roommates answer 20 quick, funny questions (dishes, guests, thermostat, 2am noise). You get a compatibility score and a
house-rules contract, and the bills get split automatically.
- **String:** finds apartments that fit both budgets and both commutes
- **Whop:** paid "Roommate Agreement" templates plus recurring bill splitting
- **Bilt:** renters and splitting rent
- **Risk:** String is less central to this one

**Pick:** #1 Sidequest NYC. It's the most creative, it makes the most fun demo, and every track has a clear role. #2 Stoop Radar
is the most "only in NYC" idea, if the team prefers that.

---

# Earlier brainstorms

## Heartfelt directions (v2)

### ⭐ A. Rent Circle: nobody loses their home over $400
**Story:** Maria is a home health aide in the Bronx. Her hours got cut, and on the 28th she's $380 short on rent.
Help exists (One Shot Deal, CityFHEPS, charities, church funds), but it's spread across a dozen sites with
different forms, and she doesn't have time to search them. Late fees pile up, then a court filing.

Many immigrant communities already solve this with **lending circles** (susu, tanda, hui, chit funds): friends pool
money monthly and whoever needs it takes the pot. We bring that tradition online.

- **Whop:** the circle runs on Whop. Friends, family, coworkers and neighbors join a circle with a $10/mo membership;
  webhooks track contributions and trigger a payout or vote when someone hits "I'm short." Monetization: free circles,
  $3/mo "Circle+" for larger circles, reminders and history
- **String:** a "help finder" agent browses every NYC rent-relief program and charity page (no APIs), checks
  eligibility against Maria's situation, pre-fills applications, and re-checks portals for status
- **Bilt:** Bilt rewards people for paying rent. Rent Circle makes sure people *can* pay it. Pitch: on-time rent streaks
  earn more, so the circle helps protect Maria's streak and her credit
- **Netlify:** functions, Blobs, scheduled reminders ("rent due in 5 days, circle has $420 ready")
- **Vert:** calm, warm UI for someone under stress. One big button: "I'm short on rent"
- **Demo arc:** Maria taps the button → the circle's pot is shown and members approve → String finds 3 programs she
  qualifies for, already filled in → rent covered, streak kept. End on the circle's thank-you messages
- **Note:** real money pooling has regulatory issues. For the demo, use Whop sandbox and say so

### B. Your Lease, In Your Language: for kids who translated for their parents
**Story:** "I was 9 when I translated my parents' lease." Immigrant parents sign leases, renewals and rent-increase
letters they can't read, and their kids act as translators.
- **String:** pulls the actual documents, building records and tenant-rights pages; checks whether a rent increase is
  legal for a rent-stabilized unit
- **Whop:** marketplace of bilingual student volunteers and tenant advocates. $15 per live "explain my lease" session,
  or a $5/mo family plan
- **Bilt:** leases and renters
- **Vert:** read-aloud, multilingual, RTL support (we already built this for the halal cart vendor app)

### C. Room for Two: keep pets with their people
**Story:** Dev's new building turns out to be no-pets, and his 9-year-old dog ends up at a shelter. Housing
problems are one of the most common reasons people give up their pets.
- **String:** reads listings' fine print and building reviews to find *actually* pet-friendly apartments; gathers
  every NYC shelter and rescue's urgent list into one place
- **Whop:** "Sponsor a Stay," a $10/mo membership that funds temporary fosters during a move; fosters are paid via Whop
- **Bilt:** renters and moving
- **Vert:** the cutest demo in the room

**Pick:** A. It has the strongest emotion, the most creative use of Whop (a real community tradition, rebuilt), and it fits
Bilt's rent business directly. Best of all, base it on a teammate's real family story if anyone has one.

---

# v1 brainstorm

Goal: one project that does **not** need a real business partner (so no Peri), but still hits
**Grand Prize + Bilt + Netlify + Whop + String + Vert (UI/UX)**.

Deadline: Devpost + 3-min video due **Sun Dec 13, 8:00am**.

**Reuse from `main`:** Vite + React, Netlify Functions, Netlify Blobs storage, and the working Whop
checkout + webhook flow (`netlify/functions/checkout.js`, `whop-webhook.js`, `netlify/lib/members.js`).
Membership/payments come almost for free, so most of the effort can go into String + UI.

## What each track needs from the idea

| Track | What it needs |
|---|---|
| Grand Prize / Bilt | A clear, relatable NYC problem. Bilt = renters, neighborhoods, dining, rewards |
| Whop (25 pts) | Deep integration (memberships + webhooks, which we already have), a named user, one-line monetization |
| String | Web data that has **no API**: live browsing or scraping is the core of the product, not a side feature |
| Netlify | Deployed, using Functions/Blobs (scheduled functions are a bonus) |
| Vert | One polished, obvious core flow. A few great screens beat many okay ones |

---

## Top 3 (recommended)

### 1. Building report card for NYC renters ⭐ best Bilt fit
Paste an address or a StreetEasy/Craigslist link and get a one-page "should I sign this lease?" report:
- Landlord and building history: HPD violations, 311 complaints, bedbug reports, rent-stabilization status
- Block reality: noise, nearby restaurant inspection grades, transit, what's open late
- Listing check: comparable rents nearby (is it overpriced?) and scam red flags (price too low, duplicated photos)

- **String:** browses listing sites and review/landlord sites that have no API (e.g. tenant reviews) and pulls in comparable listings live
- **Whop:** free = 1 report; **$4.99/mo "Apartment Hunter"** = unlimited reports + saved buildings. Or $2 per report
- **User:** first-time NYC renters and students apartment hunting (us!)
- **Demo:** paste a real listing, watch String browse live, then show a beautiful report card with a grade
- **Risk:** NYC open data covers a lot (HPD/311 have APIs), so make sure String does something the APIs can't

### 2. Reservation sniper / dining watch ⭐ best String fit
Tell it "dinner for 2 at Carbone, any Fri/Sat 7–9pm". String watches Resy/OpenTable/Tock and alerts you
(or opens the booking page) the moment a slot appears. Add "tonight near me": open tables nearby right now.

- **String:** this is exactly their product. Their own prizes are restaurant reservations made through String Browser
- **Bilt:** Bilt Dining is a big part of Bilt Rewards, so this speaks directly to Bilt's world
- **Whop:** **$5/mo** for priority alerts + more watched restaurants; webhooks unlock tiers
- **Netlify:** scheduled functions poll the watchlist
- **Demo:** set a watch, a slot opens, you get a push/SMS, click through to book
- **Risk:** frame it as personal alerts, not bulk booking or reselling (that's scalping). Restaurant sites may block bots, which is String's pitch, but test early

### 3. Block feed: what's happening on your block
Pick your neighborhood and get a live feed of local specials, happy hours, pop-ups, new openings and free
events, gathered by String from shop sites, Instagram-linked pages and event listings.

- **String:** core scraping of many small sites with no APIs
- **Bilt:** neighborhood spending and local businesses
- **Whop:** **$3/mo "Local"** tier for alerts and early-access deals
- **Demo:** a polished map + feed of tonight around Meatpacking
- **Risk:** close to String's own example ("free NYC events"), so judges may find it less original. Also the most data cleanup work

---

## Other ideas (less fit)
- **Move-in autopilot:** new apartment, so String sets up/compares internet, utilities and renter's insurance and fills forms. Strong Bilt fit, hard to demo safely
- **Rent price tracker:** watch a neighborhood's listings over time and alert on drops. Overlaps with #1
- **Sublet/roommate matcher:** two-sided marketplace, hard to demo without users
- **Whop creator radar:** String scrapes competitor communities and pricing for Whop creators. Great Whop fit, weak Bilt fit

## Recommendation
**#1 (building report card)** if we want the strongest Grand Prize/Bilt story; it also comes with a built-in user (us).
**#2 (reservation sniper)** if we want to win String and impress Bilt with a dining angle.
We could combine them: a renter's report card that includes "best spots to eat on this block, and open tables tonight."

## Decide next
1. Has the Bilt track challenge been announced? It should steer the pick
2. Test String on the target sites **first** (StreetEasy / Resy). If it gets blocked, that changes the plan
3. Lock the idea, then split: String + data / UI / Whop + deploy / video
