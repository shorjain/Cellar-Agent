// Scaffold router. ENG2 owns /src: replace Feed with the real agent feed.
import { useEffect, useState } from "react";
import Feed from "./pages/Feed.jsx";
import Debug from "./pages/Debug.jsx";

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
  return <Feed />;
}
