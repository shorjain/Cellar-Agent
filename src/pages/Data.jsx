// Upload: the two files Cellar Agent works from. Sales (what comes in) and supplier invoices (what you owe).
// Files are read on this phone; only the parsed totals are saved. Until both are in, the app is empty.
// Start over clears the files plus this browser's approvals, payments and chat (to rerun the demo).
import { useEffect, useState } from "react";
import { navigate } from "../App.jsx";
import { usd, fmtDay } from "../lib/format.js";
import { readText, parseInvoices, parseSales, saveData, clearData, fetchDataStatus, forgetDataStatus } from "../lib/ownerData.js";
import StoreSite from "../components/StoreSite.jsx";

export async function startOver() {
  await clearData();
  await fetch("/api/pay/reset", { method: "POST" }).catch(() => {});
  for (const k of ["cellar.feed.v1", "cellar.pay.v1", "cellar.chat.v1"]) localStorage.removeItem(k);
}

const FIELD_LABEL = {
  supplier: "Supplier", amount: "Amount owed", delivered_on: "Delivery date",
  date: "Sale date", name: "Product name", qty: "Quantity", "unit_price|total": "Price or line total",
};
const OVERRIDE_KEY = { "unit_price|total": "total" };
const fmtDate = (iso) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

export default function Data() {
  const [status, setStatus] = useState(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => { fetchDataStatus({ fresh: true }).then((s) => { setStatus(s); setOffline(!!s.offline); }); }, []);
  const refresh = (s) => { forgetDataStatus(); setStatus(s); };

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="font-display text-3xl text-wine-950">Upload</h1>
      </header>
      <p className="mt-3 text-base text-muted">
        Cellar Agent works from two files: <strong className="text-ink">what you sell</strong> and <strong className="text-ink">what you owe suppliers</strong>.
        Files are read on this phone; only the totals are saved.
      </p>
      {offline && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Can't reach the server, so files can be checked here but not saved.</p>}

      <StoreSite disabled={offline} />

      <Importer
        kind="sales" title="Sales" current={status?.sales}
        hint="Your POS sales export (Square, Lightspeed, Clover, Shopify…) as a CSV, one row per item sold. A year or more of history makes the forecast much better."
        parse={parseSales} example="/samples/sales.csv"
        currentLine={(c) => `${c.days.toLocaleString()} days · ${fmtDay(c.first_day)} ${c.first_day.slice(0, 4)} to ${fmtDay(c.last_day)}`}
        onSaved={refresh} disabled={offline}
        Preview={SalesPreview}
      />
      <Importer
        kind="invoices" title="Supplier invoices" current={status?.invoices}
        hint="A CSV or JSON export of your bills: QuickBooks “Unpaid bills”, Xero, your distributor portal, or a spreadsheet with supplier, amount and delivery date. Due dates past 30 days are moved to NY's 30-day limit."
        parse={parseInvoices} example="/samples/invoices.csv"
        currentLine={(c) => `${c.unpaid} unpaid · ${usd(c.owed)} owed`}
        onSaved={refresh} disabled={offline}
        Preview={InvoicePreview}
      />

      {status?.invoices && status?.sales && (
        <button onClick={() => navigate("/restock")}
          className="mt-8 h-14 w-full rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 active:bg-wine-900">
          See what the agent found
        </button>
      )}
      {(status?.invoices || status?.sales) && (
        <button onClick={async () => { if (!confirm("Clear both files, approvals, payments and chat?")) return; await startOver(); refresh({ invoices: null, sales: null }); }}
          className="mt-4 w-full rounded-xl border border-cream-300 py-3 text-base font-semibold text-wine-800 active:bg-cream-200">
          Start over
        </button>
      )}
    </main>
  );
}

