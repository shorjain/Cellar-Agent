// Home, the whole app on one screen. Left: the agent's three jobs as tabs (Next Pour / Planner / Finances) that fill in
// as it works; the open tab shows what it found for that job and the one action. Right (below on phones):
// the agent itself on a wine panel. Ask anything, watch the steps it takes, get cards back.
import { Fragment, useEffect, useRef, useState } from "react";
import { cellar } from "../lib/cellar.js";
import { loadFeedState, useFeed } from "../lib/feedStore.js";
import { usePay } from "../lib/pay.js";
import Finances from "../components/Finances.jsx";
import AgentCard from "../components/AgentCard.jsx";
import PromoCard, { PromoEmail, PromoEditor } from "../components/PromoCard.jsx";
import OrderEditor from "../components/OrderEditor.jsx";
import DateEditor from "../components/DateEditor.jsx";
import { ask, TOOL_LABEL } from "../lib/chat.js";
import { shrink } from "../lib/images.js";
import { usd, fmtDay } from "../lib/format.js";
import { navigate } from "../App.jsx";
import { useDataStatus } from "../lib/ownerData.js";
import { GoalTabs, GoalPanel, Finding, TrendSuggestions, GOALS, smallBtn } from "../components/Today.jsx";
import { shopName } from "../lib/shop.js";
import { EvidenceSheet } from "../components/TrendCard.jsx";
import NextPour from "../components/NextPour.jsx";
import Planner from "../components/Planner.jsx";
import Logo, { LogoMark } from "../components/Logo.jsx";
import ShopHeader from "../components/ShopHeader.jsx";

const PHOTO = "Add a supplier invoice from a photo";
const SUGGESTIONS = [
  "What's trending that I should stock?",
  "What should I order, and why?",
  "Can I afford a $20k order?",
  PHOTO,
  "What should I put on sale?",
];
const GOAL_Q = { pour: "What's trending that I should stock?", plan: "What should I order, and why?", afford: "Can I afford a $20k order?" };
const KEY = "cellar.chat.v1";

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const save = (m) => { try { localStorage.setItem(KEY, JSON.stringify(m.slice(-30))); } catch { /* not persisted */ } };

