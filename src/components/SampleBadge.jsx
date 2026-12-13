// "Sample data" label. Tapping it opens Your data, where the owner swaps in their own files.
import { navigate } from "../App.jsx";
import { useDataStatus, usesSample } from "../lib/ownerData.js";

export default function SampleBadge({ sample }) {
  const status = useDataStatus();
  const isSample = sample ?? usesSample(status);
  if (!isSample) {
    return (
      <button onClick={() => navigate("/your-data")} className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
        Your data
      </button>
    );
  }
  return (
    <button onClick={() => navigate("/your-data")} className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
      Sample data · add yours
    </button>
  );
}
