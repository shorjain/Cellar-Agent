import { useEffect, useState } from "react";
import { Pixel } from "../components/Pixel.jsx";
import { SCHOOLS } from "../../shared/campus.js";
import { api, fmtRange } from "../lib/util.js";

const load = () => { try { return JSON.parse(localStorage.getItem("crumbs.club")); } catch { return null; } };

export default function Clubs() {
  const [auth, setAuth] = useState(load);
  const [club, setClub] = useState(null);
  const [events, setEvents] = useState([]);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ handle: "", name: "", school: "nyu" });

  const refresh = async (a = auth) => {
    if (!a) return;
    try { const r = await api(`/api/clubs?handle=${encodeURIComponent(a.handle)}&token=${a.token}`); setClub(r.club); setEvents(r.events); }
    catch { localStorage.removeItem("crumbs.club"); setAuth(null); setClub(null); }
  };
  useEffect(() => { refresh(); }, []);

  const run = async (fn) => { setErr(""); setNote(""); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

  const claim = () => run(async () => {
    const r = await api("/api/clubs", { method: "POST", body: { action: "claim", ...form } });
    const a = { handle: r.club.handle, token: r.token };
    localStorage.setItem("crumbs.club", JSON.stringify(a)); setAuth(a); setClub(r.club); refresh(a);
  });
  const verify = () => run(async () => {
    const r = await api("/api/clubs", { method: "POST", body: { action: "verify", ...auth } });
    setClub(r.club); if (r.note) setNote(r.note); refresh();
  });
  const upgrade = () => run(async () => {
    const r = await api("/api/checkout", { method: "POST", body: auth });
    location.href = r.url;
  });

  const step = !club ? 1 : !club.verified ? 2 : club.plan !== "pro" ? 3 : 4;

  return (
    <div className="page clubs">
      <header className="page-head">
        <a href="/" className="wordmark"><Pixel kind="cookie" size={22} /> crumbs</a>
        <a href="/" className="linkbtn">← Back to the map</a>
      </header>

      <section className="clubs-hero">
        <span className="label">CRUMBS FOR CLUBS</span>
        <h1>Stop throwing out half the pizza.</h1>
        <p className="lede">Your flyers already reach the map automatically. Claim your club to get the verified badge, then post leftovers so the food gets eaten instead of thrown out.</p>
      </section>

      <ol className="steps">
        <li className={step === 1 ? "cur" : step > 1 ? "done" : ""}>
          <span className="step-n mono">01</span>
          <div className="step-body">
            <h3>Claim your Instagram</h3>
            {step === 1 ? (
              <div className="form">
                <label><span>Instagram handle</span><input value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} placeholder="@yourclub" /></label>
                <label><span>Club name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Chinese Students Association" /></label>
                <label><span>School</span><select value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })}>{Object.values(SCHOOLS).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                <button className="btn primary" disabled={busy || !form.handle} onClick={claim}>Claim</button>
                <p className="fine">Demo tip: claim <button className="linkbtn" onClick={() => setForm({ handle: "sample.baruch.laba", name: "Latin American Business Assoc.", school: "cuny" })}>@sample.baruch.laba</button> to try leftovers on a sample event.</p>
              </div>
            ) : <p className="muted">@{club.handle} · {club.name}</p>}
          </div>
        </li>

        <li className={step === 2 ? "cur" : step > 2 ? "done" : ""}>
          <span className="step-n mono">02</span>
          <div className="step-body">
            <h3>Prove it's yours</h3>
            {step === 2 ? (
              <>
                <p>Paste this code anywhere in <b>@{club.handle}</b>'s Instagram bio. String's browser reads your profile to confirm it, then you can delete the code.</p>
                <div className="code"><span className="mono">{club.code}</span><button className="btn" onClick={() => navigator.clipboard?.writeText(club.code)}>Copy</button></div>
                <button className="btn primary" disabled={busy} onClick={verify}>{busy ? "Reading bio…" : "I added it, verify"}</button>
              </>
            ) : step > 2 ? <p className="muted">✓ Verified owner{club.demo ? " (demo mode)" : ""}. Your events show the <b>Club verified</b> signal.</p> : <p className="muted">Add a one-time code to your bio.</p>}
          </div>
        </li>

        <li className={step === 3 ? "cur" : step > 3 ? "done" : ""}>
          <span className="step-n mono">03</span>
          <div className="step-body">
            <h3>Crumbs for Clubs <span className="price mono">$9/mo</span></h3>
            <ul className="perks">
              <li><b>Leftover blasts.</b> One tap pings students nearby: "6 trays of pad thai, room 402, 15 min."</li>
              <li><b>Turnout forecast.</b> Check-ins vs. RSVPs from past events, so you order 6 pizzas, not 10.</li>
              <li><b>Pinned events.</b> Your event sits at the top of the map before it starts.</li>
            </ul>
            {step === 3 && <button className="btn primary" disabled={busy} onClick={upgrade}>Subscribe with Whop</button>}
            {step > 3 && <p className="muted">✓ Active{club.plan === "pro" ? "" : ""}. Billed through Whop, cancel anytime.</p>}
          </div>
        </li>
      </ol>

      {(err || note) && <p className={err ? "err" : "note"}>{err || note}</p>}

      {step === 4 && (
        <section className="dash">
          <span className="label">YOUR EVENTS</span>
          {events.length ? events.map((e) => <Leftover key={e.id} e={e} auth={auth} />) : <p className="muted">No events yet. Post a flyer on Instagram and it'll show up after the next scan (every 20 min).</p>}
        </section>
      )}
    </div>
  );
}

function Leftover({ e, auth }) {
  const [note, setNote] = useState("2 trays left, come grab them");
  const [mins, setMins] = useState(20);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const post = async () => {
    setErr("");
    try { await api("/api/events", { method: "POST", body: { id: e.id, action: "leftovers", note, mins, token: auth.token } }); setDone(true); }
    catch (x) { setErr(x.message); }
  };
  return (
    <div className="lo-card">
      <div><b>{e.title}</b><span className="muted"> · {e.place} · {fmtRange(e.start, e.end)}</span></div>
      <div className="lo-form">
        <input value={note} onChange={(x) => setNote(x.target.value)} />
        <select value={mins} onChange={(x) => setMins(+x.target.value)}>{[10, 20, 30, 45].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
        <button className="btn primary" onClick={post}>{done ? "Sent ✓" : "Post leftovers"}</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}
