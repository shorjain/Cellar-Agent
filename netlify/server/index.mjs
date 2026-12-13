// Cellar Agent pay server (Netlify Server: long-running Node process).
// Owns supplier payments: approve -> transfer -> live status over SSE -> invoice paid / failed.
// Transfers are SIMULATED (sandbox). Increase-shaped so a real rail can replace payments.mjs later.
//
//   GET  /api/pay/transfers        -> { mode, transfers: Transfer[] }
//   POST /api/pay/approve          { invoice:{id,supplier,amount,due_on}, rail?, simulate?:"fail" } -> { transfer }
//   GET  /api/pay/events           -> text/event-stream: "transfer" events as statuses change
//   POST /api/pay/reset            -> clears all transfers (demo)
import { getStore } from "@netlify/blobs";
import { createTransfer, statusAt, MODE } from "./payments.mjs";
import { answer, cleanHistory, hasModel } from "./chat.mjs";
import { answerStock } from "./stock-chat.mjs";
import { addInvoice, removeInvoice } from "./chat-ui.mjs";
import { readStore } from "../../shared/store-profile.js";
import { readInvoiceDoc } from "./read-invoice.mjs";
import { locateShop } from "./locate.mjs";
import { saveOwnerData, getOwnerData } from "../../shared/owner-data.js";
import { shopSimilarity } from "../../shared/brain/fit.js";
import { storePriceChecks } from "../../shared/brain/pricecheck.js";

export const config = { path: ["/api/pay/*", "/api/chat", "/api/chat/*", "/api/onboard/*"], scale: { max: 1 } };

const KEY = "transfers";
let cache = null; // { [id]: Transfer } — the single instance keeps the live copy, Blobs keeps it across restarts
const subscribers = new Set();
const enc = new TextEncoder();

function blobStore() {
  try {
    return getStore("cellar-pay");
  } catch {
    return null; // no Blobs context (e.g. plain local node): memory only
  }
}

async function load() {
  if (cache) return cache;
  try {
    cache = (await blobStore()?.get(KEY, { type: "json" })) || {};
  } catch (e) {
    console.warn("[pay] blobs read failed, using memory", e.message);
    cache = {};
  }
  return cache;
}

async function save() {
  try {
    await blobStore()?.setJSON(KEY, cache);
  } catch (e) {
    console.warn("[pay] blobs write failed", e.message);
  }
}

/** Transfer with its status resolved for "now" (statuses advance on a timeline, so restarts can't strand them). */
const view = (t, now = Date.now()) => ({ ...t, ...statusAt(t, now) });

function broadcast(t) {
  const msg = enc.encode(`event: transfer\ndata: ${JSON.stringify(view(t))}\n\n`);
  for (const s of subscribers) {
    try {
      s.enqueue(msg);
    } catch {
      subscribers.delete(s);
    }
  }
}

