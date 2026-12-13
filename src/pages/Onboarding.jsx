// Onboarding, 3 steps: your store (website) -> your sales -> your supplier invoices. Then the app opens on Stock up (/restock).
// Each data step has a file option, "connect" options (not wired yet: they say so), and Load sample data.
import { useEffect, useState } from "react";
import { navigate } from "../App.jsx";
import { usd, fmtDay } from "../lib/format.js";
import { parseInvoices, parseSales, saveData, fetchDataStatus, forgetDataStatus } from "../lib/ownerData.js";
import { shrink, toBase64 } from "../lib/images.js";
import StoreSite from "../components/StoreSite.jsx";
import { Importer, SalesPreview, InvoicePreview, startOver } from "./Data.jsx";
import { peekPendingSite } from "../lib/shopMap.js";

const STEPS = ["Your store", "Sales", "Invoices"];
const SALES_SOURCES = ["Tally", "Square", "Lightspeed", "Clover", "Shopify POS", "Bottle POS", "mPower Beverage"];
const INVOICE_SOURCES = ["QuickBooks", "Xero", "Bill.com", "Fintech"];

/** Tell the app the owner's data changed (it re-checks whether onboarding is done). */
const announce = () => { forgetDataStatus(); window.dispatchEvent(new Event("cellar:data")); };

