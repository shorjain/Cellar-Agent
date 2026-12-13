// The owner's own data, imported from files in the app (Your data screen). Kept in Netlify Blobs so every
// function and the chat server see it; falls back to process memory where Blobs isn't available (plain
// `node`, tests), which still works for `npm run serve` because all functions share one process there.
//   invoices: { list: Invoice[], file_name, imported_at, warnings, rejected }
//   sales:    { daily: DailySummary[], skus: SkuSummary[], file_name, imported_at, first_day, last_day, rows }
import { getStore } from "@netlify/blobs";
import { validateAll } from "./schema.js";

const STORE = "cellar-data";
const KINDS = ["invoices", "sales", "profile"]; // profile: what the store carries, read from its website at onboarding
const mem = new Map();
let cache = { at: 0, v: null };
const TTL = 3000;

function blobs() {
  try { return getStore({ name: STORE, consistency: "strong" }); } catch { return null; }
}

async function read(kind) {
  const s = blobs();
  if (s) {
    try { return (await s.get(kind, { type: "json" })) ?? null; } catch { /* no Blobs context: memory */ }
  }
  return mem.get(kind) ?? null;
}

async function write(kind, value) {
  mem.set(kind, value);
  const s = blobs();
  if (!s) return "memory";
  try {
    if (value == null) await s.delete(kind); else await s.setJSON(kind, value);
    return "blobs";
  } catch { return "memory"; }
}

/** { invoices, sales } as imported by the owner (null = using the sample). Cached for a few seconds. */
export async function getOwnerData({ fresh = false } = {}) {
  if (!fresh && cache.v && Date.now() - cache.at < TTL) return cache.v;
  const [invoices, sales, profile] = await Promise.all(KINDS.map(read));
  cache = { at: Date.now(), v: { invoices, sales, ...(profile && { profile }) } };
  return cache.v;
}

/** Version string that changes whenever the owner's data changes (for memo keys). */
export const dataVersion = (d) => `${d?.invoices?.imported_at || "sample"}|${d?.sales?.imported_at || "sample"}|${d?.profile?.imported_at || "-"}`;

export function checkPayload(kind, body) {
  if (!KINDS.includes(kind)) return `unknown data kind "${kind}"`;
  if (kind === "profile") {
    if (!body?.url) return "profile needs the store's website";
    if (!body.app_regions || typeof body.app_regions !== "object") return "profile has no regions";
    return null;
  }
  if (kind === "invoices") {
    if (!Array.isArray(body?.list) || !body.list.length) return "no invoices in the file";
    if (body.list.length > 20000) return "too many invoices (max 20,000)";
    const errs = validateAll("Invoice", body.list);
    if (errs.length) return `invalid invoices: ${errs.slice(0, 3).join("; ")}`;
  } else {
    if (!Array.isArray(body?.daily) || body.daily.length < 28) return "need at least 4 weeks of daily sales";
    if (!Array.isArray(body?.skus)) return "missing product summary";
    if (body.daily.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || typeof d.revenue !== "number")) return "daily sales rows are malformed";
  }
  return null;
}

export async function saveOwnerData(kind, body) {
  const err = checkPayload(kind, body);
  if (err) throw new Error(err);
  const value = { ...body, imported_at: new Date().toISOString() };
  const where = await write(kind, value);
  cache = { at: 0, v: null };
  return { where, imported_at: value.imported_at };
}

export async function clearOwnerData(kind) {
  for (const k of kind ? [kind] : KINDS) await write(k, null);
  cache = { at: 0, v: null };
}

/** Small status object for the UI (no big arrays). */
export async function ownerDataStatus() {
  const d = await getOwnerData({ fresh: true });
  const inv = d.invoices, s = d.sales;
  return {
    invoices: inv ? { file_name: inv.file_name, imported_at: inv.imported_at, count: inv.list.length, unpaid: inv.list.filter((i) => i.status !== "paid").length, owed: Math.round(inv.list.filter((i) => i.status !== "paid").reduce((a, i) => a + i.amount, 0)) } : null,
    sales: s ? { file_name: s.file_name, imported_at: s.imported_at, days: s.daily.length, first_day: s.first_day, last_day: s.last_day, skus: s.skus.length } : null,
    ...(d.profile && { profile: { url: d.profile.url, name: d.profile.name, image: d.profile.image, imported_at: d.profile.imported_at, total_wines: d.profile.total_wines } }),
  };
}
