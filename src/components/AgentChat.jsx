// Cellar Agent on Stock up: a little cellar-door mascot (its bottle bobs and blinks) that pipes up about the cart,
// and a chat that knows the order being built. The agent can change the cart (with Undo) and can get the order ready
// to place, but placing always waits for the owner's Approve tap. Server: netlify/server/stock-chat.mjs.
import { useEffect, useMemo, useRef, useState } from "react";
import { ask } from "../lib/chat.js";
import { nextCase } from "../../shared/brain/shop.js";
import { money, day } from "./OrderMeter.jsx";

const short = (name = "") => name.replace(/\s+\d{4}$/, "").split(/\s+/).slice(0, 3).join(" ");

/** The mascot: an arched cellar door with a bottle that has eyes. */
export function Mascot({ className = "h-10 w-10", lively = true }) {
  return (
    <svg viewBox="8 8 48 50" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 53V29C15 19.611 22.611 12 32 12C41.389 12 49 19.611 49 29V53" />
      <line x1="10" y1="53" x2="54" y2="53" />
      <g className={lively ? "agent-bob" : ""} style={{ transformOrigin: "32px 53px" }}>
        <path d="M30 22.5H34V29.2C34 31.6 38.2 33.4 38.2 38.2V53H25.8V38.2C25.8 33.4 30 31.6 30 29.2V22.5Z" fill="currentColor" stroke="none" />
        <g className={lively ? "agent-blink" : ""} style={{ transformOrigin: "32px 42px" }}>
          <circle cx="29.6" cy="42" r="1.5" fill="var(--color-wine-800)" stroke="none" />
          <circle cx="34.4" cy="42" r="1.5" fill="var(--color-wine-800)" stroke="none" />
        </g>
        <path d="M29.4 46.2q2.6 2 5.2 0" stroke="var(--color-wine-800)" strokeWidth="1.3" />
      </g>
    </svg>
  );
}

/** What the agent pipes up with, from the state of the cart. ask = the question a tap sends. */
function quipFor({ ctx, m, bestM, placed, lastAdded, cart }) {
  if (placed) return { key: `placed-${placed.id}`, text: `Cheers! 🥂 ${placed.cases} cases on the way. I'll keep an eye on the bills.`, ask: "When are the bills for that order due?" };
  if (m.state === "short") return { key: `short-${m.cases}`, text: `Whoa there. Cash dips under your cushion on ${day(m.short.date)}. Want me to trim?`, ask: "Trim the order so cash stays above my cushion" };
  const it = lastAdded && ctx.items.find((i) => i.sku === lastAdded);
  if (it && cart[it.sku]) {
    const v = nextCase(ctx, it, cart[it.sku] - 1);
    if (v.value < 0) return { key: `meh-${it.sku}-${cart[it.sku]}`, text: `Hmm, not all of that ${short(it.name)} sells before its bill. Want the math?`, ask: `Why isn't ${short(it.name)} a good buy right now?` };
    if (it.trend >= 0.05 && it.why?.region) return { key: `nice-${it.sku}`, text: `Ooh, ${short(it.name)}. ${it.why.region} is flying off shelves nearby right now.`, ask: `Why is ${short(it.name)} a good buy?` };
  }
  if (m.cases && m.state === "pays") return { key: `pays-${m.cases}`, text: `${m.cases} cases, paid back by ${day(m.paysOffBy)}. Shall I get it ready to send?`, ask: "Place the order" };
  if (m.cases && m.state === "fronts") return { key: `fronts-${m.cases}`, text: `${money(m.savings)} of this comes out of savings. I can trim it.`, ask: "Trim the order" };
  if (!m.cases && bestM.cases) return { key: "pick", text: `Psst. I found ${bestM.cases} cases that pay for themselves by ${day(bestM.paysOffBy)}. Want them?`, ask: "Fill my cart with your pick" };
  return { key: "idle", text: "Ask me why any wine ranks where it does.", ask: null };
}

/** **bold** and "- " bullets, nothing more. */
function Rich({ text }) {
  const bold = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p));
  const lines = text.trim().split(/\n+/);
  return (
    <div className="space-y-1">
      {lines.map((l, i) => (/^\s*[-•]\s/.test(l)
        ? <p key={i} className="flex gap-1.5 pl-1"><span className="text-wine-700">•</span><span>{bold(l.replace(/^\s*[-•]\s/, ""))}</span></p>
        : <p key={i}>{bold(l)}</p>))}
    </div>
  );
}