export default function Onboarding() {
  const [status, setStatus] = useState(null);
  const [step, setStep] = useState(0);
  // A website handed over from the landing page: stay on step 1 while it's read (checked at first render,
  // because step 1 takes it in its own effect, which runs before this one)
  const [fromLanding] = useState(() => !!peekPendingSite());
  useEffect(() => {
    // Stay on onboarding until Finish, even once both files are in (the app only gates on missing data)
    if (!location.pathname.startsWith("/onboarding")) {
      history.replaceState({}, "", "/onboarding");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    fetchDataStatus({ fresh: true }).then((s) => {
      setStatus(s);
      // returning owners land on the first step that still needs something
      if (fromLanding) return;
      if (s.profile && !s.sales) setStep(1);
      else if (s.profile && s.sales && !s.invoices) setStep(2);
    });
  }, []);
  const saved = (s) => { setStatus(s); announce(); };
  const done = !!(status?.sales && status?.invoices);
  const offline = !!status?.offline;

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-6">
      <header className="flex items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-wine-800 font-display text-lg text-cream-50">C</span>
        <span className="font-display text-xl text-wine-900">Cellar Agent</span>
      </header>
      <h1 className="mt-6 font-display text-3xl leading-tight text-wine-950">Set up your shop</h1>

      <ol className="mt-4 flex gap-2" aria-label="Steps">
        {STEPS.map((label, i) => {
          const complete = i === 0 ? !!status?.profile : i === 1 ? !!status?.sales : !!status?.invoices;
          return (
            <li key={label} className="flex-1">
              <button onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined}
                className={`w-full rounded-xl px-2 py-2 text-left text-sm font-semibold ${step === i ? "bg-wine-800 text-cream-50" : complete ? "bg-emerald-100 text-emerald-900" : "bg-cream-200 text-ink"}`}>
                <span className="block text-[11px] font-medium opacity-80">Step {i + 1}{complete ? " ✓" : ""}</span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>
      {offline && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Can't reach the server, so nothing can be saved right now.</p>}

      {step === 0 && <StoreSite disabled={offline} onSaved={() => fetchDataStatus({ fresh: true }).then(setStatus)} />}

      {step === 1 && (
        <>
          <Importer
            kind="sales" title="Upload a sales export" current={status?.sales}
            hint="A CSV from your POS, one row per item sold. A year or more of history makes the forecast much better."
            parse={parseSales}
            currentLine={(c) => `${c.days.toLocaleString()} days · ${fmtDay(c.first_day)} ${c.first_day.slice(0, 4)} to ${fmtDay(c.last_day)}`}
            onSaved={saved} disabled={offline} Preview={SalesPreview}
          />
          <Connectors title="Or connect your POS" names={SALES_SOURCES} what="sales" />
          <SampleButton kind="sales" disabled={offline} onSaved={saved} />
        </>
      )}

      {step === 2 && (
        <>
          <DocReader disabled={offline} onSaved={saved} />
          <Importer
            kind="invoices" title="Or upload a bills export" current={status?.invoices}
            hint="CSV or JSON from QuickBooks “Unpaid bills”, Xero, your distributor portal, or a spreadsheet with supplier, amount and delivery date."
            parse={parseInvoices}
            currentLine={(c) => `${c.unpaid} unpaid · ${usd(c.owed)} owed`}
            onSaved={saved} disabled={offline} Preview={InvoicePreview}
          />
          <Connectors title="Or connect your bookkeeping" names={INVOICE_SOURCES} what="invoices" />
          <SampleButton kind="invoices" disabled={offline} onSaved={saved} />
        </>
      )}

      <div className="mt-8 flex gap-2">
        {step > 0 && <button onClick={() => setStep(step - 1)} className="h-14 rounded-xl px-5 text-lg font-medium text-muted">Back</button>}
        {step < 2 ? (
          <button onClick={() => setStep(step + 1)} className="h-14 flex-1 rounded-xl bg-wine-800 text-lg font-semibold text-cream-50">
            {`Next: ${STEPS[step + 1]}`}
          </button>
        ) : (
          <button onClick={() => { announce(); navigate("/restock"); }} disabled={!done}
            className="h-14 flex-1 rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 disabled:opacity-40">
            {done ? "Finish: start stocking up" : "Add sales and invoices to finish"}
          </button>
        )}
      </div>

      {(status?.sales || status?.invoices) && (
        <button onClick={async () => { if (!confirm("Clear your files, approvals, payments and chat?")) return; await startOver(); announce(); setStatus({ invoices: null, sales: null }); setStep(0); }}
          className="mt-6 w-full text-center text-sm font-semibold text-wine-800 underline">
          Start over
        </button>
      )}
    </main>
  );
}

function Connectors({ title, names, what }) {
  const [picked, setPicked] = useState(null);
  return (
    <section className="mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-sm">
      <h2 className="font-display text-xl text-wine-950">{title}</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {names.map((n) => (
          <button key={n} onClick={() => setPicked(n)}
            className={`h-12 rounded-xl border px-3 text-left text-base font-semibold ${picked === n ? "border-wine-800 bg-wine-50 text-wine-900" : "border-cream-300 bg-white text-ink"}`}>
            {n}
          </button>
        ))}
      </div>
      {picked && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Connecting {picked} is coming soon. For now, upload a file or load the sample {what}.</p>}
    </section>
  );
}

/** Load the bundled sample file straight in: no download, no upload. */
function SampleButton({ kind, disabled, onSaved }) {
  const [state, setState] = useState("idle");
  const [err, setErr] = useState("");
  const load = async () => {
    setState("loading"); setErr("");
    try {
      const file = kind === "sales" ? "/samples/sales.csv" : "/samples/invoices.csv";
      const text = await (await fetch(file)).text();
      const r = kind === "sales" ? parseSales(text, "Sample sales") : parseInvoices(text, "Sample invoices");
      if (!r.ok) throw new Error(r.error || "sample didn't parse");
      const res = await saveData(kind, r.payload);
      onSaved(res.status);
      setState("done");
    } catch (e) {
      setErr(e.message); setState("idle");
    }
  };
  return (
    <div className="mt-6 text-center">
      <button onClick={load} disabled={disabled || state === "loading"}
        className="h-12 w-full rounded-xl border-2 border-dashed border-wine-700 text-base font-semibold text-wine-800 disabled:opacity-40">
        {state === "loading" ? "Loading…" : state === "done" ? "✓ Uploaded" : <>Upload <b className="font-extrabold">REAL</b> data</>}
      </button>
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}

/** Invoices from PDFs or photos: Claude reads each file, the owner checks the rows, then saves them all. */
function DocReader({ disabled, onSaved }) {
  const [rows, setRows] = useState([]);
  const [files, setFiles] = useState([]); // {name, state: reading|done|error, n, error}
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const choose = async (e) => {
    const list = [...(e.target.files || [])];
    e.target.value = "";
    setMsg("");
    for (const f of list) {
      setFiles((fs) => [...fs, { name: f.name, state: "reading" }]);
      const mark = (patch) => setFiles((fs) => fs.map((x) => (x.name === f.name ? { ...x, ...patch } : x)));
      try {
        const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
        const body = isPdf
          ? { media_type: "application/pdf", data: await toBase64(f), name: f.name }
          : { ...(({ media_type, data }) => ({ media_type, data }))(await shrink(f)), name: f.name };
        const r = await fetch("/api/onboard/read-invoice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `server ${r.status}`);
        setRows((rs) => [...rs, ...j.invoices]);
        mark({ state: "done", n: j.invoices.length });
      } catch (err) {
        mark({ state: "error", error: err.message });
      }
    }
  };
  const set = (i, k) => (e) => setRows((rs) => rs.map((r, j) => {
    if (j !== i) return r;
    const v = k === "amount" ? Number(e.target.value) : e.target.value;
    const next = { ...r, [k]: v };
    if (k === "delivered_on" && /^\d{4}-\d{2}-\d{2}$/.test(v)) next.due_on = new Date(Date.parse(v + "T00:00:00Z") + 30 * 864e5).toISOString().slice(0, 10);
    return next;
  }));
  const valid = rows.filter((r) => r.supplier && r.amount > 0 && r.delivered_on && r.due_on);
  const save = async () => {
    setSaving(true); setMsg("");
    try {
      const list = valid.map(({ source_file, ...r }) => r);
      const res = await saveData("invoices", { list, file_name: `${files.filter((f) => f.state === "done").length} uploaded document(s)` });
      onSaved(res.status);
      setMsg(`Saved ${list.length} invoice${list.length === 1 ? "" : "s"}.`);
      setRows([]); setFiles([]);
    } catch (e) { setMsg(e.message); }
    setSaving(false);
  };
  const field = "h-11 w-full rounded-lg border border-cream-300 bg-white px-2 text-sm";

  return (
    <section className="mt-6 rounded-2xl border border-cream-300 bg-cream-50 p-4 shadow-sm">
      <h2 className="font-display text-xl text-wine-950">Upload invoices</h2>
      <p className="mt-1 text-sm text-muted">PDFs or photos of your supplier invoices. The agent reads them; you check before saving. Due dates are set 30 days after delivery.</p>
      <label className={`mt-3 flex h-14 cursor-pointer items-center justify-center rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 ${disabled ? "pointer-events-none opacity-40" : ""}`}>
        Choose PDFs or photos
        <input type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={choose} disabled={disabled} />
      </label>

      {files.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {files.map((f) => (
            <li key={f.name} className="flex items-center gap-2">
              <span className={`h-2 w-2 shrink-0 rounded-full ${f.state === "reading" ? "animate-pulse bg-wine-700" : f.state === "done" ? "bg-emerald-600" : "bg-red-600"}`} />
              <span className="truncate">{f.name}</span>
              <span className="ml-auto shrink-0 text-muted">{f.state === "reading" ? "Reading…" : f.state === "done" ? `${f.n} invoice${f.n === 1 ? "" : "s"}` : f.error}</span>
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <div className="mt-4 space-y-3">
          {rows.map((r, i) => (
            <div key={i} className="rounded-xl bg-cream-100 p-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="col-span-2 text-xs font-semibold text-muted">Supplier<input className={field} value={r.supplier || ""} onChange={set(i, "supplier")} /></label>
                <label className="text-xs font-semibold text-muted">Invoice #<input className={field} value={r.id || ""} onChange={set(i, "id")} /></label>
                <label className="text-xs font-semibold text-muted">Amount<input className={field} type="number" step="0.01" value={r.amount ?? ""} onChange={set(i, "amount")} /></label>
                <label className="text-xs font-semibold text-muted">Delivered<input className={field} type="date" value={r.delivered_on || ""} onChange={set(i, "delivered_on")} /></label>
                <div className="text-xs font-semibold text-muted">Due<div className="flex h-11 items-center text-sm text-ink">{r.due_on ? fmtDay(r.due_on) : "–"}</div></div>
              </div>
              <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="mt-1 text-xs font-semibold text-wine-700 underline">Remove</button>
            </div>
          ))}
          <button onClick={save} disabled={saving || !valid.length}
            className="h-12 w-full rounded-xl bg-wine-800 text-base font-semibold text-cream-50 disabled:opacity-40">
            {saving ? "Saving…" : `Save ${valid.length} invoice${valid.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-ink">{msg}</p>}
    </section>
  );
}