/** Push each future status change to live clients when it happens. */
function scheduleBroadcasts(t) {
  for (const step of t.timeline) {
    const ms = Date.parse(step.at) - Date.now();
    if (ms > 0) setTimeout(() => broadcast(t), ms + 50);
  }
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/chat") return chat(req);
  if (url.pathname === "/api/chat/invoice") return invoice(req, url);
  if (url.pathname === "/api/onboard/site") return onboardSite(req);
  if (url.pathname === "/api/onboard/locate") return onboardLocate(req);
  if (url.pathname === "/api/onboard/read-invoice") {
    if (req.method !== "POST") return json({ error: "POST {media_type, data, name}" }, 405);
    try {
      return json({ invoices: await readInvoiceDoc(await req.json().catch(() => ({}))) });
    } catch (e) {
      console.error("[read-invoice]", e?.status || "", e?.message);
      return json({ error: e?.status ? "Couldn't read that document right now" : e.message }, e?.status ? 502 : 400);
    }
  }
  if (!url.pathname.startsWith("/api/pay/")) {
    // Local `netlify dev` doesn't apply config.path, so the server sees the app's own requests too:
    // hand them to the Vite dev server ([dev] targetPort in netlify.toml).
    if (process.env.NETLIFY_DEV) {
      const headers = new Headers(req.headers);
      for (const h of ["upgrade", "connection", "host"]) headers.delete(h); // fetch can't proxy WebSocket upgrades (Vite HMR)
      const r = await fetch(`http://localhost:5173${url.pathname}${url.search}`, { headers });
      return new Response(r.body, { status: r.status, headers: r.headers });
    }
    // Deployed safety net: a page path that reaches the server gets the SPA shell (a static file, so no loop).
    if (req.method === "GET" && (req.headers.get("accept") || "").includes("text/html")) {
      const shell = await fetch(new URL("/index.html", url));
      return new Response(shell.body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    }
    return json({ error: "not found" }, 404);
  }
  const route = url.pathname.replace(/^\/api\/pay/, "");

  if (req.method === "GET" && route === "/transfers") {
    const all = await load();
    return json({ mode: MODE, transfers: Object.values(all).map((t) => view(t)) });
  }

  if (req.method === "POST" && route === "/approve") {
    const body = await req.json().catch(() => ({}));
    const inv = body.invoice;
    if (!inv?.id || !(inv.amount > 0)) return json({ error: "invoice {id, supplier, amount, due_on} required" }, 400);
    const all = await load();
    const open = Object.values(all).find((t) => t.invoice_id === inv.id && !["returned"].includes(view(t).status));
    if (open) return json({ transfer: view(open) }); // one live transfer per invoice
    const t = createTransfer(inv, { rail: body.rail, simulate: body.simulate });
    all[t.id] = t;
    await save();
    broadcast(t);
    scheduleBroadcasts(t);
    return json({ transfer: view(t) }, 201);
  }

  if (req.method === "GET" && route === "/events") {
    let ctrl, ping;
    const stream = new ReadableStream({
      async start(c) {
        ctrl = c;
        subscribers.add(c);
        const all = await load();
        c.enqueue(enc.encode(`event: hello\ndata: ${JSON.stringify({ mode: MODE, transfers: Object.values(all).map((t) => view(t)) })}\n\n`));
        ping = setInterval(() => {
          try { c.enqueue(enc.encode(": ping\n\n")); } catch { clearInterval(ping); }
        }, 15000);
      },
      cancel() {
        clearInterval(ping);
        subscribers.delete(ctrl);
      },
    });
    req.signal?.addEventListener("abort", () => { clearInterval(ping); subscribers.delete(ctrl); });
    return new Response(stream, {
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
    });
  }

  if (req.method === "POST" && route === "/reset") {
    cache = {};
    await save();
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
};

// POST /api/chat {messages:[{role,content}]} -> text/event-stream of tool / text / done / error events.
// GET /api/chat -> { model: boolean } so the UI can say whether answers come from Claude or the tools alone.
async function chat(req) {
  if (req.method === "GET") return json({ model: hasModel() });
  if (req.method !== "POST") return json({ error: "POST {messages}" }, 405);
  const body = await req.json().catch(() => ({}));
  const history = cleanHistory(body.messages);
  if (!history.length) return json({ error: "messages must end with a user question" }, 400);
  const stream = new ReadableStream({
    async start(c) {
      const send = (event, data) => {
        try { c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* client left */ }
      };
      try {
        // Stock up sends its cart: the agent there talks about (and edits) the order being built
        if (body.stock) await answerStock(history, body.stock, send, { hasModel });
        else await answer(history, send);
      } catch (e) {
        send("error", { message: "Something went wrong. Try again." });
        console.error("[chat]", e);
      }
      try { c.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" } });
}

// POST /api/chat/invoice {invoice} -> owner approved an invoice read from a photo; add it to their bills.
// DELETE /api/chat/invoice?id= -> undo.
async function invoice(req, url) {
  try {
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      return json({ invoice: await addInvoice(body.invoice || {}) }, 201);
    }
    if (req.method === "DELETE") return json({ removed: await removeInvoice(url.searchParams.get("id") || "") });
    return json({ error: "POST {invoice} or DELETE ?id=" }, 405);
  } catch (e) {
    return json({ error: e.message }, 400);
  }
}

// POST /api/onboard/site {url} -> text/event-stream: "step" {text} as String reads the site, then "profile" {...}.
// GET  /api/onboard/site       -> { profile } saved earlier (or null).
async function onboardSite(req) {
  if (req.method === "GET") {
    const o = await getOwnerData({ fresh: true });
    return json({ profile: o.profile ? summary(o.profile) : null });
  }
  if (req.method !== "POST") return json({ error: "POST {url}" }, 405);
  const body = await req.json().catch(() => ({}));
  const stream = new ReadableStream({
    async start(c) {
      const send = (event, data) => { try { c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* client left */ } };
      try {
        const profile = await readStore(body.url, (text) => send("step", { text }));
        const out = summary(profile);
        await saveOwnerData("profile", profile);
        send("profile", out);
      } catch (e) {
        send("error", { message: e.message || "Couldn't read that website" });
      }
      try { c.close(); } catch { /* closed */ }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" } });
}

// POST /api/onboard/locate {input} -> text/event-stream: "step" {text}, "shop" {name,lat,lon,...}, "nearby" {radius_mi, shops[]}.
async function onboardLocate(req) {
  if (req.method !== "POST") return json({ error: "POST {input}" }, 405);
  const body = await req.json().catch(() => ({}));
  const stream = new ReadableStream({
    async start(c) {
      const send = (event, data) => { try { c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* client left */ } };
      try { await locateShop(String(body.input || ""), send); } catch (e) { send("error", { message: e.message || "Couldn't find that shop" }); }
      try { c.close(); } catch { /* closed */ }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" } });
}

/** Profile + derived facts for the onboarding screen (product list trimmed). */
function summary(profile) {
  const pc = storePriceChecks(profile);
  const { products, ...rest } = profile;
  return {
    ...rest, shelf_count: products?.length || 0,
    similar_shops: shopSimilarity(profile),
    price_checks: { checked: pc.checked, matched: pc.matched, cheaper_elsewhere: pc.cheaper_elsewhere.length, cheaper_here: pc.cheaper_here, top: pc.cheaper_elsewhere.slice(0, 3) },
  };
}