export default function AgentChat({ ctx, cart, m, bestM, placed, lastAdded, shop, setCart, onApprove, raised }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]); // {role, content, tools[], actions[{label, undo}], confirm?: "ask"|"done"|"no"}
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [bubble, setBubble] = useState(null);
  const [seen, setSeen] = useState(new Set());
  const end = useRef(null);
  const [hello, setHello] = useState(""); // the greeting, fixed when the chat first opens
  useEffect(() => {
    if (open && !hello) setHello(m.cases ? `You've got ${m.cases} cases in the cart (${money(m.bill)}). Want my take?` : "Your cart's empty. Want me to fill it with what pays for itself?");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const quip = useMemo(() => quipFor({ ctx, m, bestM, placed, lastAdded, cart }), [ctx, m, bestM, placed, lastAdded, cart]);
  // pipe up (once per thing worth saying), then go quiet again
  useEffect(() => {
    if (open || seen.has(quip.key)) return;
    const t = setTimeout(() => { setBubble(quip); setSeen((s) => new Set(s).add(quip.key)); }, 900);
    return () => clearTimeout(t);
  }, [quip.key, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!bubble) return; const t = setTimeout(() => setBubble(null), 9000); return () => clearTimeout(t); }, [bubble]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, open]);

  const top = useMemo(() => [...ctx.items].sort((a, b) => nextCase(ctx, b, 0).value - nextCase(ctx, a, 0).value)[0], [ctx]);
  const chips = [
    m.cases ? "How's my order looking?" : "Fill my cart with your pick",
    `Why is ${short(top?.name)} #1?`,
    m.cases ? "Trim anything that won't sell in time" : "What's selling fast nearby?",
    m.cases ? "Place the order" : "How much room do I have to buy?",
  ];

  const patchLast = (fn) => setMsgs((ms) => { const x = [...ms]; x[x.length - 1] = fn(x[x.length - 1]); return x; });

  const send = async (q) => {
    const text = (q ?? input).trim();
    if (!text || busy) return;
    setInput(""); setOpen(true); setBubble(null); setBusy(true);
    const history = [...msgs.filter((x) => x.content).map(({ role, content }) => ({ role, content })), { role: "user", content: text }];
    setMsgs((ms) => [...ms, { role: "user", content: text }, { role: "assistant", content: "", tools: [], actions: [] }]);
    const incoming = Object.fromEntries(ctx.items.filter((i) => i.incoming).map((i) => [i.sku, i.incoming]));
    let before = cart;
    try {
      await ask(history, (ev, d) => {
        if (ev === "text") patchLast((x) => ({ ...x, content: x.content + d.text }));
        if (ev === "tool") patchLast((x) => ({ ...x, tools: [...new Set([...(x.tools || []), d.label || d.name])] }));
        if (ev === "action" && d.type === "set_cart") {
          const prev = before; before = d.cart;
          setCart(d.cart);
          patchLast((x) => ({ ...x, actions: [...(x.actions || []), { label: `${d.label} · ${d.changes.length} wine${d.changes.length === 1 ? "" : "s"}`, undo: prev }] }));
        }
        if (ev === "action" && d.type === "confirm_place") patchLast((x) => ({ ...x, confirm: "ask" }));
        if (ev === "error") patchLast((x) => ({ ...x, content: x.content || d.message }));
      }, { stock: { cart, shop, adjust: { invoices: ctx.invoices, starting_cash: ctx.starting_cash, incoming } } });
    } catch {
      patchLast((x) => ({ ...x, content: x.content || "I can't reach the cellar right now. Try again in a sec?" }));
    }
    setBusy(false);
  };

  return (
    <>
      {/* launcher: the mascot, plus whatever it has to say */}
      {!open && (
        <div className={`fixed right-4 z-40 flex items-end gap-2 ${raised ? "bottom-24 lg:bottom-5" : "bottom-5"}`}>
          {bubble && (
            <div className="rise relative mb-3 max-w-[260px] rounded-2xl rounded-br-sm bg-white p-3 pr-7 text-[13px] leading-snug text-ink shadow-lg ring-1 ring-cream-300">
              <button onClick={() => (bubble.ask ? send(bubble.ask) : setOpen(true))} className="text-left">
                {bubble.text}
                {bubble.ask && <span className="mt-1 block text-[12px] font-bold text-wine-800">{bubble.ask} →</span>}
              </button>
              <button onClick={() => setBubble(null)} aria-label="Dismiss" className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full text-[11px] text-muted hover:bg-cream-100">✕</button>
            </div>
          )}
          <button onClick={() => { setOpen(true); setBubble(null); }} aria-label="Ask Cellar Agent"
            className="agent-launch press group relative grid h-16 w-16 shrink-0 place-items-center rounded-full bg-wine-800 text-cream-50 shadow-xl ring-4 ring-white hover:bg-wine-900">
            <Mascot className="h-10 w-10" />
            <span className="pointer-events-none absolute -top-8 right-0 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-cream-50 opacity-0 transition group-hover:opacity-100">Ask Cellar Agent</span>
          </button>
        </div>
      )}

      {open && (
        <section role="dialog" aria-label="Cellar Agent"
          className="pop fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-3xl bg-cream-50 shadow-2xl ring-1 ring-cream-300 sm:inset-auto sm:bottom-4 sm:right-4 sm:top-4 sm:h-auto sm:w-[420px] sm:rounded-3xl">
          <header className="flex items-center gap-3 bg-wine-900 px-4 py-3 text-cream-50">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-wine-800 ring-2 ring-wine-700"><Mascot className="h-8 w-8" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg leading-tight">Cellar Agent</p>
              <p className="text-[11px] text-cream-200">{busy ? "thinking…" : "Sommelier by taste, accountant by trade"}</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close chat" className="press grid h-9 w-9 place-items-center rounded-full text-cream-100 hover:bg-white/10">✕</button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
            <Bot>
              <p>Hey! 👋 I've read your sales, your bills and what NYC is drinking this week.</p>
              <p className="mt-1">{hello}</p>
            </Bot>
            {msgs.map((x, i) => (x.role === "user"
              ? <div key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-wine-800 px-3 py-2 text-[14px] text-white">{x.content}</div>
              : (
                <Bot key={i}>
                  {x.tools?.length > 0 && !x.content && <p className="flex items-center gap-2 text-[12px] text-muted"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-wine-700" />{x.tools.at(-1)}…</p>}
                  {!x.content && !x.tools?.length && <p className="text-muted">…</p>}
                  {x.content && <Rich text={x.content} />}
                  {x.actions?.map((a, j) => (
                    <p key={j} className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-[12px] font-semibold text-emerald-900">
                      <span>🛒 {a.label}</span>
                      <button onClick={() => setCart(a.undo)} className="underline">Undo</button>
                    </p>
                  ))}
                  {x.confirm === "ask" && (
                    <div className="mt-2 rounded-2xl bg-white p-3 ring-1 ring-cream-300">
                      <p className="text-[13px] font-bold text-ink">Place this order?</p>
                      <p className="text-[12px] text-muted">{m.cases} cases · {money(m.bill)} · {m.invoices.length} supplier bill{m.invoices.length === 1 ? "" : "s"}</p>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => { onApprove(); patchLast2(setMsgs, i, "done"); }} disabled={!m.cases || m.state === "short"}
                          className="press h-9 flex-1 rounded-full bg-emerald-700 text-sm font-bold text-white disabled:bg-cream-300 disabled:text-muted">Approve & place</button>
                        <button onClick={() => patchLast2(setMsgs, i, "no")} className="press h-9 rounded-full px-3 text-sm font-semibold text-muted ring-1 ring-cream-300">Not yet</button>
                      </div>
                    </div>
                  )}
                  {x.confirm === "done" && <p className="mt-2 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-[12px] font-semibold text-emerald-900">✓ Placed. Cheers! 🥂 It's in your Orders.</p>}
                </Bot>
              )))}
            <div ref={end} />
          </div>

          {!busy && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-2 pt-1">
              {chips.map((c) => (
                <button key={c} onClick={() => send(c)} className="press h-8 shrink-0 rounded-full bg-white px-3 text-[12px] font-semibold text-wine-800 ring-1 ring-cream-300 hover:bg-wine-50">{c}</button>
              ))}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t border-cream-200 bg-white p-3">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Add 2 cases of Barolo…" autoFocus
              className="h-11 min-w-0 flex-1 rounded-full bg-cream-100 px-4 text-[14px] text-ink outline-none focus:ring-2 focus:ring-wine-700" />
            <button disabled={busy || !input.trim()} className="press h-11 rounded-full bg-wine-800 px-4 text-sm font-bold text-white disabled:opacity-40">Send</button>
          </form>
        </section>
      )}
    </>
  );
}

const patchLast2 = (setMsgs, i, confirm) => setMsgs((ms) => ms.map((x, j) => (j === i ? { ...x, confirm } : x)));

function Bot({ children }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-wine-800 text-cream-50"><Mascot className="h-5 w-5" lively={false} /></span>
      <div className="min-w-0 max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-[14px] leading-snug text-ink shadow-sm ring-1 ring-cream-200">{children}</div>
    </div>
  );
}
