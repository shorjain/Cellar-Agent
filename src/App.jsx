// Router: path-based screens + bottom tab bar.
import { useEffect, useState } from "react";
import Feed from "./pages/Feed.jsx";
import Balance from "./pages/Balance.jsx";
import Pay from "./pages/Pay.jsx";
import Agent from "./pages/Agent.jsx";
import Ask from "./pages/Ask.jsx";
import Debug from "./pages/Debug.jsx";
import Data from "./pages/Data.jsx";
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
  if (path.startsWith("/debug")) return <Debug />;
  const page = path.startsWith("/upload") || path.startsWith("/your-data") ? <Data />
    : path.startsWith("/cash") || path.startsWith("/balance") ? <Balance /> : path.startsWith("/pay") ? <Pay /> : path.startsWith("/activity") ? <Agent />
    : path.startsWith("/ask") ? <Ask /> : <Feed />;
  return (
    <>
      {page}
      <TabBar path={path} />
    </>
  );
}
