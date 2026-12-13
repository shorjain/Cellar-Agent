// What every money screen shows before the owner has uploaded files (or when the server can't be reached).
import { navigate } from "../App.jsx";

export default function EmptyState({ data }) {
  if (data?.offline) {
    return (
      <div className="mt-8 rounded-2xl border border-cream-300 bg-cream-50 p-6 text-center">
        <p className="text-lg text-ink">Can't reach the agent right now.</p>
        <button onClick={() => location.reload()} className="mt-4 h-12 rounded-xl border-2 border-wine-800 px-5 font-semibold text-wine-800">Try again</button>
      </div>
    );
  }
  const missing = data?.missing || ["sales", "invoices"];
  return (
    <div className="mt-8 rounded-2xl border border-cream-300 bg-cream-50 p-6 text-center">
      <p className="font-display text-2xl leading-tight text-wine-950">Add your sales and supplier invoices to get started.</p>
      {missing.length === 1 && (
        <p className="mt-2 text-muted">Still needed: {missing[0] === "sales" ? "your sales export" : "your supplier invoices"}.</p>
      )}
      <button onClick={() => navigate("/onboarding")}
        className="mt-5 h-14 w-full rounded-xl bg-wine-800 px-5 text-lg font-semibold text-cream-50 active:bg-wine-900">
        Upload files
      </button>
    </div>
  );
}

export const notReady = (d) => !d || d.empty || d.offline;
