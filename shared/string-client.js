// Thin client for String (usestring.ai): search, fetch (markdown or JSON-Schema extraction), and the
// stealth browser over CDP. Works keyless for search/fetch within String's daily allowance.
// Key: process.env.STRING_API_KEY (never logged, never committed).
const API = "https://request.usestring.ai/v1";
const BROWSER_WSS = "wss://browser.usestring.ai/v1/connect";

export const hasKey = () => !!process.env.STRING_API_KEY;
const headers = () => ({
  "content-type": "application/json",
  ...(hasKey() ? { authorization: `Bearer ${process.env.STRING_API_KEY}` } : {}),
});

export class StringError extends Error {
  constructor(status, body) {
    super(`String ${status}: ${body?.code || body?.error || ""} ${body?.message || ""}`.trim());
    this.status = status;
    this.code = body?.code;
    this.retryable = !!body?.retryable;
  }
}

async function post(path, body, { timeoutMs = 90000 } = {}) {
  const r = await fetch(API + path, { method: "POST", headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!r.ok) throw new StringError(r.status, typeof data === "object" ? data : { message: String(text).slice(0, 200) });
  return { data, finalUrl: r.headers.get("x-final-url"), schemaApplied: r.headers.get("x-json-schema-applied") };
}

/** Web search. @returns {Promise<Array<{position,title,url,displayUrl,snippet,source}>>} */
export async function search(query, opts = {}, { timeoutMs } = {}) {
  const body = { query, ...(hasKey() ? opts : {}) }; // engine/country need a key
  const { data } = await post("/search", body, timeoutMs ? { timeoutMs } : undefined);
  return data.results || [];
}

/** Fetch a page as markdown. @returns {Promise<{text:string, finalUrl:string}>} */
export async function fetchMarkdown(url, opts = {}) {
  const { data, finalUrl } = await post("/fetch", { url, format: "markdown", ...opts });
  const text = typeof data === "string" ? data : data?.data ?? "";
  return { text, finalUrl: finalUrl || url };
}

/** Fetch a page and extract fields with a JSON Schema (needs a key). Returns null when extraction falls back. */
export async function fetchExtract(url, jsonSchema) {
  const { data, finalUrl, schemaApplied } = await post("/fetch", { url, jsonSchema });
  if (schemaApplied === "false" || data?.extracted === false) return null;
  return { data, finalUrl: finalUrl || url };
}

/**
 * Run fn(page, browser) inside one String stealth-browser session (Playwright over CDP). Needs a key.
 * The session is reused across navigations so anti-bot cookies carry over.
 */
export async function withBrowser(fn, { timeout = "10m" } = {}) {
  if (!hasKey()) throw new StringError(401, { code: "no_key", message: "String browser needs STRING_API_KEY" });
  const pkg = "playwright-core"; // variable so serverless bundlers don't pull Playwright into functions
  const { chromium } = await import(pkg);
  const browser = await chromium.connectOverCDP(`${BROWSER_WSS}?timeout=${timeout}`, {
    headers: { Authorization: `Bearer ${process.env.STRING_API_KEY}` },
  });
  try {
    const ctx = browser.contexts()[0] || (await browser.newContext());
    const page = await ctx.newPage();
    return await fn(page, browser);
  } finally {
    await browser.close().catch(() => {});
  }
}

const CHALLENGE = /just a moment|verif|attention required|are you a robot|captcha|access denied|pardon our interruption/i;
/** Navigate and wait until a bot challenge (if any) has cleared. Returns page innerText. */
export async function gotoPastChallenge(page, url, { maxWaitMs = 45000 } = {}) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 }).catch(() => {});
  const t0 = Date.now();
  let text = "";
  while (Date.now() - t0 < maxWaitMs) {
    await page.waitForTimeout(1500);
    try {
      await page.waitForLoadState("domcontentloaded", { timeout: 10000 });
      text = await page.evaluate(() => document.body?.innerText || "");
      const title = await page.title();
      if (title && text.length > 500 && !CHALLENGE.test(title + " " + text.slice(0, 400))) return text;
    } catch { /* navigating (challenge redirect); keep waiting */ }
  }
  return text;
}

/** Pull "$12.34"-style prices out of free text. */
export function pricesIn(text) {
  return [...String(text).matchAll(/\$\s?(\d{1,4}(?:,\d{3})*(?:\.\d{2})?)/g)].map((m) => parseFloat(m[1].replace(/,/g, ""))).filter((n) => n > 0);
}
export const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