export function Importer({ kind, title, hint, current, currentLine, parse, example, onSaved, disabled, Preview }) {
  const [file, setFile] = useState(null);       // { name, text }
  const [result, setResult] = useState(null);
  const [overrides, setOverrides] = useState({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const run = (f, ov) => {
    setBusy(true);
    // let the "Reading…" state paint before a big parse
    setTimeout(() => { setResult(parse(f.text, f.name, ov)); setBusy(false); }, 30);
  };
  const choose = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setMsg(null); setOverrides({}); setResult(null); setBusy(true);
    try {
      const text = await readText(f);
      const fx = { name: f.name, text };
      setFile(fx);
      run(fx, {});
    } catch (err) {
      setBusy(false);
      setResult({ ok: false, error: `Couldn't read ${f.name}: ${err.message}` });
    }
  };
  const pick = (field, col) => {
    const ov = { ...overrides, [OVERRIDE_KEY[field] || field]: col };
    setOverrides(ov);
    run(file, ov);
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await saveData(kind, result.payload);
      onSaved(r.status);
      setMsg(r.where === "memory" ? "Saved for this session (local server)." : "Saved. Every screen and the chat now use it.");
      setResult(null); setFile(null);
    } catch (err) {
      setMsg(err.message);
    }
    setBusy(false);
  };

  return (
    <section className="mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-xl text-wine-950">{title}</h2>
        {current
          ? <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">Your file</span>
          : <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">Not added yet</span>}
      </div>
      {current && (
        <p className="mt-1 text-sm text-ink">
          <span className="font-semibold">{current.file_name}</span> · {currentLine(current)}
          <span className="text-muted"> · added {fmtDate(current.imported_at)}</span>
        </p>
      )}
      <p className="mt-2 text-sm text-muted">{hint}</p>

      <div className="mt-3 flex items-center gap-3">
        <label className={`inline-flex h-12 cursor-pointer items-center rounded-xl bg-wine-800 px-5 text-base font-semibold text-cream-50 active:bg-wine-900 ${busy ? "opacity-60" : ""}`}>
          {current ? "Replace file" : "Choose file"}
          <input type="file" accept=".csv,.json,.txt,.gz,text/csv,application/json" className="sr-only" onChange={choose} disabled={busy} />
        </label>
        {example && <a href={example} download className="text-sm font-medium text-wine-700 underline">Example file</a>}
      </div>

      {busy && !result && <p className="mt-3 text-sm text-muted">Reading {file?.name || "file"}…</p>}
      {msg && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{msg}</p>}

      {result && !result.ok && (
        <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-900">
          <p className="font-semibold">{result.error}</p>
          {result.missing?.length > 0 && result.headers && (
            <div className="mt-2 space-y-2">
              <p>Tell me which column is which:</p>
              {result.missing.map((f) => (
                <label key={f} className="flex items-center justify-between gap-3">
                  <span className="text-ink">{FIELD_LABEL[f] || f}</span>
                  <select className="h-10 max-w-[60%] rounded-lg border border-cream-300 bg-white px-2 text-ink" defaultValue=""
                    onChange={(e) => e.target.value && pick(f, e.target.value)}>
                    <option value="">Pick a column…</option>
                    {result.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {result?.ok && (
        <div className="mt-3 rounded-xl bg-cream-100 p-3">
          <Preview p={result.preview} />
          <div className="mt-3 flex gap-2">
            <button onClick={save} disabled={busy || disabled}
              className="h-12 flex-1 rounded-xl bg-wine-800 text-base font-semibold text-cream-50 active:bg-wine-900 disabled:opacity-50">
              Use this file
            </button>
            <button onClick={() => { setResult(null); setFile(null); }} className="h-12 rounded-xl px-4 text-base font-medium text-muted active:bg-cream-200">Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}

function Mapping({ mapping }) {
  return (
    <p className="mt-2 text-xs text-muted">
      Columns used: {Object.entries(mapping).map(([f, c]) => `${c} → ${FIELD_LABEL[f] || f.replace("_", " ")}`).join(" · ")}
    </p>
  );
}

function Rejected({ rows, warnings }) {
  return (
    <>
      {warnings?.length > 0 && <p className="mt-2 text-xs text-amber-900">{warnings.length} due date{warnings.length > 1 ? "s" : ""} moved to the 30-day limit.</p>}
      {rows?.length > 0 && (
        <details className="mt-2 text-xs text-muted">
          <summary>{rows.length} row{rows.length > 1 ? "s" : ""} skipped</summary>
          <ul className="mt-1 list-disc pl-4">{rows.slice(0, 5).map((r, i) => <li key={i}>Row {r.row ?? r.line ?? "?"}: {r.reason || r.errors?.join("; ") || "not understood"}</li>)}</ul>
        </details>
      )}
    </>
  );
}

export function InvoicePreview({ p }) {
  return (
    <>
      <p className="text-base"><strong>{p.count}</strong> invoices · <strong>{p.unpaid}</strong> unpaid to {p.suppliers} supplier{p.suppliers === 1 ? "" : "s"}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{usd(p.owed)} owed</p>
      {p.first_due && <p className="text-sm text-muted">Due {fmtDay(p.first_due)} to {fmtDay(p.last_due)}</p>}
      {p.soonest.length > 0 && (
        <ul className="mt-2 divide-y divide-cream-300 text-sm">
          {p.soonest.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 py-1.5">
              <span className="min-w-0 truncate">{i.supplier} <span className="text-muted">· due {fmtDay(i.due_on)}</span></span>
              <span className="shrink-0 font-semibold tabular-nums">{usd(i.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <Mapping mapping={p.mapping} />
      <Rejected rows={p.rejected} warnings={p.warnings} />
    </>
  );
}

export function SalesPreview({ p }) {
  return (
    <>
      <p className="text-base"><strong>{p.days.toLocaleString()}</strong> days of sales · {p.skus.toLocaleString()} products</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{usd(p.per_day)} / day</p>
      <p className="text-sm text-muted">{fmtDay(p.first)} {p.first.slice(0, 4)} to {fmtDay(p.last)} {p.last.slice(0, 4)} · {usd(p.total)} total · {p.rows.toLocaleString()} rows</p>
      <Mapping mapping={p.mapping} />
      <Rejected rows={p.rejected} />
    </>
  );
}
