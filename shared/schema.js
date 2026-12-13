// Cellar Agent data contract. Source of truth for ENG1 (data/brain) and ENG2 (UI).
// Rule: only ADD fields. Never rename or remove. See CLAUDE.md.
// Dates are ISO strings: "YYYY-MM-DD" for days, full ISO for timestamps. Money is USD numbers.

export const CATEGORIES = ["wine_red", "wine_white", "rose", "sparkling", "spirits", "aperitif", "beer", "other"];
export const CHANNELS = ["walkin", "online", "private"];
export const INVOICE_STATUSES = ["scheduled", "approved", "paid", "failed"];
export const CARD_TYPES = ["order", "cash_warning", "payment", "trend", "info", "promo"];
export const CARD_ACTIONS = ["approve", "edit", "skip"];
export const CARD_STATUSES = ["pending", "approved", "edited", "skipped"];
/** NY SLA: distributor invoices are due 30 days after delivery. */
export const PAYMENT_TERMS_DAYS = 30;

/**
 * @typedef {"wine_red"|"wine_white"|"rose"|"sparkling"|"spirits"|"aperitif"|"beer"|"other"} Category
 * @typedef {"walkin"|"online"|"private"} Channel
 *
 * @typedef {Object} SaleRow
 * @property {string} date        YYYY-MM-DD
 * @property {string} sku
 * @property {string} name
 * @property {Category} category
 * @property {number} qty         bottles
 * @property {number} unit_price  retail $/btl
 * @property {Channel} channel
 *
 * @typedef {Object} Product
 * @property {string} sku
 * @property {string} name
 * @property {Category} category
 * @property {number} case_size   bottles per case (Aperol = 6)
 * @property {number} cost        wholesale $/btl (last paid)
 * @property {number} price       retail $/btl
 * @property {number} stock       bottles on hand
 *
 * @typedef {Object} SupplierPrice
 * @property {string} sku
 * @property {string} supplier
 * @property {number} price_per_btl
 * @property {number} case_size
 * @property {number} min_order_usd
 * @property {string} cutoff_time    "HH:MM" local; order before this for next delivery
 * @property {number} delivery_days  days after order
 * @property {string} source_url
 * @property {string} scraped_at     ISO timestamp
 *
 * @typedef {Object} TrendSignal
 * @property {Category} category
 * @property {string} [sku]
 * @property {number} score          -1..1
 * @property {string} reason
 * @property {string} source_url
 * @property {string} scraped_at
 *
 * @typedef {Object} ForecastDay
 * @property {string} date
 * @property {number} revenue        walkin + online (+ private)
 * @property {number} walkin
 * @property {number} online
 * @property {{precip_prob:number, temp:number}} weather   precip 0..100 %, temp °F
 * @property {string} why
 *
 * @typedef {Object} OrderLine
 * @property {string} sku
 * @property {string} name
 * @property {string} supplier
 * @property {number} cases
 * @property {number} case_size
 * @property {number} unit_price     $/btl
 * @property {number} total          cases * case_size * unit_price
 * @property {string} reason
 *
 * @typedef {Object} Invoice
 * @property {string} id
 * @property {string} supplier
 * @property {number} amount
 * @property {string} delivered_on
 * @property {string} due_on         delivered_on + 30 days
 * @property {"scheduled"|"approved"|"paid"|"failed"} status
 *
 * @typedef {Object} AgentCard
 * @property {string} id
 * @property {"order"|"cash_warning"|"payment"|"trend"|"info"} type
 * @property {string} title
 * @property {string} body
 * @property {number} [amount]
 * @property {Array<"approve"|"edit"|"skip">} actions
 * @property {Object} payload        type-specific: {lines:OrderLine[]} | {invoice:Invoice} | {signal:TrendSignal} | ...
 * @property {string} created_at
 * @property {string} status         pending|approved|edited|skipped
 */

// ---------- tiny validators: return [] when valid, else list of error strings ----------
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isStr = (v) => typeof v === "string" && v.length > 0;
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const oneOf = (list) => (v) => list.includes(v);

const RULES = {
  SaleRow: {
    date: (v) => DAY.test(v), sku: isStr, name: isStr, category: oneOf(CATEGORIES),
    qty: isNum, unit_price: isNum, channel: oneOf(CHANNELS),
  },
  Product: {
    sku: isStr, name: isStr, category: oneOf(CATEGORIES), case_size: (v) => Number.isInteger(v) && v > 0,
    cost: isNum, price: isNum, stock: isNum,
  },
  SupplierPrice: {
    sku: isStr, supplier: isStr, price_per_btl: isNum, case_size: (v) => Number.isInteger(v) && v > 0,
    min_order_usd: isNum, cutoff_time: (v) => /^\d{2}:\d{2}$/.test(v), delivery_days: isNum,
    source_url: isStr, scraped_at: isStr,
  },
  TrendSignal: {
    category: oneOf(CATEGORIES), sku: (v) => v === undefined || isStr(v), score: (v) => isNum(v) && v >= -1 && v <= 1,
    reason: isStr, source_url: isStr, scraped_at: isStr,
  },
  ForecastDay: {
    date: (v) => DAY.test(v), revenue: isNum, walkin: isNum, online: isNum,
    weather: (w) => w && isNum(w.precip_prob) && isNum(w.temp), why: isStr,
  },
  OrderLine: {
    sku: isStr, name: isStr, supplier: isStr, cases: (v) => Number.isInteger(v) && v >= 0,
    case_size: (v) => Number.isInteger(v) && v > 0, unit_price: isNum, total: isNum, reason: isStr,
  },
  Invoice: {
    id: isStr, supplier: isStr, amount: isNum, delivered_on: (v) => DAY.test(v), due_on: (v) => DAY.test(v),
    status: oneOf(INVOICE_STATUSES),
  },
  AgentCard: {
    id: isStr, type: oneOf(CARD_TYPES), title: isStr, body: isStr, amount: (v) => v === undefined || isNum(v),
    actions: (a) => Array.isArray(a) && a.every(oneOf(CARD_ACTIONS)), payload: (p) => p && typeof p === "object",
    created_at: isStr, status: isStr,
  },
};
export const SHAPES = Object.keys(RULES);

/** @returns {string[]} errors (empty = valid) */
export function validate(shape, obj) {
  const rules = RULES[shape];
  if (!rules) return [`unknown shape ${shape}`];
  if (!obj || typeof obj !== "object") return [`${shape}: not an object`];
  const errs = [];
  for (const [k, ok] of Object.entries(rules)) if (!ok(obj[k])) errs.push(`${shape}.${k} invalid: ${JSON.stringify(obj[k])}`);
  return errs;
}
/** Validate an array; returns errors prefixed with the index. */
export function validateAll(shape, arr) {
  if (!Array.isArray(arr)) return [`${shape}[]: not an array`];
  return arr.flatMap((o, i) => validate(shape, o).map((e) => `[${i}] ${e}`));
}
export const isValid = (shape, obj) => validate(shape, obj).length === 0;

// ---------- shared date helpers (UTC-safe day math) ----------
export const addDays = (day, n) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dueOn = (deliveredOn) => addDays(deliveredOn, PAYMENT_TERMS_DAYS);