export default function Ask() {
  const [messages, setMessages] = useState(load); // {role, content, tool?, error?}
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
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
  const [chatOpen, setChatOpen] = useState(false); // the agent chat lives in a drawer on the right
  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e) => e.key === "Escape" && setChatOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chatOpen]);
  const [notes, setNotes] = useState({}); // card id -> what approving did
  const chatCards = messages.flatMap((m) => (m.cards || []).map((c) => c.card));
  const [today, setToday] = useState(null);
  const [open, setOpen] = useState("pour"); // which job tab is open
  const [trend, setTrend] = useState(null); // evidence sheet
  useEffect(() => { cellar.today().then((t) => setToday(t.empty || t.offline ? { blocked: t } : t)); }, []);
  const feed = useFeed([...(today?.cards || []), ...chatCards]);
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

  useEffect(() => { save(messages.filter((m) => !m.pending).map(({ photo, ...m }) => (photo ? { ...m, hadPhoto: true } : m))); }, [messages]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; } // don't jump past the tabs on open
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const send = async (text, image = null) => {
    setChatOpen(true);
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
        if (event === "tool") patch((m) => ({ ...m, tool: data.name, tools: [...(m.tools || []), data.name] }));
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
    <main className="mx-auto min-h-dvh max-w-4xl px-4 pb-10 pt-5 md:px-8 md:pt-8">
      <div className="min-w-0">
        <header className="flex items-center justify-between text-wine-900">
          <Logo />
          <button onClick={() => navigate("/onboarding")} className="h-10 rounded-full px-4 text-sm font-semibold text-wine-800 ring-1 ring-cream-300 active:bg-cream-200">
            Upload
          </button>
        </header>

        <TodaySection today={today} feed={feed} pay={pay} open={open} setOpen={setOpen} onTrend={setTrend}
          onApprove={approveCard} onEdit={setEditing} notes={notes} onAsk={(q) => send(q)} busy={busy} name={shopName(dataStatus)} profile={dataStatus?.profile} />
      </div>

      {/* collapsed: a tab on the right edge; open: the chat slides in from the right */}
      <button onClick={() => setChatOpen(true)} aria-label="Open your agent" aria-expanded={chatOpen}
        className={`press fixed right-0 top-auto bottom-24 z-30 flex flex-col items-center gap-2 rounded-l-2xl bg-wine-900 px-1.5 py-2.5 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:px-2.5 sm:py-4 text-cream-50 shadow-xl transition-transform duration-300 hover:bg-wine-800 ${chatOpen ? "translate-x-full" : ""}`}>
        <span className="relative grid h-8 w-8 place-items-center rounded-full bg-cream-50 text-wine-900">
          <LogoMark className="h-5 w-5" />
          <span className={`live-dot absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-wine-900 ${busy ? "bg-amber-300" : "bg-emerald-400"}`} />
        </span>
        <span className="hidden rotate-180 text-xs font-bold tracking-wide [writing-mode:vertical-rl] sm:block">Ask your agent</span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 opacity-70" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M15 6l-6 6 6 6" /></svg>
      </button>
      <div onClick={() => setChatOpen(false)} aria-hidden="true"
        className={`fixed inset-0 z-30 bg-wine-950/30 backdrop-blur-[2px] transition-opacity duration-300 ${chatOpen ? "opacity-100" : "pointer-events-none opacity-0"}`} />
      <aside aria-label="Your agent" aria-hidden={!chatOpen} inert={chatOpen ? undefined : ""}
        className={`fixed inset-y-0 right-0 z-40 w-full p-0 transition-transform duration-300 ease-out sm:w-[440px] sm:p-3 ${chatOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="flex h-full flex-col bg-wine-900 text-cream-50 shadow-2xl sm:rounded-[28px]">
          <div className="flex items-center justify-between px-5 pb-2 pt-5">
            <span className="flex items-center gap-2.5">
              <span className="relative grid h-10 w-10 place-items-center rounded-full bg-cream-50 text-wine-900">
                <LogoMark className="h-6 w-6" />
                <span className={`live-dot absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-wine-900 ${busy ? "bg-amber-300" : "bg-emerald-400"}`} />
              </span>
              <span>
                <span className="block text-base font-bold leading-tight">Your agent</span>
                <span className="block text-xs text-cream-50/60">{busy ? "Working…" : "Knows your sales, stock and bills"}</span>
              </span>
            </span>
            <span className="flex items-center gap-2">
              {!empty && (
                <button onClick={() => { setMessages([]); setMode(null); }} className="h-9 rounded-full px-3 text-sm font-semibold text-cream-50/80 ring-1 ring-white/20 active:bg-white/10">New chat</button>
              )}
              <button onClick={() => setChatOpen(false)} aria-label="Close your agent" className="grid h-9 w-9 place-items-center rounded-full text-cream-50/80 ring-1 ring-white/20 hover:bg-white/10">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M9 6l6 6-6 6" /></svg>
              </button>
            </span>
          </div>

          <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-5 pb-6 pt-3" aria-live="polite">
            {empty ? (
              <div className="pt-4">
                <p className="text-2xl font-bold leading-snug tracking-tight">What do you want to know?</p>
                <div className="mt-5 space-y-2">
                  {SUGGESTIONS.map((s, i) => (
                    <button key={s} onClick={() => pick(s)} style={{ animationDelay: `${i * 60}ms` }}
                      className="rise press flex w-full items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-3.5 text-left text-[15px] font-medium text-cream-50 hover:bg-white/15">
                      {s}<span className="text-cream-50/50">→</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : messages.map((m, i) => (m.role === "user" ? (
              <div key={i} className="rise flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-cream-50 px-4 py-3 text-[15px] font-medium text-wine-950">
                  {m.photo && <img src={m.photo} alt="Invoice photo" className="mb-2 max-h-40 rounded-lg" />}
                  {m.photo === undefined && m.hadPhoto && <div className="mb-1 text-sm opacity-70">📷 Photo</div>}
                  {m.content}
                </div>
              </div>
            ) : (
              <Fragment key={i}>
                {(m.tools?.length > 0) && <Steps tools={m.tools} pending={m.pending && !m.content} />}
                {(m.content || (m.pending && !m.tools?.length)) && (
                  <div className="rise flex items-start gap-2.5">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-cream-50 text-wine-900"><LogoMark className="h-5 w-5" /></span>
                    <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-white/10 px-4 py-3 text-[15px] leading-relaxed">
                      {m.content ? <span className={m.error ? "text-red-200" : ""}><Rich text={m.content} /></span> : (
                        <span className="inline-flex gap-1 py-1" aria-label="Thinking">
                          <span className="h-2 w-2 animate-bounce rounded-full bg-cream-50" />
                          <span className="h-2 w-2 animate-bounce rounded-full bg-cream-50 [animation-delay:120ms]" />
                          <span className="h-2 w-2 animate-bounce rounded-full bg-cream-50 [animation-delay:240ms]" />
                        </span>
                      )}
                    </div>
                  </div>
                )}
                {(m.cards || []).map(({ card }) => (
                  <div key={card.id} className="rise text-ink">
                    <ChatCard card={feed.cards.find((c) => c.id === card.id) || card} note={notes[card.id]}
                      onApprove={approveCard} onEdit={setEditing} onUpdate={feed.edit} onSkip={feed.skip} onUndo={feed.undo} />
                  </div>
                ))}
                {(m.invoices || []).map(({ invoice, missing }, j) => <div key={`${i}-${j}`} className="text-ink"><InvoiceCard initial={invoice} missing={missing} /></div>)}
                {(m.cards || []).flatMap((c) => c.sources || []).length > 0 && (
                  <Sources items={[...new Set((m.cards || []).flatMap((c) => c.sources || []))]} />
                )}
                {m.links?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pl-10">
                    {m.links.map((l) => (
                      <button key={l.path} onClick={() => navigate(l.path)} className="press h-10 rounded-full bg-cream-50 px-4 text-sm font-semibold text-wine-900">
                        {l.label} →
                      </button>
                    ))}
                  </div>
                )}
              </Fragment>
            )))}
            {!busy && messages.at(-1)?.role === "assistant" && (
              <div className="flex flex-wrap gap-2 pl-10 pt-1">
                {SUGGESTIONS.filter((s) => !messages.some((m) => m.content === s)).slice(0, 3).map((s) => (
                  <button key={s} onClick={() => pick(s)} className="press rounded-full px-3.5 py-2 text-left text-sm font-medium text-cream-50 ring-1 ring-white/25 hover:bg-white/10">{s}</button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); send(draft); }}
            className="bg-black/15 px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 sm:rounded-b-[28px] sm:pb-4">
            <div className="mx-auto flex max-w-2xl items-end gap-2">
              <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhoto} />
              <button type="button" onClick={() => photoRef.current?.click()} disabled={busy} aria-label="Add an invoice photo"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/10 text-cream-50 disabled:opacity-40">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
              </button>
              <label htmlFor="ask" className="sr-only">Ask your agent</label>
              <textarea id="ask" rows={1} value={draft} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }}
                placeholder="Ask your agent…" disabled={busy}
                className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl bg-white/10 px-4 py-3 text-base text-cream-50 outline-none placeholder:text-cream-50/50 focus:bg-white/15 focus:ring-2 focus:ring-cream-50/30" />
              <button type="submit" disabled={busy || !draft.trim()} aria-label="Send"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-cream-50 text-wine-900 disabled:opacity-40">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </button>
            </div>
            {(mode === "offline" || (dataStatus && !dataStatus.offline && (!dataStatus.sales || !dataStatus.invoices))) && (
              <p className="mx-auto mt-1.5 max-w-2xl text-center text-[11px] text-cream-50/60">
                {mode === "offline" ? "Quick answers from your store data (AI model not connected)" : ""}
                {dataStatus && !dataStatus.offline && (!dataStatus.sales || !dataStatus.invoices) && (
                  <>{mode === "offline" ? " · " : ""}<button type="button" onClick={() => navigate("/onboarding")} className="underline">Upload your files first</button></>
                )}
              </p>
            )}
          </form>
        </div>
      </aside>

      <EvidenceSheet trend={trend} onClose={() => setTrend(null)} />
      {emailing && (
        <PromoEmail card={emailing} onClose={() => setEmailing(null)}
          onSend={() => {
            feed.approve(emailing);
            setNotes((n) => ({ ...n, [emailing.id]: "Sale email queued · demo, nothing was sent." }));
            setEmailing(null);
          }} />
      )}
      {editing?.type === "promo" && (
        <PromoEditor card={editing} onClose={() => setEditing(null)} onSave={(changes) => { feed.edit(editing, changes); setEditing(null); }} />
      )}
      {editing?.type === "order" && (
        <OrderEditor card={editing} onClose={() => setEditing(null)} onSave={(changes) => { feed.edit(editing, changes); setEditing(null); }} />
      )}
      {(editing?.type === "payment" || editing?.type === "cash_warning") && (
        <DateEditor card={editing} onClose={() => setEditing(null)} onSave={(changes) => { feed.edit(editing, changes); setEditing(null); }} />
      )}
    </main>
  );
}

/** A real app card inside the chat: same Approve / Edit / Skip as the Feed, plus where the numbers come from. */
function ChatCard({ card, note, onApprove, onEdit, onUpdate, onSkip, onUndo, embedded = false }) {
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
  if (card.type === "promo") return <PromoCard card={card} onPush={onApprove} onEdit={onEdit} onSkip={onSkip} />;
  return <AgentCard card={card} onApprove={onApprove} onEdit={onEdit} onUpdate={onUpdate} onSkip={onSkip} hideBody embedded={embedded} />;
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
    <div className="ml-10 rounded-xl bg-white/5 px-4 py-3 text-sm text-cream-50/70">
      <div className="font-semibold text-cream-50">Where these numbers come from</div>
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

/** The agent's steps while it answers: each tool it used, ticked off, the current one spinning. */
function Steps({ tools, pending }) {
  const list = tools.filter((t, i) => tools.indexOf(t) === i);
  return (
    <div className="rise ml-10 space-y-1.5 rounded-2xl bg-black/15 px-4 py-3 text-sm">
      {list.map((t, i) => {
        const live = pending && i === list.length - 1;
        return (
          <div key={t} className="fade flex items-center gap-2.5">
            {live
              ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-cream-50 border-t-transparent" />
              : <span className="pop grid h-4 w-4 place-items-center rounded-full bg-emerald-400 text-[10px] font-bold text-wine-950">✓</span>}
            <span className={live ? "font-semibold text-cream-50" : "text-cream-50/60"}>{TOOL_LABEL[t] || "Working"}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Greeting, the three job tabs, and the open job's panel: what the agent found, one picture, one action. */
function TodaySection({ today, feed, pay, open, setOpen, onTrend, onApprove, onEdit, notes, onAsk, busy, name, profile }) {
  const [detail, setDetail] = useState(false); // Buy: restock notes and price checks behind a link
  if (today?.blocked) return null; // App shows onboarding until both files are in
  const find = (id) => feed.cards.find((c) => c.id === id);
  const bills = feed.cards.find((c) => c.type === "payment" && c.payload?.invoices);
  const isPaid = (inv) => !!pay.byInvoice[inv.id] && pay.byInvoice[inv.id].invoice_status !== "failed";
  const billsPaid = !!bills && (bills.status === "approved" || bills.payload.invoices.every(isPaid));
  const order = feed.cards.find((c) => c.type === "order");
  const badges = { pour: order && order.status !== "approved" ? 1 : 0, afford: bills && !billsPaid ? 1 : 0 };
  const g = GOALS[open];

  return (
    <section className="mt-8 md:mt-12">
      <ShopHeader name={name} profile={profile} />
      <div className="mt-6 md:mt-8"><GoalTabs data={today} sel={open} onSel={setOpen} badges={badges} /></div>

      {today && (
        <GoalPanel goal={open}>
          {open === "pour" && (
            <NextPour today={today} order={order} notes={notes} onApprove={onApprove} onUpdate={feed.edit} onUndo={feed.undo} onTrend={onTrend} />
          )}
          {open === "pour" && today.findings.some((f) => f.goal === "buy") && (
            <button onClick={() => setDetail(!detail)} aria-expanded={detail}
              className="flex w-full items-center justify-between border-t border-cream-200 px-5 py-3.5 text-sm font-semibold text-wine-800 hover:bg-cream-100">
              {detail ? "Hide restock notes & price checks" : "See restock notes & price checks"}
              <span className={`transition-transform ${detail ? "rotate-180" : ""}`}>▾</span>
            </button>
          )}
          {open === "pour" && detail && <div className="fade border-t border-cream-200">
          <ul className="divide-y divide-cream-200">
            {today.findings.filter((f) => f.goal === (open === "pour" ? "buy" : open) && f.id !== "after").map((f, i) => {
              const card = f.card_id ? find(f.card_id) : null;
              const t = f.trend_id ? today.trends.find((x) => x.id === f.trend_id) : null;
              let action = null;
              if (t) action = <button className={`${smallBtn} bg-emerald-50 text-emerald-900`} onClick={() => onTrend(t)}>{t.sources.length} sources</button>;
              else if (card?.payload?.match) action = card.status === "approved"
                ? <span className="text-sm font-semibold text-emerald-800">✓ Matched</span>
                : <button className={`${smallBtn} bg-wine-50 text-wine-900`} onClick={() => feed.approve(card)}>Match price</button>;
              return <Finding key={f.id} goal={f.goal} i={i} action={action}>{f.text}</Finding>;
            })}
          </ul>
          </div>}
          {open === "plan" && (
            <>
              <button onClick={() => navigate("/restock")} className="press mx-5 mt-5 flex w-[calc(100%-2.5rem)] items-center justify-between gap-3 rounded-2xl bg-wine-800 px-4 py-3 text-left text-white shadow-sm hover:bg-wine-900">
                <span><span className="block text-sm font-bold">Stock up from all 300 wines</span><span className="block text-xs text-white/80">Search, add cases, and watch the order pay for itself.</span></span>
                <span aria-hidden="true" className="text-lg">→</span>
              </button>
              {today.planner ? <Planner ctx={today.planner} /> : <p className="p-5 text-muted">The planner needs your sales and supplier prices.</p>}
            </>
          )}
          {open === "afford" && <Finances today={today} feed={feed} bills={bills} billsPaid={billsPaid}
            onPayBills={() => bills && onApprove(bills)} onAllBills={() => navigate("/pay")} onOpenBuy={() => setOpen("pour")} />}
          <div className="flex items-center justify-between gap-2 border-t border-cream-200 px-5 py-3">
            <button onClick={() => onAsk(GOAL_Q[open])} disabled={busy} className={`text-sm font-semibold ${g.text} disabled:opacity-40`}>Ask: {GOAL_Q[open]} →</button>
          </div>
        </GoalPanel>
      )}
    </section>
  );
}
