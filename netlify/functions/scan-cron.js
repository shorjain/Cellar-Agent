// Every 20 minutes, hand off to the background scanner.
export default async () => {
  const site = process.env.URL;
  if (site) await fetch(`${site}/.netlify/functions/scan-background`, { method: "POST", body: "{}" }).catch(() => {});
};

export const config = { schedule: "*/20 * * * *" };
