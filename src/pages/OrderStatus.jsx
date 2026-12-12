import { useEffect, useState } from "react";
import business from "../../shared/business.config.js";
import { money } from "../../shared/pricing.js";
import { api } from "../api.js";
import { navigate } from "../App.jsx";

const STEPS = [
  ["new", "Received"],
  ["preparing", "On the grill"],
  ["ready", "Ready for pickup"],
  ["picked_up", "Picked up"],
];

export default function OrderStatus({ id }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const load = () => api.order(id).then(setData).catch((e) => setErr(e.message));
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [id]);

  if (err) return <div className="page"><p className="error">{err}</p></div>;
  if (!data) return <div className="page"><p>Loading…</p></div>;
  const { order: o, loyalty } = data;
  const idx = STEPS.findIndex(([s]) => s === o.status);

  return (
    <div className="page">
      <a href="/" onClick={(e) => (e.preventDefault(), navigate("/"))}>← {business.name}</a>
      <div className={`ticket ${o.status}`}>
        <div className="muted">Order</div>
        <div className="code">#{o.id}</div>
        <div>Pickup at <b>{o.pickupTime}</b> · {o.name}</div>
        {o.status === "ready" && <div className="banner ok">It's ready! Show this code at the cart.</div>}
        {o.status === "cancelled" && <div className="banner bad">This order was cancelled.</div>}
      </div>
      {o.status !== "cancelled" && (
        <ol className="steps">
          {STEPS.map(([s, label], i) => <li key={s} className={i <= idx ? "done" : ""}>{label}</li>)}
        </ol>
      )}
      <section>
        {o.items.map((l) => <div className="line" key={l.id}><span>{l.qty} × {l.name}</span><span>{money(l.unit * l.qty)}</span></div>)}
        {o.discounts.map((d) => <div className="line discount" key={d.label}><span>{d.label}</span><span>−{money(d.amount)}</span></div>)}
        <div className="line total"><span>Pay at pickup</span><span>{money(o.total)}</span></div>
      </section>
      {business.loyalty.enabled && (
        <p className="muted center">
          Stamps: <b>{loyalty.stamps}</b> / {business.loyalty.stampsForReward}
          {loyalty.rewardsAvailable ? ` · ${loyalty.rewardsAvailable} reward(s) ready` : ""}
          <br /><small>Stamps are added when you pick up.</small>
        </p>
      )}
      <p className="muted small center">This page updates by itself.</p>
    </div>
  );
}
