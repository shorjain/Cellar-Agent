import { useEffect, useState } from "react";
import Radar from "./pages/Radar.jsx";
import Clubs from "./pages/Clubs.jsx";

export default function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  if (path.startsWith("/clubs")) return <Clubs />;
  return <Radar />;
}
