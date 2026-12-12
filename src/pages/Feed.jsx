// PLACEHOLDER agent feed (scaffold). ENG2 replaces this. Shows the AgentCard contract in use.
import { useEffect, useState } from "react";
import { cellar } from "../lib/cellar.js";

const TONE = {
  cash_warning: "border-red-500 bg-red-50",
  order: "border-emerald-600 bg-emerald-50",
  payment: "border-sky-600 bg-sky-50",
  trend: "border-violet-600 bg-violet-50",
  info: "border-stone-400 bg-stone-50",
};

export default function Feed() {
  const [cards, setCards] = useState([]);
  useEffect(() => {
    cellar.cash().then((c) => setCards(c.cards || cellar.cards()));
  }, []);
  const act = (id, status) => setCards((cs) => cs.map((c) => (c.id === id ? { ...c, status } : c)));
  return (
    <main className="mx-auto max-w-xl p-4 font-sans text-stone-900">
      <header className="mb-4 flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Cellar Agent</h1>
        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Sample data</span>
      </header>
      <ul className="space-y-3">
        {cards.map((c) => (
          <li key={c.id} className={`rounded-lg border-l-4 p-4 shadow-sm ${TONE[c.type] || TONE.info}`}>
            <div className="text-xs uppercase tracking-wide text-stone-500">{c.type.replace("_", " ")}</div>
            <h2 className="font-medium">{c.title}</h2>
            <p className="mt-1 text-sm text-stone-700">{c.body}</p>
            <div className="mt-3 flex gap-2">
              {c.status === "pending"
                ? c.actions.map((a) => (
                    <button key={a} onClick={() => act(c.id, a === "approve" ? "approved" : a === "edit" ? "edited" : "skipped")}
                      className={`rounded px-3 py-1 text-sm ${a === "approve" ? "bg-stone-900 text-white" : "bg-white ring-1 ring-stone-300"}`}>
                      {a[0].toUpperCase() + a.slice(1)}
                    </button>
                  ))
                : <span className="text-sm text-stone-500">{c.status}</span>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-xs text-stone-500">Payments are mocked in this demo. <a className="underline" href="/debug">debug</a></p>
    </main>
  );
}
