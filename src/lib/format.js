// Display helpers. The store is in NYC, so "today" and the greeting use New York time
// regardless of where the viewer is.
const TZ = "America/New_York";

export const usd = (n, cents = false) =>
  n == null || Number.isNaN(n)
    ? ""
    : n.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: cents ? 2 : 0,
        maximumFractionDigits: cents ? 2 : 0,
      });

/** YYYY-MM-DD in New York */
export const todayNY = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());

/** "HH:MM" (24h) in New York */
export const nowHHMM = () =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());

export const greeting = () => {
  const h = Number(nowHHMM().slice(0, 2));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

/** "Mon, Dec 14" */
export const fmtDay = (day) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export const daysBetween = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);

export const round2 = (n) => Math.round(n * 100) / 100;
