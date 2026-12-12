// Router: path-based screens + bottom tab bar.
import { useEffect, useState } from "react";
import Feed from "./pages/Feed.jsx";
import Cash from "./pages/Cash.jsx";
import Debug from "./pages/Debug.jsx";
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
  return (
    <>
      {path.startsWith("/cash") ? <Cash /> : <Feed />}
      <TabBar path={path} />
    </>
  );
}
