// Home: ask the agent anything about the store. Suggestions to start, live tool status while it works,
// and a link to the feed when cards are waiting for approval.
import { Fragment, useEffect, useRef, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { loadFeedState, useFeed } from "../lib/feedStore.js";
import { usePay } from "../lib/pay.js";
import AgentCard from "../components/AgentCard.jsx";
import PromoCard, { PromoEmail } from "../components/PromoCard.jsx";
import OrderEditor from "../components/OrderEditor.jsx";
import DateEditor from "../components/DateEditor.jsx";
import { ask, TOOL_LABEL } from "../lib/chat.js";
import { greeting, usd, fmtDay } from "../lib/format.js";
import { navigate } from "../App.jsx";
import { useDataStatus } from "../lib/ownerData.js";

const PHOTO = "Add a supplier invoice from a photo";
const SUGGESTIONS = [
  "What should I order for next month?",
  "Which bills are due this week?",
  "What sold best last December?",
  PHOTO,
  "What should I put on sale?",
];
const NEEDS_YOU = ["cash_warning", "order", "payment"];
const KEY = "cellar.chat.v1";

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const save = (m) => { try { localStorage.setItem(KEY, JSON.stringify(m.slice(-30))); } catch { /* not persisted */ } };

export default function Ask() {
  const [messages, setMessages] = useState(load); // {role, content, tool?, error?}
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(null);
  const [mode, setMode] = useState(null);
  const endRef = useRef(null);
  const dataStatus = useDataStatus();
  const photoRef = useRef(null);
  const pick = (s) => (s === PHOTO ? photoRef.current?.click() : send(s));
  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const image = await shrink(file);
      send(draft.trim() || "Here's a supplier invoice. Please add it to my bills.", image);
    } catch {
      setMessages((ms) => [...ms, { role: "assistant", content: "I couldn't open that photo. Try another one.", error: true }]);
    }
  };
  const [editing, setEditing] = useState(null);
  const [notes, setNotes] = useState({}); // card id -> what approving did
  const chatCards = messages.flatMap((m) => (m.cards || []).map((c) => c.card));
  const feed = useFeed(chatCards);
  const pay = usePay();

  const [emailing, setEmailing] = useState(null);
  const approveCard = async (card) => {
    if (card.type === "promo") return setEmailing(card);
    if (card.type === "payment") {
      const invs = card.payload?.invoices || (card.payload?.invoice ? [card.payload.invoice] : []);
      const open = invs.filter((i) => pay.byInvoice[i.id]?.invoice_status !== "paid");
      for (const inv of open) await pay.approve(inv).catch(() => null);
      feed.approve(card);
      setNotes((n) => ({ ...n, [card.id]: `Paying ${open.length} bill${open.length === 1 ? "" : "s"}, ${usd(open.reduce((s, i) => s + i.amount, 0))} (sandbox). Track them in Pay.` }));
      return;
    }
    const invoices = feed.approve(card);
    const last = invoices.map((i) => i.due_on).sort().at(-1);
    setNotes((n) => ({ ...n, [card.id]: card.type === "order" && invoices.length
      ? `Order sent to ${invoices.length} distributor${invoices.length === 1 ? "" : "s"} (sandbox). Bills due by ${fmtDay(last)}.`
      : "Done." }));
  };

  useEffect(() => {
    cellar.cash().then((c) => {
      if (c.empty || c.offline) return;
      const decided = loadFeedState().cards || {};
      setWaiting((c.cards || []).filter((k) => NEEDS_YOU.includes(k.type) && !["approved", "skipped"].includes(decided[k.id]?.status)).length);
    });
  }, []);
  useEffect(() => { save(messages.filter((m) => !m.pending).map(({ photo, ...m }) => (photo ? { ...m, hadPhoto: true } : m))); }, [messages]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages]);

  const send = async (text, image = null) => {
    const q = text.trim();
    if (!q || busy) return;
    setDraft("");
    setBusy(true);
    const history = [...messages.filter((m) => !m.error), { role: "user", content: q, ...(image && { photo: image.preview }) }];
    setMessages([...history, { role: "assistant", content: "", pending: true }]);
    const patch = (fn) => setMessages((ms) => { const copy = [...ms]; copy[copy.length - 1] = fn(copy.at(-1)); return copy; });
    // AI Gateway delivers the answer in one burst; reveal it over ~1s so it reads like typing.
    let queue = "";
    let timer = null;
    const drained = () => new Promise((resolve) => {
      const check = () => (queue || timer ? setTimeout(check, 30) : resolve());
      check();
    });
    const type = (text) => {
      queue += text;
      if (timer) return;
      timer = setInterval(() => {
        if (!queue) { clearInterval(timer); timer = null; return; }
        const n = Math.max(4, Math.ceil(queue.length / 30));
        const chunk = queue.slice(0, n);
        queue = queue.slice(n);
        patch((m) => ({ ...m, content: m.content + chunk, tool: null }));
      }, 16);
    };
    try {
      const outgoing = history.map(({ role, content }) => ({ role, content }));
      if (image) outgoing[outgoing.length - 1].image = { media_type: image.media_type, data: image.data };
      await ask(outgoing, (event, data) => {
        if (event === "tool") patch((m) => ({ ...m, tool: data.name }));
        if (event === "text") type(data.text);
        if (event === "done") setMode(data.mode);
        if (event === "error") patch((m) => ({ ...m, content: m.content || data.message, error: !m.content }));
        if (event === "card") patch((m) => ({ ...m, cards: [...(m.cards || []), data] }));
        if (event === "invoice") patch((m) => ({ ...m, invoices: [...(m.invoices || []), data] }));
        if (event === "link") patch((m) => ({ ...m, links: [...(m.links || []).filter((l) => l.path !== data.path), data] }));
      });
      await drained();
    } catch {
      patch((m) => ({ ...m, content: m.content || "I can't reach the agent right now. Check your connection and try again.", error: !m.content }));
    }
    patch((m) => ({ ...m, pending: false, tool: null }));
    setBusy(false);
  };

  const empty = messages.length === 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-4 pb-44 pt-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-wine-800 font-display text-lg text-cream-50">C</span>
          <span className="font-display text-xl text-wine-900">Cellar Agent</span>
        </div>
        {!empty && (
          <button onClick={() => { setMessages([]); setMode(null); }} className="h-10 rounded-lg px-3 text-sm font-semibold text-wine-800 active:bg-cream-200">
            New chat
          </button>
        )}
      </header>

      {waiting > 0 && (
        <button onClick={() => navigate("/feed")}
          className="mt-5 flex items-center justify-between rounded-2xl bg-wine-800 px-4 py-3 text-left text-cream-50 shadow-sm active:bg-wine-900">
          <span className="text-base font-semibold">{waiting} {waiting === 1 ? "thing needs" : "things need"} your OK</span>
          <span className="text-sm">Open feed →</span>
        </button>
      )}

      {empty ? (
        <section className="mt-10">
          <h1 className="font-display text-4xl leading-tight text-wine-950">{greeting()}.<br /><span className="text-wine-700">What do you want to know?</span></h1>
          <p className="mt-3 text-base text-muted">I can see your sales, bills, supplier prices, competitors and trends, and pull up anything you need to approve.</p>
          <ul className="mt-6 space-y-2">
            {SUGGESTIONS.map((s) => (
              <li key={s}>
                <button onClick={() => pick(s)}
                  className="w-full rounded-2xl border border-cream-300 bg-cream-50 px-4 py-3.5 text-left text-base font-medium text-ink shadow-sm active:bg-cream-200">
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="mt-6 space-y-4" aria-live="polite">
          {messages.map((m, i) => (m.role === "user" ? (
            <div key={i} className="ml-10 rounded-2xl rounded-br-md bg-wine-800 px-4 py-3 text-base text-cream-50">
              {m.photo && <img src={m.photo} alt="Invoice photo" className="mb-2 max-h-40 rounded-lg" />}
              {m.photo === undefined && m.hadPhoto && <div className="mb-1 text-sm opacity-80">📷 Photo</div>}
              {m.content}
            </div>
          ) : (
            <Fragment key={i}>
            {(m.cards || []).map(({ card }) => (
              <ChatCard key={card.id} card={feed.cards.find((c) => c.id === card.id) || card} note={notes[card.id]}
                onApprove={approveCard} onEdit={setEditing} onSkip={feed.skip} onUndo={feed.undo} />
            ))}
            {(m.invoices || []).map(({ invoice, missing }, j) => <InvoiceCard key={`${i}-${j}`} initial={invoice} missing={missing} />)}
            {(m.content || m.pending) && <div className={`mr-6 rounded-2xl rounded-bl-md border px-4 py-3 text-base leading-relaxed ${m.error ? "border-red-200 bg-red-50 text-red-900" : "border-cream-300 bg-cream-50 text-ink"}`}>
              {m.content ? <Rich text={m.content} /> : null}
              {m.pending && (
                <div className="flex items-center gap-2 text-sm text-muted">
                  <span className="inline-flex gap-1" aria-hidden>
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-wine-700" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-wine-700 [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-wine-700 [animation-delay:240ms]" />
                  </span>
                  {m.tool ? `${TOOL_LABEL[m.tool] || "Working"}…` : m.content ? "" : "Thinking…"}
                </div>
              )}
            </div>}
            {(m.cards || []).flatMap((c) => c.sources || []).length > 0 && (
              <Sources items={[...new Set((m.cards || []).flatMap((c) => c.sources || []))]} />
            )}
            {m.links?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {m.links.map((l) => (
                  <button key={l.path} onClick={() => navigate(l.path)}
                    className="h-11 rounded-full border-2 border-wine-800 px-4 text-sm font-semibold text-wine-800 active:bg-wine-50">
                    {l.label} →
                  </button>
                ))}
              </div>
            )}
            </Fragment>
          )))}
          {!busy && messages.at(-1)?.role === "assistant" && (
            <div className="flex flex-wrap gap-2 pt-1">
              {SUGGESTIONS.filter((s) => !messages.some((m) => m.content === s)).slice(0, 3).map((s) => (
                <button key={s} onClick={() => pick(s)} className="rounded-full border border-cream-300 bg-cream-50 px-3 py-2 text-sm text-ink active:bg-cream-200">{s}</button>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </section>
      )}

      {emailing && (
        <PromoEmail card={emailing} onClose={() => setEmailing(null)}
          onSend={() => {
            feed.approve(emailing);
            setNotes((n) => ({ ...n, [emailing.id]: "Sale email queued · demo, nothing was sent." }));
            setEmailing(null);
          }} />
      )}
      {editing?.type === "order" && (
        <OrderEditor card={editing} onClose={() => setEditing(null)} onSave={(changes) => { feed.edit(editing, changes); setEditing(null); }} />
      )}
      {(editing?.type === "payment" || editing?.type === "cash_warning") && (
        <DateEditor card={editing} onClose={() => setEditing(null)} onSave={(changes) => { feed.edit(editing, changes); setEditing(null); }} />
      )}

      <form onSubmit={(e) => { e.preventDefault(); send(draft); }}
        className="fixed inset-x-0 bottom-16 z-20 border-t border-cream-300 bg-cream-100/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-end gap-2">
          <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhoto} />
          <button type="button" onClick={() => photoRef.current?.click()} disabled={busy} aria-label="Add an invoice photo"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-cream-300 bg-white text-wine-800 disabled:opacity-40">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </button>
          <label htmlFor="ask" className="sr-only">Ask your agent</label>
          <textarea id="ask" rows={1} value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }}
            placeholder="Ask about sales, cash, orders…" disabled={busy}
            className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-cream-300 bg-white px-4 py-3 text-base outline-none focus:border-wine-700" />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Send"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-wine-800 text-cream-50 disabled:opacity-40">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </div>
        <p className="mx-auto mt-1.5 max-w-xl text-center text-[11px] text-muted">
          {mode === "offline" ? "Quick answers from your store data (AI model not connected)" : ""}
          {(!dataStatus?.sales || !dataStatus?.invoices) && !dataStatus?.offline && dataStatus && (
            <>{mode === "offline" ? " · " : ""}<button type="button" onClick={() => navigate("/upload")} className="underline">Upload your files first</button></>
          )}
        </p>
      </form>
    </main>
  );
}

/** A real app card inside the chat: same Approve / Edit / Skip as the Feed, plus where the numbers come from. */
function ChatCard({ card, note, onApprove, onEdit, onSkip, onUndo }) {
  if (card.status === "approved" || card.status === "skipped") {
    return (
      <div className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 ${card.status === "approved" ? "bg-emerald-50 text-emerald-900" : "bg-cream-200 text-muted"}`}>
        <div className="min-w-0">
          <div className="truncate font-semibold">{card.status === "approved" ? "✓ Approved" : "Skipped"} · {card.title}</div>
          {card.status === "approved" && note && <div className="text-sm">{note}</div>}
        </div>
        <button onClick={() => onUndo(card)} className="h-10 shrink-0 rounded-lg px-3 text-sm font-semibold text-wine-800 active:bg-cream-100">Undo</button>
      </div>
    );
  }
  if (card.type === "promo") return <PromoCard card={card} onPush={onApprove} onSkip={onSkip} />;
  return <AgentCard card={card} onApprove={onApprove} onEdit={onEdit} onSkip={onSkip} hideBody />;
}

/** Shrink a phone photo to a small JPEG (readable invoice text, under the gateway's size cap); also a bubble preview. */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const draw = (max, q) => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", q);
    };
    // AI Gateway caps request size on smaller plans: step quality, then size, down until the photo is ~90 KB.
    const LIMIT = 120_000; // base64 characters
    let max = 1280, q = 0.72, out = draw(max, q);
    while (out.length > LIMIT && max >= 640) {
      if (q > 0.45) q -= 0.1;
      else { max = Math.round(max * 0.85); q = 0.6; }
      out = draw(max, q);
    }
    return { media_type: "image/jpeg", data: out.split(",")[1], preview: draw(360, 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** An invoice the agent read from a photo: the owner checks the fields and approves before it joins their bills. */
function InvoiceCard({ initial, missing = [] }) {
  const [inv, setInv] = useState(initial);
  const [state, setState] = useState("pending"); // pending | saving | saved | skipped | error
  const [saved, setSaved] = useState(null);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setInv((v) => ({ ...v, [k]: k === "amount" ? Number(e.target.value) : e.target.value }));
  const due = inv.delivered_on && /^\d{4}-\d{2}-\d{2}$/.test(inv.delivered_on)
    ? new Date(Date.parse(inv.delivered_on + "T00:00:00Z") + 30 * 864e5).toISOString().slice(0, 10) : null;
  const ok = inv.supplier && inv.amount > 0 && due;

  const approve = async () => {
    setState("saving");
    try {
      const r = await fetch("/api/chat/invoice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invoice: inv }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      setSaved(j.invoice);
      setState("saved");
    } catch (e) {
      setErr(String(e.message || e));
      setState("error");
    }
  };
  const undo = async () => {
    await fetch(`/api/chat/invoice?id=${encodeURIComponent(saved.id)}`, { method: "DELETE" }).catch(() => {});
    setSaved(null);
    setState("pending");
  };

  if (state === "saved") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-900">
        <div className="min-w-0">
          <div className="truncate font-semibold">✓ Added · {saved.supplier} {usd(saved.amount, true)}</div>
          <div className="text-sm">Due {fmtDay(saved.due_on)} (30 days after delivery). It's in your bills now.</div>
        </div>
        <button onClick={undo} className="h-10 shrink-0 rounded-lg px-3 text-sm font-semibold text-wine-800 active:bg-cream-100">Undo</button>
      </div>
    );
  }
  if (state === "skipped") return <div className="rounded-2xl bg-cream-200 px-4 py-3 text-muted">Invoice not added.</div>;

  const field = "mt-1 h-12 w-full rounded-xl border border-cream-300 bg-white px-3 text-base";
  return (
    <article className="rounded-2xl border border-cream-300 border-t-4 border-t-wine-800 bg-cream-50 p-5 shadow-sm">
      <span className="rounded-full bg-wine-100 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-wine-800">Invoice from photo</span>
      <h2 className="mt-3 font-display text-2xl leading-tight text-wine-950">Check and add to your bills</h2>
      {missing.length > 0 && <p className="mt-1 text-sm text-amber-800">I couldn't read: {missing.join(", ").replace("delivered_on", "delivery date")}. Please fill it in.</p>}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="col-span-2 text-xs font-semibold uppercase tracking-wide text-muted">Supplier
          <input className={field} value={inv.supplier || ""} onChange={set("supplier")} /></label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted">Invoice #
          <input className={field} value={inv.id || ""} onChange={set("id")} /></label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted">Amount
          <input className={field} type="number" step="0.01" inputMode="decimal" value={inv.amount ?? ""} onChange={set("amount")} /></label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted">Delivered
          <input className={field} type="date" value={inv.delivered_on || ""} onChange={set("delivered_on")} /></label>
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">Due (30 days)
          <div className="mt-1 flex h-12 items-center text-base font-semibold normal-case tracking-normal text-ink">{due ? fmtDay(due) : "–"}</div></div>
      </div>
      {state === "error" && <p className="mt-3 text-sm font-semibold text-red-700">{err}</p>}
      <div className="mt-5 flex gap-2">
        <button onClick={approve} disabled={!ok || state === "saving"}
          className="h-14 flex-1 rounded-xl bg-wine-800 text-lg font-semibold text-cream-50 disabled:opacity-40">
          {state === "saving" ? "Adding…" : "Approve"}
        </button>
        <button onClick={() => setState("skipped")} className="h-14 rounded-xl px-4 text-lg font-medium text-muted">Skip</button>
      </div>
    </article>
  );
}

function Sources({ items }) {
  return (
    <div className="rounded-xl bg-cream-200/70 px-4 py-3 text-sm text-muted">
      <div className="font-semibold text-ink">Where these numbers come from</div>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">{items.map((s) => <li key={s}>{s}</li>)}</ul>
    </div>
  );
}

/** Minimal formatting for agent replies: paragraphs, "- " lists, **bold**. No HTML injection. */
function Rich({ text }) {
  // Group lines into runs: consecutive "- " lines become one list, other lines one paragraph.
  const runs = [];
  for (const raw of text.trim().split("\n")) {
    const item = raw.match(/^\s*(?:[-•*]|\d+\.)\s+(.*)$/);
    if (!raw.trim()) { runs.push({ gap: true }); continue; }
    const kind = item ? "ul" : "p";
    const last = runs.at(-1);
    if (last && last.kind === kind && !last.gap) last.lines.push(item ? item[1] : raw);
    else runs.push({ kind, lines: [item ? item[1] : raw] });
  }
  return runs.filter((r) => !r.gap).map((r, i) =>
    r.kind === "ul" ? (
      <ul key={i} className={`list-disc space-y-1 pl-5 ${i ? "mt-2" : ""}`}>
        {r.lines.map((l, j) => <li key={j}><Inline text={l} /></li>)}
      </ul>
    ) : (
      <p key={i} className={i ? "mt-2" : ""}>
        {r.lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}<Inline text={l.replace(/^#+\s*/, "")} /></Fragment>)}
      </p>
    ),
  );
}

function Inline({ text }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}
