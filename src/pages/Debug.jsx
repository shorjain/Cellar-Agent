// ENG1 debug page: raw output of every Cellar Agent endpoint (falls back to /data mocks).
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";

export default function Debug() {
  const [d, setD] = useState({});
  useEffect(() => {
    (async () => {
      setD({
        forecast: await cellar.forecast(),
        "suggest-order": await cellar.suggestOrder(),
        cash: await cellar.cash(),
        "string-progress": await cellar.stringProgress(),
      });
    })();
  }, []);
  return (
    <main className="p-4 font-mono text-xs">
      <h1 className="mb-2 text-lg font-bold">Cellar Agent endpoints (debug) <span className="text-amber-700">Sample data</span></h1>
      {Object.entries(d).map(([k, v]) => (
        <details key={k} className="mb-2 rounded border p-2" open={k === "forecast"}>
          <summary className="cursor-pointer font-bold">/.netlify/functions/{k}</summary>
          <pre className="overflow-auto">{JSON.stringify(v, null, 2)}</pre>
        </details>
      ))}
    </main>
  );
}
