import { useEffect, useState } from "react";
import Shop from "./pages/Shop.jsx";
import OrderStatus from "./pages/OrderStatus.jsx";
import Vendor from "./pages/Vendor.jsx";
import Sign from "./pages/Sign.jsx";

export function navigate(to) {
  history.pushState({}, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export default function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  if (path.startsWith("/vendor")) return <Vendor />;
  if (path.startsWith("/sign")) return <Sign />;
  const m = path.match(/^\/order\/([A-Za-z0-9]+)/);
  if (m) return <OrderStatus id={m[1].toUpperCase()} />;
  return <Shop />;
}
