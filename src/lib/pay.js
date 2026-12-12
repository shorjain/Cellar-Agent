// Supplier payments client. Talks to the Netlify Server pay API (/api/pay/*) with live SSE updates.
// If the server isn't there (vite preview, static host), it runs the same simulated rail in the browser.
import { useCallback, useEffect, useState } from "react";
import { createTransfer, statusAt } from "../../netlify/server/payments.mjs";

const BASE = "/api/pay";
const LOCAL_KEY = "cellar.pay.v1";

const isJson = (r) => r.ok && (r.headers.get("content-type") || "").includes("json");
const resolve = (t) => ({ ...t, ...statusAt(t) });
const byId = (list) => Object.fromEntries(list.map((t) => [t.id, t]));

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}"); } catch { return {}; }
}
function saveLocal(map) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(map)); } catch { /* not persisted */ }
}

async function fetchTransfers() {
  try {
    const r = await fetch(`${BASE}/transfers`);
    if (!isJson(r)) throw new Error(r.status);
    const j = await r.json();
    return { server: true, mode: j.mode, transfers: byId(j.transfers) };
  } catch {
    const local = loadLocal();
    return { server: false, mode: "sandbox-simulated (in browser)", transfers: byId(Object.values(local).map(resolve)) };
  }
}

/** Live transfers + actions. byInvoice = latest transfer per invoice id. */
export function usePay() {
  const [state, setState] = useState({ ready: false, server: false, mode: null, transfers: {} });

  useEffect(() => {
    let es, timer, alive = true;
    fetchTransfers().then((s) => {
      if (!alive) return;
      setState({ ready: true, ...s });
      if (s.server && "EventSource" in window) {
        es = new EventSource(`${BASE}/events`);
        es.addEventListener("hello", (e) => setState((p) => ({ ...p, transfers: byId(JSON.parse(e.data).transfers) })));
        es.addEventListener("transfer", (e) => {
          const t = JSON.parse(e.data);
          setState((p) => ({ ...p, transfers: { ...p.transfers, [t.id]: t } }));
        });
      }
      // Statuses follow each transfer's timeline, so re-resolving locally keeps the UI moving even between pushes.
      timer = setInterval(() => setState((p) => ({ ...p, transfers: byId(Object.values(p.transfers).map(resolve)) })), 1000);
    });
    return () => { alive = false; es?.close(); clearInterval(timer); };
  }, []);

  const approve = useCallback(async (invoice, opts = {}) => {
    const inv = { id: invoice.id, supplier: invoice.supplier, amount: invoice.amount, due_on: invoice.due_on };
    let t;
    if (state.server) {
      const r = await fetch(`${BASE}/approve`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invoice: inv, ...opts }),
      });
      if (!isJson(r)) throw new Error(`pay server ${r.status}`);
      t = (await r.json()).transfer;
    } else {
      const local = loadLocal();
      const raw = createTransfer(inv, opts);
      saveLocal({ ...local, [raw.id]: raw });
      t = resolve(raw);
    }
    setState((p) => ({ ...p, transfers: { ...p.transfers, [t.id]: t } }));
    return t;
  }, [state.server]);

  const reset = useCallback(async () => {
    if (state.server) await fetch(`${BASE}/reset`, { method: "POST" }).catch(() => {});
    saveLocal({});
    setState((p) => ({ ...p, transfers: {} }));
  }, [state.server]);

  const byInvoice = {};
  for (const t of Object.values(state.transfers).sort((a, b) => a.created_at.localeCompare(b.created_at))) byInvoice[t.invoice_id] = t;

  return { ...state, byInvoice, approve, reset };
}

export const RAIL_LABEL = { ach: "ACH", wire: "Wire" };
export const STEP_LABEL = { pending_submission: "Sending…", submitted: "At the bank…", settled: "Paid", returned: "Bounced" };
