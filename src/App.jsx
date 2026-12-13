// Router: path-based screens + bottom tab bar.
import { useEffect, useState } from "react";
import Feed from "./pages/Feed.jsx";
import Balance from "./pages/Balance.jsx";
import Pay from "./pages/Pay.jsx";
import Agent from "./pages/Agent.jsx";
import Ask from "./pages/Ask.jsx";
import Debug from "./pages/Debug.jsx";
import Onboarding from "./pages/Onboarding.jsx";
import { fetchDataStatus, forgetDataStatus } from "./lib/ownerData.js";
import TabBar from "./components/TabBar.jsx";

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
  // Onboarding until the owner's sales and invoices are in (re-checked whenever onboarding saves something)
  const [status, setStatus] = useState(null);
  useEffect(() => {
    const check = () => { forgetDataStatus(); fetchDataStatus({ fresh: true }).then(setStatus); };
    check();
    window.addEventListener("cellar:data", check);
    return () => window.removeEventListener("cellar:data", check);
  }, []);
  if (path.startsWith("/debug")) return <Debug />;
  const needsSetup = status && !status.offline && (!status.sales || !status.invoices);
  if (/^\/(onboarding|upload|your-data)/.test(path) || needsSetup) return <Onboarding />;
  if (!status) return null;
  const page = path.startsWith("/cash") || path.startsWith("/balance") ? <Balance /> : path.startsWith("/pay") ? <Pay /> : path.startsWith("/activity") ? <Agent />
    : path.startsWith("/feed") ? <Feed /> : <Ask />;
  return (
    <>
      {page}
      <TabBar path={path} />
    </>
  );
}
