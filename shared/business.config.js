// ─────────────────────────────────────────────────────────────
//  THE ONLY FILE YOU NEED TO EDIT FOR A NEW BUSINESS.
//  Swap names, menu, deals, membership perks and colors.
//  Both the website and the backend functions read this file,
//  so prices here are the prices charged.
// ─────────────────────────────────────────────────────────────

export const business = {
  // Identity
  slug: "halal-cart",
  name: "Midtown Halal Cart", // TODO: replace with the real consulted vendor's name
  tagline: "Chicken over rice, no line. Order ahead, walk up, grab it.",
  kind: "halal food cart", // used in copy: "Support your local ___"
  location: "Midtown Manhattan", // TODO: exact corner
  contact: { phone: "", instagram: "" },

  // Look
  theme: {
    primary: "#d62828", // buttons, header
    accent: "#fcbf49", // highlights, badges
    dark: "#1d1d1f",
    light: "#fffaf0",
    emoji: "🥙",
  },

  // Hours, 24h clock, local time. Used for "Open now" and pickup slots.
  hours: { open: "10:00", close: "23:59", timezone: "America/New_York" },
  pickup: {
    slotMinutes: 10, // pickup windows every N minutes
    leadMinutes: 10, // earliest pickup = now + lead
    maxOrdersPerSlot: 6, // stops the vendor getting slammed in one window
  },

  currency: "USD",

  // Menu. id must be unique and stable. price in dollars.
  menu: [
    { id: "chicken-rice", name: "Chicken over Rice", price: 10, category: "Platters", desc: "Chicken, yellow rice, salad, white + red sauce", popular: true },
    { id: "lamb-rice", name: "Lamb (Gyro) over Rice", price: 11, category: "Platters", desc: "Gyro lamb, yellow rice, salad, sauces" },
    { id: "combo-rice", name: "Combo over Rice", price: 12, category: "Platters", desc: "Half chicken, half lamb", popular: true },
    { id: "falafel-rice", name: "Falafel over Rice", price: 9, category: "Platters", desc: "Vegetarian. Falafel, rice, salad, tahini" },
    { id: "chicken-gyro", name: "Chicken Gyro Sandwich", price: 8, category: "Sandwiches", desc: "Pita, chicken, lettuce, tomato, white sauce" },
    { id: "lamb-gyro", name: "Lamb Gyro Sandwich", price: 8, category: "Sandwiches", desc: "Pita, lamb, lettuce, tomato, white sauce" },
    { id: "fries", name: "Fries", price: 5, category: "Sides" },
    { id: "soda", name: "Can of Soda", price: 2, category: "Drinks" },
    { id: "water", name: "Bottle of Water", price: 1, category: "Drinks" },
  ],

  // Deals the vendor can switch on/off live from the dashboard.
  // type: "percent" (off the whole order), "item_price" (set an item's price),
  //       "info" (just a banner, no math). Optional time window (local 24h).
  deals: [
    { id: "early-bird", title: "Beat the lunch rush", detail: "Preorder before 11:30 and get $1 off any platter", type: "category_off", category: "Platters", amount: 1, before: "11:30", active: true },
    { id: "late-night", title: "Late night combo", detail: "Combo over rice for $10 after 10pm", type: "item_price", itemId: "combo-rice", price: 10, after: "22:00", active: true },
    { id: "extra-sauce", title: "Extra white sauce is always free", detail: "Just ask in the notes", type: "info", active: true },
  ],

  // Loyalty punch card (free, keyed by phone number).
  loyalty: {
    enabled: true,
    stampsForReward: 10,
    rewardText: "a free platter",
  },

  // Paid membership sold through Whop.
  membership: {
    enabled: true,
    name: "Cart Club",
    priceText: "$9.99 / month",
    perks: [
      "10% off every order",
      "Skip-the-line pickup window",
      "Double loyalty stamps",
      "Free drink with every platter",
    ],
    percentOff: 10, // applied server-side when the phone/email is an active member
    stampMultiplier: 2,
    freeDrinkWithCategory: "Platters", // set to null to turn off
  },
};

export default business;
