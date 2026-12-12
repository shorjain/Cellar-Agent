import { useEffect, useRef, useState } from "react";
import business from "../../shared/business.config.js";
import { money } from "../../shared/pricing.js";
import { api } from "../api.js";

const NEXT = { new: ["preparing", "Start"], preparing: ["ready", "Mark ready"], ready: ["picked_up", "Picked up"] };

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    o.frequency.value = 880;
    o.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.25);
  } catch {}
}

export default function Vendor() {
  const [pin, setPin] = useState(localStorage.getItem("vendorPin") || "");
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("orders");
  const seen = useRef(null);

  async function load(p = pin) {
    try {
      const d = await api.vendor(p);
      const newIds = d.orders.filter((o) => o.status === "new").map((o) => o.id);
      if (seen.current && newIds.some((id) => !seen.current.has(id))) beep();
      seen.current = new Set(newIds);
      setData(d);
      setErr("");
      localStorage.setItem("vendorPin", p);
    } catch (e) {
      setErr(e.message);
      if (e.message === "Wrong PIN") setData(null);
    }
  }
  useEffect(() => {
    if (!pin || !data) return;
    const t = setInterval(() => load(), 4000);
    return () => clearInterval(t);
  }, [pin, !!data]);
  useEffect(() => { if (pin) load(); }, []);

  const act = async (body) => { await api.vendorAction(pin, body).catch((e) => setErr(e.message)); load(); };

  if (!data)
    return (
      <div className="page narrow">
        <h1>{business.theme.emoji} Vendor login</h1>
        <p className="muted">{business.name}</p>
        <input placeholder="PIN" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
        <button className="primary wide" onClick={() => load()}>Open dashboard</button>
        {err && <p className="error">{err}</p>}
      </div>
    );

  const { orders, members, events, state, stats } = data;
  const active = orders.filter((o) => ["new", "preparing", "ready"].includes(o.status)).sort((a, b) => a.pickupTime.localeCompare(b.pickupTime));
  const done = orders.filter((o) => !["new", "preparing", "ready"].includes(o.status)).slice(0, 30);
  const dealOn = (d) => state.dealOverrides[d.id] ?? d.active;

  return (
    <div className="page wide-page">
      <div className="row between">
        <h1>{business.theme.emoji} {business.name}</h1>
        <button className={state.closed ? "primary" : "danger"} onClick={() => act({ action: "setClosed", on: !state.closed })}>
          {state.closed ? "Open for orders" : "Pause orders"}
        </button>
      </div>
      <div className="stats">
        <Stat label="Orders today" value={stats.ordersToday} />
        <Stat label="Preorder revenue today" value={money(stats.revenueToday)} />
        <Stat label="Active members" value={stats.activeMembers} />
        <Stat label="Repeat customers" value={stats.repeatCustomers} />
      </div>
      <div className="tabs">
        {[["orders", `Orders (${active.length})`], ["menu", "Menu & deals"], ["members", `Members (${members.length})`]].map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {err && <p className="error">{err}</p>}

      {tab === "orders" && (
        <>
          {active.length === 0 && <p className="muted">No open orders. New ones show up here with a beep.</p>}
          <div className="orders">
            {active.map((o) => (
              <div key={o.id} className={`card ${o.status}`}>
                <div className="row between">
                  <b className="code-sm">#{o.id}</b>
                  <span className="pill">{o.pickupTime}</span>
                </div>
                <div>{o.name} {o.isMember && <span className="tag">⭐ {business.membership.name}</span>}</div>
                <ul>{o.pricing.lines.map((l) => <li key={l.id}>{l.qty} × {l.name}</li>)}</ul>
                {o.note && <div className="note">“{o.note}”</div>}
                <div className="row between">
                  <b>{money(o.pricing.total)}</b>
                  <span className="muted small">{o.status}</span>
                </div>
                <div className="row gap">
                  <button className="primary grow" onClick={() => act({ action: "setStatus", id: o.id, status: NEXT[o.status][0] })}>{NEXT[o.status][1]}</button>
                  <button className="link" onClick={() => act({ action: "setStatus", id: o.id, status: "cancelled" })}>Cancel</button>
                </div>
              </div>
            ))}
          </div>
          {done.length > 0 && (
            <details>
              <summary>Finished orders</summary>
              {done.map((o) => (
                <div className="line" key={o.id}><span>#{o.id} · {o.name} · {o.pickupTime}</span><span>{o.status} · {money(o.pricing.total)}</span></div>
              ))}
            </details>
          )}
        </>
      )}

      {tab === "menu" && (
        <>
          <h2>Deals</h2>
          {business.deals.map((d) => (
            <label className="toggle" key={d.id}>
              <input type="checkbox" checked={dealOn(d)} onChange={(e) => act({ action: "toggleDeal", id: d.id, on: e.target.checked })} />
              <span><b>{d.title}</b><br /><small className="muted">{d.detail}</small></span>
            </label>
          ))}
          <h2>Sold out today</h2>
          {business.menu.map((m) => (
            <label className="toggle" key={m.id}>
              <input type="checkbox" checked={!!state.soldOut[m.id]} onChange={(e) => act({ action: "toggleSoldOut", id: m.id, on: e.target.checked })} />
              <span>{m.name}</span>
            </label>
          ))}
        </>
      )}

      {tab === "members" && (
        <>
          <h2>{business.membership.name} members</h2>
          {members.length === 0 && <p className="muted">No members yet.</p>}
          {members.map((m) => (
            <div className="line" key={m.phone || m.email}>
              <span>{m.phone ? `•••-${m.phone.slice(-4)}` : ""} {m.email}</span>
              <span>{m.status} · {m.source}</span>
            </div>
          ))}
          <h2>Payment events (Whop webhook)</h2>
          {events.length === 0 && <p className="muted">No webhook events yet.</p>}
          {events.map((e, i) => (
            <div className="line" key={i}>
              <span><code>{e.type}</code> {e.email}</span>
              <span className="muted small">{new Date(e.at).toLocaleTimeString()}{e.amount != null ? ` · ${money(e.amount)}` : ""}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

const Stat = ({ label, value }) => (
  <div className="stat"><div className="stat-v">{value}</div><div className="muted small">{label}</div></div>
);
