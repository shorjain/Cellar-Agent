// Small shared helpers for the brain (pure, no I/O).
export const DAY_MS = 86400000;
export const addDays = (day, n) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY_MS);
export const dow = (day) => new Date(day + "T12:00:00Z").getUTCDay();
export const r0 = (n) => Math.round(n);
export const r2 = (n) => Math.round(n * 100) / 100;
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const usd = (n) => (n < 0 ? "-" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
export const fmtDay = (day) => new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Today's date in New York (YYYY-MM-DD); DEMO_TODAY overrides for reproducible demos/tests. */
export function todayNY(env = typeof process !== "undefined" ? process.env : {}) {
  if (env.DEMO_TODAY) return env.DEMO_TODAY;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
/** Minutes since midnight in New York (for the 4pm order cutoff). */
export function nowMinutesNY(env = typeof process !== "undefined" ? process.env : {}) {
  if (env.DEMO_NOW) { const [h, m] = env.DEMO_NOW.split(":").map(Number); return h * 60 + m; }
  const [h, m] = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()).split(":").map(Number);
  return (h % 24) * 60 + m;
}
export const toMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// ---------- store calendar ----------
const nthWeekday = (y, month0, wd, n) => {
  const d = new Date(Date.UTC(y, month0, 1));
  while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() + 1);
  d.setUTCDate(d.getUTCDate() + 7 * (n - 1));
  return d.toISOString().slice(0, 10);
};
export const thanksgiving = (y) => nthWeekday(y, 10, 4, 4);

/** Fixed-date days that matter for a liquor store (aligned by calendar date across years, not weekday). */
export const FIXED_DAYS = {
  "12-24": "Christmas Eve",
  "12-25": "Christmas Day (closed by NY law)",
  "12-26": "day after Christmas",
  "12-30": "day before New Year's Eve",
  "12-31": "New Year's Eve",
  "01-01": "New Year's Day",
  "02-13": "day before Valentine's",
  "02-14": "Valentine's Day",
  "07-03": "day before July 4th",
  "07-04": "July 4th",
};
/** Moving holidays: {label, offset} relative to an anchor computed per year. */
export function movingHoliday(day) {
  const y = +day.slice(0, 4);
  const tg = thanksgiving(y);
  const o = daysBetween(tg, day);
  if (o === -2) return { label: "two days before Thanksgiving", anchor: "thanksgiving", offset: -2 };
  if (o === -1) return { label: "day before Thanksgiving", anchor: "thanksgiving", offset: -1 };
  if (o === 0) return { label: "Thanksgiving", anchor: "thanksgiving", offset: 0 };
  return null;
}
export const holidayLabel = (day) => FIXED_DAYS[day.slice(5)] || movingHoliday(day)?.label || null;
