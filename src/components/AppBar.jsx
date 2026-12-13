// The app's top bar: Cellar Agent logo + the two screens (Stock up, Orders). Shared by Stock up, Orders and Pay.
import { useEffect, useState } from "react";
import { navigate } from "../App.jsx";
import Logo from "./Logo.jsx";
import { placedOrders, ORDERS_EVENT } from "../lib/placedOrders.js";

const TABS = [{ path: "/restock", label: "Stock up" }, { path: "/orders", label: "Orders" }];

export default function AppBar({ className = "mb-3" }) {
  const [n, setN] = useState(() => placedOrders().length);
  useEffect(() => {
    const on = () => setN(placedOrders().length);
    window.addEventListener(ORDERS_EVENT, on); window.addEventListener("storage", on);
    return () => { window.removeEventListener(ORDERS_EVENT, on); window.removeEventListener("storage", on); };
  }, []);
  const here = location.pathname;
  return (
    <nav className={`flex items-center justify-between gap-3 ${className}`}>
      <button onClick={() => navigate("/restock")} className="text-wine-900"><Logo /></button>
      <div className="flex gap-1 rounded-full bg-white p-1 shadow-sm ring-1 ring-cream-300">
        {TABS.map((t) => {
          const on = here.startsWith(t.path) || (t.path === "/orders" && here.startsWith("/pay"));
          return (
            <button key={t.path} onClick={() => navigate(t.path)} aria-current={on ? "page" : undefined}
              className={`press relative h-8 rounded-full px-4 text-sm font-semibold ${on ? "bg-wine-800 text-white" : "text-wine-800 hover:bg-cream-100"}`}>
              {t.label}
              {t.path === "/orders" && n > 0 && <span className={`ml-1.5 rounded-full px-1.5 text-[10px] font-bold tabular-nums ${on ? "bg-white/20" : "bg-wine-800 text-white"}`}>{n}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
