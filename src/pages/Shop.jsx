import { useEffect, useMemo, useState } from "react";
import business from "../../shared/business.config.js";
import { priceOrder, money, normalizePhone } from "../../shared/pricing.js";
import { api } from "../api.js";
import { navigate } from "../App.jsx";

const saved = () => JSON.parse(localStorage.getItem("customer") || "{}");

export default function Shop() {
  const [live, setLive] = useState(null);
  const [cart, setCart] = useState({});
  const [sheet, setSheet] = useState(false);
  const [me, setMe] = useState(saved());
  const [member, setMember] = useState(null);
  const [slot, setSlot] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams(location.search);

  useEffect(() => {
    const load = () => api.state().then(setLive).catch(() => {});
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  const phone = normalizePhone(me.phone);
  useEffect(() => {
    if (phone.length === 10) api.member(phone).then(setMember).catch(() => setMember(null));
    else setMember(null);
  }, [phone]);

  useEffect(() => {
    if (live && (!slot || !live.slots.find((s) => s.time === slot && !s.full)))
      setSlot(live.slots.find((s) => !s.full)?.time || "");
  }, [live]);

  const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty }));
  const count = items.reduce((s, i) => s + i.qty, 0);
  const dealOverrides = useMemo(
    () => Object.fromEntries(business.deals.map((d) => [d.id, live ? live.liveDeals.includes(d.id) : d.active])),
    [live]
  );
  const preview = priceOrder(items, { isMember: !!member?.member, dealOverrides, soldOut: live?.soldOut || {} });
  const liveDeals = business.deals.filter((d) => (live ? live.liveDeals.includes(d.id) : d.active));
  const categories = [...new Set(business.menu.map((m) => m.category))];
  const add = (id, d) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] || 0) + d) }));
  const updateMe = (k, v) => {
    const n = { ...me, [k]: v };
    setMe(n);
    localStorage.setItem("customer", JSON.stringify(n));
  };

  async function placeOrder() {
    setErr("");
    setBusy(true);
    try {
      const { order } = await api.placeOrder({ items, name: me.name, phone: me.phone, email: me.email, pickupTime: slot, note });
      const mine = JSON.parse(localStorage.getItem("orders") || "[]");
      localStorage.setItem("orders", JSON.stringify([order.id, ...mine].slice(0, 10)));
      navigate(`/order/${order.id}`);
    } catch (e) {
      setErr(e.message);
      api.state().then(setLive).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    setErr("");
    setBusy(true);
    try {
      const { url } = await api.checkout({ phone: me.phone, email: me.email });
      location.href = url;
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  }

  const lastOrder = JSON.parse(localStorage.getItem("orders") || "[]")[0];

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-emoji">{business.theme.emoji}</div>
        <h1>{business.name}</h1>
        <p className="tagline">{business.tagline}</p>
        <p className="muted">📍 {business.location}</p>
        {live && (
          <div className="row center gap">
            <span className={`pill ${live.open ? "ok" : "bad"}`}>{live.open ? "Open now" : "Closed"}</span>
            {live.open && <span className="pill">{live.queue} order{live.queue === 1 ? "" : "s"} in the queue</span>}
          </div>
        )}
      </header>

      {params.get("joined") && (
        <div className="banner ok">
          🎉 Welcome to {business.membership.name}! Your perks apply automatically when you order with your phone number.
          {params.get("demo") && <small> (demo mode: no payment taken)</small>}
        </div>
      )}
      {lastOrder && (
        <div className="banner">
          Your last order: <a href={`/order/${lastOrder}`} onClick={(e) => (e.preventDefault(), navigate(`/order/${lastOrder}`))}>#{lastOrder}</a>
        </div>
      )}

      {liveDeals.length > 0 && (
        <section>
          <h2>Today's deals</h2>
          <div className="deals">
            {liveDeals.map((d) => (
              <div key={d.id} className="deal">
                <b>{d.title}</b>
                <span>{d.detail}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2>Menu</h2>
        {categories.map((cat) => (
          <div key={cat}>
            <h3>{cat}</h3>
            {business.menu.filter((m) => m.category === cat).map((m) => {
              const out = live?.soldOut?.[m.id];
              return (
                <div key={m.id} className={`item ${out ? "out" : ""}`}>
                  <div>
                    <div className="item-name">
                      {m.name} {m.popular && <span className="tag">Popular</span>} {out && <span className="tag bad">Sold out</span>}
                    </div>
                    {m.desc && <div className="muted small">{m.desc}</div>}
                    <div className="price">{money(m.price)}</div>
                  </div>
                  <div className="qty">
                    {cart[m.id] > 0 && <button onClick={() => add(m.id, -1)}>−</button>}
                    {cart[m.id] > 0 && <span>{cart[m.id]}</span>}
                    <button disabled={out || !live?.open} onClick={() => add(m.id, 1)}>+</button>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </section>

      {business.membership.enabled && (
        <section className="club">
          <h2>⭐ {business.membership.name}</h2>
          <p className="big">{business.membership.priceText}</p>
          <ul>{business.membership.perks.map((p) => <li key={p}>{p}</li>)}</ul>
          {member?.member ? (
            <p className="pill ok">You're a member ✓</p>
          ) : (
            <>
              <div className="form">
                <input placeholder="Phone (links perks to your orders)" inputMode="tel" value={me.phone || ""} onChange={(e) => updateMe("phone", e.target.value)} />
                <input placeholder="Email" type="email" value={me.email || ""} onChange={(e) => updateMe("email", e.target.value)} />
              </div>
              <button className="primary wide" disabled={busy} onClick={join}>Join {business.membership.name}</button>
              {!sheet && err && <p className="error">{err}</p>}
            </>
          )}
          {business.loyalty.enabled && (
            <p className="muted small">
              Everyone gets a stamp per order. {business.loyalty.stampsForReward} stamps = {business.loyalty.rewardText}.
              {member?.loyalty && phone.length === 10 && <> You have <b>{member.loyalty.stamps}</b> stamps{member.loyalty.rewardsAvailable ? ` and ${member.loyalty.rewardsAvailable} reward(s) ready` : ""}.</>}
            </p>
          )}
        </section>
      )}

      <footer className="muted small center">
        Powered by local-biz-kit · <a href="/sign">Printable QR sign</a> · <a href="/vendor">Vendor login</a>
      </footer>

      {count > 0 && !sheet && (
        <button className="cartbar" onClick={() => setSheet(true)}>
          <span>{count} item{count > 1 ? "s" : ""}</span>
          <b>Order ahead · {money(preview.total)}</b>
        </button>
      )}

      {sheet && (
        <div className="sheet-bg" onClick={() => setSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Your order</h2>
            {preview.lines.map((l) => (
              <div className="line" key={l.id}><span>{l.qty} × {l.name}</span><span>{money(l.unit * l.qty)}</span></div>
            ))}
            {preview.discounts.map((d) => (
              <div className="line discount" key={d.label}><span>{d.label}</span><span>−{money(d.amount)}</span></div>
            ))}
            <div className="line total"><span>Pay at pickup</span><span>{money(preview.total)}</span></div>

            <div className="form">
              <input placeholder="Your name" value={me.name || ""} onChange={(e) => updateMe("name", e.target.value)} />
              <input placeholder="Phone" inputMode="tel" value={me.phone || ""} onChange={(e) => updateMe("phone", e.target.value)} />
              {member?.member && <span className="pill ok">{business.membership.name} perks applied</span>}
              <label>
                Pickup time
                <select value={slot} onChange={(e) => setSlot(e.target.value)}>
                  {live?.slots.map((s) => (
                    <option key={s.time} value={s.time} disabled={s.full}>{s.time}{s.full ? " (full)" : ""}</option>
                  ))}
                </select>
              </label>
              <input placeholder="Notes (extra white sauce, no onions…)" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            {err && <p className="error">{err}</p>}
            <button className="primary wide" disabled={busy || !slot} onClick={placeOrder}>
              {busy ? "Placing…" : `Place order · ${money(preview.total)}`}
            </button>
            <button className="link wide" onClick={() => setSheet(false)}>Keep browsing</button>
          </div>
        </div>
      )}
    </div>
  );
}
