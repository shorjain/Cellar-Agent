// How Crumbs decides an Instagram flyer is a real event.
// Every event carries raw signals; the score and the checklist the UI shows
// are both computed here, so the client and the server always agree.

export const SIGNALS = {
  owner_verified:   { pts: 35, good: "Club verified on Crumbs",      hint: "The club proved it owns this Instagram account (code in bio)" },
  known_org:        { pts: 25, good: "Known campus organization",    hint: "The account is listed in the school's official club directory" },
  portal_match:     { pts: 20, good: "Also on the campus calendar",   hint: "Same event, same day found on the school's events portal" },
  known_place:      { pts: 10, good: "Real campus room",              hint: "The location matches a campus building" },
  caption_agrees:   { pts: 10, good: "Flyer and caption agree",       hint: "Date, time and place match between the image and the caption" },
  fresh:            { pts: 5,  good: "Posted this week",              hint: "The post is recent and the date is in the future" },
};

export const FLAGS = {
  reposted_image: { pts: -30, bad: "Flyer image seen before",    hint: "Same image was posted for an earlier event" },
  date_passed:    { pts: -40, bad: "Date already passed",         hint: "The flyer's date is before it was posted" },
  new_account:    { pts: -15, bad: "Brand-new account",           hint: "Account has very few posts or followers" },
  asks_payment:   { pts: -25, bad: "Asks for payment",            hint: "Free food that wants your card details is not free" },
};

export const CHECKIN_PTS = 8;     // each on-site "food is here" (max 3 counted)
export const GONE_PTS = -12;      // each on-site "it's gone / not real"

export function trust(ev) {
  const s = ev.signals || {};
  const f = ev.flags || {};
  const items = [];
  let score = 0;
  for (const [k, d] of Object.entries(SIGNALS)) {
    if (s[k]) { score += d.pts; items.push({ ok: true, label: d.good, hint: d.hint, pts: d.pts }); }
  }
  for (const [k, d] of Object.entries(FLAGS)) {
    if (f[k]) { score += d.pts; items.push({ ok: false, label: d.bad, hint: d.hint, pts: d.pts }); }
  }
  const here = Math.min(3, ev.checkins?.here || 0);
  const gone = ev.checkins?.gone || 0;
  if (here) { score += here * CHECKIN_PTS; items.push({ ok: true, label: `${ev.checkins.here} ${ev.checkins.here === 1 ? "person" : "people"} confirmed on site`, hint: "Check-ins only count within 150 m of the room during the event", pts: here * CHECKIN_PTS }); }
  if (gone) { score += gone * GONE_PTS; items.push({ ok: false, label: `${gone} said it's gone or fake`, hint: "On-site reports", pts: gone * GONE_PTS }); }
  score = Math.max(0, Math.min(100, score));
  const status = gone >= 3 || score < 25 ? "unverified" : score >= 65 ? "verified" : "likely";
  return { score, status, items };
}

export const STATUS_LABEL = { verified: "Verified", likely: "Likely real", unverified: "Unverified" };
