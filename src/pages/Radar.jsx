import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import MapView from "../components/MapView.jsx";
import { Pixel } from "../components/Pixel.jsx";
import { SCHOOLS, canEnter } from "../../shared/campus.js";
import { STATUS_LABEL } from "../../shared/trust.js";
import { api, WSP, travel, fmtRange, fmtTime, phase, clock, ago, deviceId } from "../lib/util.js";

const DIETS = [["halal", "Halal"], ["veg", "Veggie"], ["vegan", "Vegan"], ["kosher", "Kosher"]];
const WHEN = [["now", "Now", "1"], ["3h", "Next 3h", "2"], ["today", "Today", "3"]];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
// Shareable demo links: /?ids=nyu,columbia preloads the ID wallet.
{
  const p = new URLSearchParams(location.search).get("ids");
  if (p !== null) localStorage.setItem("crumbs.ids", JSON.stringify(p.split(",").filter(Boolean)));
}
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export function Key({ k, children }) {
  return <span className="keyhint"><kbd>{k}</kbd>{children && <span>{children}</span>}</span>;
}

export default function Radar() {
  const [data, setData] = useState({ events: [], log: [], liveCount: 0, mode: "mixed" });
  const [now, setNow] = useState(Date.now());
  const [ids, setIds] = useState(() => load("crumbs.ids", null));
  const [walletOpen, setWalletOpen] = useState(() => load("crumbs.ids", null) === null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [me, setMe] = useState(WSP);
  const [located, setLocated] = useState(false);
  const [sel, setSel] = useState(null);
  const [cursor, setCursor] = useState(0);
  const [when, setWhen] = useState("today");
  const [diet, setDiet] = useState([]);
  const [showUnverified, setShowUnverified] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [q, setQ] = useState("");
  const [fly, setFly] = useState(null);
  const [toast, setToast] = useState(null);
  const searchRef = useRef(null);
  const seenLeftovers = useRef(null);
  const myIds = ids || [];

  const refresh = useCallback(async () => {
    try { setData(await api("/api/events")); } catch { /* offline: keep last */ }
  }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  // New leftovers -> toast (+ system notification if allowed)
  useEffect(() => {
    const active = data.events.filter((e) => e.leftovers && new Date(e.leftovers.until) > Date.now());
    const keys = new Set(active.map((e) => e.id + e.leftovers.at));
    if (seenLeftovers.current) {
      for (const e of active) {
        if (!seenLeftovers.current.has(e.id + e.leftovers.at)) {
          setToast({ ev: e, text: `${e.leftovers.note} · ${e.place.name}` });
          if (window.Notification?.permission === "granted") new Notification("Leftovers nearby", { body: `${e.title}: ${e.leftovers.note}` });
        }
      }
    }
    seenLeftovers.current = keys;
  }, [data.events]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 9000); return () => clearTimeout(t); }, [toast]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return data.events
      .map((e) => ({ ...e, ph: phase(e, now), lo: !!(e.leftovers && new Date(e.leftovers.until) > now), entry: canEnter(e.access, myIds), trip: travel(me, e.place) }))
      .filter((e) => {
        if (e.ph === "over" && !e.lo) return false;
        if (when === "now" && !(e.ph === "now" || e.lo || new Date(e.start) - now < 15 * 60_000)) return false;
        if (when === "3h" && new Date(e.start) - now > 3 * 3_600_000) return false;
        if (diet.length && !diet.every((d) => e.food.tags?.includes(d) || (d === "veg" && e.food.tags?.includes("vegan")))) return false;
        if (!showUnverified && e.trust.status === "unverified") return false;
        if (onlyMine && !e.entry.ok) return false;
        if (ql && !`${e.title} ${e.org.name} ${e.place.name} ${e.food.items.join(" ")}`.toLowerCase().includes(ql)) return false;
        return true;
      })
      .sort((a, b) => {
        const rank = (e) => (e.lo ? 0 : e.ph === "now" ? 1 : 2);
        return rank(a) - rank(b) || (rank(a) === 1 ? new Date(a.end) - new Date(b.end) : new Date(a.start) - new Date(b.start));
      });
  }, [data.events, now, when, diet, showUnverified, onlyMine, q, myIds.join(), me]);

  const selected = list.find((e) => e.id === sel) || data.events.map((e) => ({ ...e, ph: phase(e, now), lo: false, entry: canEnter(e.access, myIds), trip: travel(me, e.place) })).find((e) => e.id === sel);

  const open = useCallback((id) => {
    setSel(id);
    const e = data.events.find((x) => x.id === id);
    if (e) setFly({ lat: e.place.lat, lng: e.place.lng, t: Date.now() });
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) setCursor(i);
  }, [data.events, list]);

  // Keyboard: J/K move, Enter open, Esc close, 1-3 time, / search, I IDs, L leftovers, R recenter, ? help
  useEffect(() => {
    const h = (e) => {
      if (e.target.tagName === "INPUT") { if (e.key === "Escape") e.target.blur(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "j" || e.key === "ArrowDown") { e.preventDefault(); const i = Math.min(list.length - 1, cursor + 1); setCursor(i); list[i] && open(list[i].id); }
      else if (k === "k" || e.key === "ArrowUp") { e.preventDefault(); const i = Math.max(0, cursor - 1); setCursor(i); list[i] && open(list[i].id); }
      else if (e.key === "Enter" && list[cursor]) open(list[cursor].id);
      else if (e.key === "Escape") { setSel(null); setHelpOpen(false); setWalletOpen(false); }
      else if (e.key === "/") { e.preventDefault(); searchRef.current?.focus(); }
      else if (k === "i") setWalletOpen((v) => !v);
      else if (k === "l") { const lo = list.find((x) => x.lo); if (lo) open(lo.id); }
      else if (k === "r") setFly({ ...me, zoom: 14.3, t: Date.now() });
      else if (e.key === "?") setHelpOpen((v) => !v);
      else if (["1", "2", "3"].includes(e.key)) setWhen(WHEN[+e.key - 1][0]);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [list, cursor, open, me]);

  const locate = () => {
    navigator.geolocation?.getCurrentPosition(
      (p) => { const loc = { lat: p.coords.latitude, lng: p.coords.longitude }; setMe(loc); setLocated(true); setFly({ ...loc, zoom: 14.8, t: Date.now() }); },
      () => setToast({ text: "Location is off. Using Washington Square Park." }),
      { enableHighAccuracy: true, timeout: 8000 });
  };

  const wide = typeof window !== "undefined" && window.innerWidth > 900;
  const padding = wide ? { left: 440, right: sel ? 440 : 40, bottom: 60, top: 40 } : { left: 0, right: 0, bottom: Math.round(window.innerHeight * 0.45), top: 40 };

  return (
    <div className="app">
      <MapView events={data.events} me={me} selectedId={sel} onSelect={open} ids={myIds} padding={padding} flyTo={fly} />
      <div className="vignette" />

      <aside className="rail">
        <header className="brand">
          <a href="/" className="wordmark" aria-label="Crumbs home"><Pixel kind="cookie" size={22} /> crumbs</a>
          <div className="brand-right">
            <span className="live-dot" /> <span className="mono">{new Date(now).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
          </div>
        </header>
        <p className="tagline">Free food at NYC colleges, read off Instagram flyers and checked before it reaches the map.</p>

        <Hero list={list} now={now} onOpen={open} />

        <div className="controls">
          <div className="seg" role="tablist">
            {WHEN.map(([v, label, k]) => (
              <button key={v} role="tab" aria-selected={when === v} className={when === v ? "on" : ""} onClick={() => setWhen(v)}>{label}<kbd>{k}</kbd></button>
            ))}
          </div>
          <div className="chips">
            {DIETS.map(([v, label]) => (
              <button key={v} className={`chip ${diet.includes(v) ? "on" : ""}`} onClick={() => setDiet((d) => d.includes(v) ? d.filter((x) => x !== v) : [...d, v])}>{label}</button>
            ))}
            <button className={`chip ${onlyMine ? "on" : ""}`} onClick={() => setOnlyMine((v) => !v)} title="Hide events your IDs can't get you into">I can get in</button>
            <button className={`chip ghost ${showUnverified ? "on" : ""}`} onClick={() => setShowUnverified((v) => !v)}>Unverified</button>
          </div>
          <div className="search">
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pizza, Kimmel, dumplings…" aria-label="Search" />
            <kbd>/</kbd>
          </div>
        </div>

        <ol className="list" aria-label="Free food events">
          {list.map((e, i) => (
            <Row key={e.id} e={e} now={now} active={e.id === sel} cursor={i === cursor} onClick={() => open(e.id)} />
          ))}
          {!list.length && <li className="empty"><Pixel kind="other" size={28} /><p>Nothing matches right now.<br />Try <b>Today</b> or clear a filter.</p></li>}
        </ol>

        <footer className="rail-foot">
          <button className="idpill" onClick={() => setWalletOpen(true)}>
            {myIds.length ? myIds.map((i) => <span key={i} className="idtag" style={{ "--c": SCHOOLS[i]?.color }}>{SCHOOLS[i]?.name}</span>) : <span className="muted">Add your student ID</span>}
            <kbd>I</kbd>
          </button>
          <div className="foot-links">
            <button className="linkbtn" onClick={locate}>{located ? "Located" : "Use my location"}</button>
            <a className="linkbtn" href="/clubs">For clubs →</a>
            <button className="linkbtn" onClick={() => setHelpOpen(true)} aria-label="Keyboard shortcuts"><kbd>?</kbd></button>
          </div>
        </footer>
      </aside>

      {selected && <Ticket e={selected} now={now} me={me} ids={myIds} onClose={() => setSel(null)} onUpdate={(ev) => setData((d) => ({ ...d, events: d.events.map((x) => x.id === ev.id ? ev : x) }))} toast={setToast} />}

      <Ticker data={data} onScan={async () => { try { const r = await api("/api/scan", { method: "POST" }); setToast({ text: r.queued ? "Scanning Instagram now…" : r.note || "Scan requested" }); setTimeout(refresh, 2500); } catch (e) { setToast({ text: e.message }); } }} />

      <div className="mapctl">
        <button onClick={() => setFly({ ...me, zoom: 14.3, t: Date.now() })} title="Recenter (R)"><svg viewBox="0 0 16 16" width="16"><circle cx="8" cy="8" r="3" fill="currentColor" /><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg></button>
        <button onClick={() => setFly({ lat: 40.762, lng: -73.975, zoom: 11.6, t: Date.now() })} title="All of NYC">NYC</button>
      </div>

      {toast && (
        <div className="toast" role="status" onClick={() => { if (toast.ev) open(toast.ev.id); setToast(null); }}>
          {toast.ev && <span className="toast-tag">LEFTOVERS</span>}
          <span>{toast.text}</span>
        </div>
      )}

      {walletOpen && <Wallet ids={myIds} onSave={(v) => { setIds(v); save("crumbs.ids", v); setWalletOpen(false); }} onClose={() => { if (ids === null) { setIds([]); save("crumbs.ids", []); } setWalletOpen(false); }} />}
      {helpOpen && <Help onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

function Hero({ list, now, onOpen }) {
  const lo = list.find((e) => e.lo && e.entry.ok);
  const live = list.filter((e) => e.ph === "now" && e.entry.ok);
  const next = list.filter((e) => e.ph !== "now" && e.entry.ok && new Date(e.start) > now).sort((a, b) => new Date(a.start) - new Date(b.start))[0];
  if (lo) {
    return (
      <button className="hero hero-lo" onClick={() => onOpen(lo.id)}>
        <span className="hero-k">LEFTOVERS · {clock(new Date(lo.leftovers.until) - now).slice(3)} LEFT</span>
        <span className="hero-t">{lo.leftovers.note}</span>
        <span className="hero-s"><Pixel kind={lo.food.kind} size={16} /> {lo.place.name} · {lo.trip.label}</span>
      </button>
    );
  }
  const target = next;
  return (
    <div className="hero">
      {target ? (
        <button className="hero-main" onClick={() => onOpen(target.id)}>
          <span className="hero-k">NEXT FREE MEAL IN</span>
          <span className="digits" aria-label={`starts in ${clock(new Date(target.start) - now)}`}>{clock(new Date(target.start) - now)}</span>
          <span className="hero-s"><Pixel kind={target.food.kind} size={16} /> {target.food.items[0]} · {target.place.name} · {target.trip.label}</span>
        </button>
      ) : (
        <div className="hero-main"><span className="hero-k">NEXT FREE MEAL</span><span className="digits dim">--:--:--</span><span className="hero-s">Nothing else you can get into today.</span></div>
      )}
      {live.length > 0 && (
        <button className="hero-now" onClick={() => onOpen(live[0].id)}>
          <span className="live-dot" /> {live.length} happening now <span className="muted">· {live.map((e) => e.food.items[0]).slice(0, 2).join(", ")}</span>
        </button>
      )}
    </div>
  );
}

function Row({ e, now, active, cursor, onClick }) {
  const ref = useRef(null);
  useEffect(() => { if (cursor) ref.current?.scrollIntoView({ block: "nearest" }); }, [cursor]);
  const ends = new Date(e.end) - now;
  return (
    <li ref={ref} className={`row ${active ? "active" : ""} ${cursor ? "cursor" : ""} ${e.entry.ok ? "" : "locked"} v-${e.trust.status}`}>
      <button onClick={onClick}>
        <span className="row-icon"><Pixel kind={e.food.kind} size={28} /></span>
        <span className="row-body">
          <span className="row-top">
            <span className="mono time">{e.lo ? "LEFTOVERS" : e.ph === "now" ? `NOW · ${Math.max(1, Math.round(ends / 60000))}m left` : fmtRange(e.start, e.end)}</span>
            <Badge t={e.trust} />
          </span>
          <span className="row-title">{e.title}</span>
          <span className="row-meta">{e.place.name} · {e.trip.label}</span>
          <span className={`row-access ${e.entry.ok ? "ok" : "no"}`}>{e.entry.ok ? "●" : "○"} {e.entry.why || "Open"}</span>
        </span>
      </button>
    </li>
  );
}

function Badge({ t }) {
  return <span className={`badge b-${t.status}`} title={`Trust score ${t.score}/100`}>{t.status === "verified" ? "✓ " : ""}{STATUS_LABEL[t.status]}</span>;
}

function Meter({ score, status }) {
  const n = 20, on = Math.round((score / 100) * n);
  return (
    <div className={`meter m-${status}`} aria-label={`Trust ${score} of 100`}>
      {Array.from({ length: n }, (_, i) => <span key={i} className={i < on ? "on" : ""} />)}
      <b className="mono">{score}</b>
    </div>
  );
}

function Ticket({ e, now, me, ids, onClose, onUpdate, toast }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(null);
  const access = canEnter(e.access, ids);
  const ph = phase(e, now);
  const lo = e.leftovers && new Date(e.leftovers.until) > now;

  const checkin = async (action) => {
    setBusy(true);
    const send = async (pos) => {
      try {
        const r = await api("/api/events", { method: "POST", body: { id: e.id, action, device: deviceId(), ...(pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : {}) } });
        onUpdate(r.event);
        toast({ text: action === "here" ? "Thanks! Your check-in raised its trust score." : "Thanks, we'll warn others." });
      } catch (err) { toast({ text: err.message }); }
      setBusy(false);
    };
    if (e.sample) return send(null);
    navigator.geolocation?.getCurrentPosition(send, () => { toast({ text: "Check-ins need your location, so we know you're really there." }); setBusy(false); }, { enableHighAccuracy: true, timeout: 8000 });
  };

  return (
    <section className="ticket" aria-label={e.title}>
      <button className="close" onClick={onClose} aria-label="Close"><kbd>esc</kbd></button>
      {lo && <div className="lo-banner"><span>LEFTOVERS</span> {e.leftovers.note} <b className="mono">{clock(new Date(e.leftovers.until) - now).slice(3)}</b></div>}

      <Flyer e={e} />

      <div className="t-head">
        <h2>{e.title}</h2>
        <a className="handle" href={e.source.url || `https://instagram.com/${e.org.handle}`} target="_blank" rel="noreferrer">{e.org.name} · @{e.org.handle}</a>
      </div>

      <dl className="facts">
        <div><dt>When</dt><dd><span className={`ph ph-${ph}`}>{ph === "now" ? "Happening now" : ph === "soon" ? `In ${Math.round((new Date(e.start) - now) / 60000)} min` : fmtTime(e.start)}</span> {fmtRange(e.start, e.end)}</dd></div>
        <div><dt>Where</dt><dd>{e.place.name}, {e.place.room}<br /><span className="muted">{e.trip.label} · </span><a href={`https://www.google.com/maps/dir/?api=1&destination=${e.place.lat},${e.place.lng}&travelmode=walking`} target="_blank" rel="noreferrer">Directions ↗</a></dd></div>
        <div><dt>Food</dt><dd>{e.food.items.join(", ")}{e.food.tags?.length > 0 && <span className="tags">{e.food.tags.map((t) => <span key={t} className="tag">{t}</span>)}</span>}</dd></div>
        <div><dt>Entry</dt><dd><span className={`access ${access.ok ? "ok" : "no"}`}>{access.ok ? "✓" : "✕"} {access.why}</span>{e.access.note && <span className="muted block">“{e.access.note}”</span>}{e.access.rsvpUrl && <a href={e.access.rsvpUrl} target="_blank" rel="noreferrer">RSVP ↗</a>}</dd></div>
      </dl>

      <div className="trust">
        <div className="trust-head"><span className="label">How we know it's real</span><Badge t={e.trust} /></div>
        <Meter score={e.trust.score} status={e.trust.status} />
        <ul>
          {e.trust.items.map((it, i) => (
            <li key={i} className={it.ok ? "good" : "bad"} onClick={() => setWhy(why === i ? null : i)}>
              <span className="mark">{it.ok ? "+" : "−"}</span>
              <span className="lbl">{it.label}{why === i && <span className="hint">{it.hint}</span>}</span>
              <span className="pts mono">{it.pts > 0 ? "+" : ""}{it.pts}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="actions">
        <button className="btn primary" disabled={busy} onClick={() => checkin("here")}>Food's here</button>
        <button className="btn" disabled={busy} onClick={() => checkin("gone")}>Gone / not real</button>
      </div>
      <p className="fine">{e.sample ? "Sample event for the demo." : `Read by Claude from @${e.source.handle}'s post${e.source.postedAt ? `, posted ${ago(e.source.postedAt)}` : ""}.`} Check-ins only count within 150 m of the room.</p>
    </section>
  );
}

function Flyer({ e }) {
  if (e.source.imageUrl) {
    return (
      <figure className="flyer real">
        <img src={e.source.imageUrl} alt={`Flyer posted by @${e.source.handle}`} referrerPolicy="no-referrer" />
        <figcaption>From the flyer · Instagram</figcaption>
      </figure>
    );
  }
  return (
    <figure className="flyer mock" style={{ "--fc": SCHOOLS[e.org.school]?.color || "#FFD24A" }}>
      <div className="mock-inner">
        <Pixel kind={e.food.kind} size={44} />
        <div className="mock-title">{e.title}</div>
        <div className="mock-sub">{e.place.room} · {fmtTime(e.start)}</div>
      </div>
      <figcaption><span className="q">“{e.source.caption}”</span><span>@{e.source.handle}{e.sample ? " · sample" : ""}</span></figcaption>
    </figure>
  );
}

function Wallet({ ids, onSave, onClose }) {
  const [v, setV] = useState(ids);
  const toggle = (id) => setV((x) => x.includes(id) ? x.filter((y) => y !== id) : [...x, id]);
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wallet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Your student IDs">
        <span className="label">STEP 1 OF 1</span>
        <h3>Which IDs are in your wallet?</h3>
        <p className="muted">A lot of free food is behind a card swipe. We'll mark what you can actually get into. Saved on this device only.</p>
        <div className="idgrid">
          {Object.values(SCHOOLS).map((s) => (
            <button key={s.id} className={`idcard ${v.includes(s.id) ? "on" : ""}`} style={{ "--c": s.color }} onClick={() => toggle(s.id)}>
              <span className="idcard-chip" />
              <span className="idcard-name">{s.name}</span>
              <span className="idcard-sub mono">{v.includes(s.id) ? "IN WALLET" : "TAP TO ADD"}</span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => onSave([])}>No student ID</button>
          <button className="btn primary" onClick={() => onSave(v)}>Save{v.length ? ` ${v.length} ID${v.length > 1 ? "s" : ""}` : ""}</button>
        </div>
      </div>
    </div>
  );
}

function Help({ onClose }) {
  const rows = [["J / K", "Next / previous event"], ["↵", "Open event"], ["esc", "Close"], ["1 2 3", "Now · Next 3h · Today"], ["/", "Search"], ["I", "Your IDs"], ["L", "Jump to leftovers"], ["R", "Recenter map"], ["?", "This list"]];
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal help" onClick={(e) => e.stopPropagation()}>
        <span className="label">KEYBOARD</span>
        <h3>Crumbs works without a mouse</h3>
        <dl>{rows.map(([k, d]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>)}</dl>
      </div>
    </div>
  );
}

function Ticker({ data, onScan }) {
  const live = data.liveCount > 0;
  const lines = data.log?.length ? data.log.slice(-6).reverse() : [{ at: new Date().toISOString(), line: "Waiting for the first scan. Sample events are shown until then." }];
  return (
    <div className="ticker">
      <span className={`mode ${live ? "live" : ""}`}>{live ? `LIVE · ${data.liveCount} from Instagram` : "SAMPLE DATA"}</span>
      <div className="ticker-track" aria-live="polite">
        {lines.map((l, i) => <span key={l.at + i} className={`tl k-${l.kind || "info"}`}><b className="mono">{fmtTime(l.at)}</b> {l.line}</span>)}
      </div>
      <button className="scan" onClick={onScan}>Scan now</button>
    </div>
  );
}
