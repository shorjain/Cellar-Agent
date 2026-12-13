// One citation, shown as the page itself instead of a link: a Reddit post looks like a Reddit post, an article
// shows its picture, headline and the sentence we quote, a shop listing shows the bottle. Previews were fetched
// once with String (scripts/string/scrape-previews.mjs); nothing here calls the sites live.
import { useState } from "react";
import { previewOf } from "../lib/picks.js";

const tidy = (t = "") => t.replace(/\s+[–|-]\s+[^–|-]+$/, "").trim();
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

function Img({ src, className }) {
  const [ok, setOk] = useState(true);
  if (!src || !ok) return null;
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} className={className} />;
}

export default function SourceCard({ source, compact = false }) {
  const p = previewOf(source.url);
  if (!source.url || source.publisher === "You") {
    return (
      <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">Your sales</div>
        <div className="mt-0.5 font-semibold text-ink">{source.title || "Your sales file"}</div>
        {source.quote && <p className="mt-1 text-sm text-emerald-950/80">{source.quote}</p>}
      </div>
    );
  }
  const title = tidy(p?.title || source.title || host(source.url));
  const text = source.quote || p?.excerpt;

  if (p?.reddit) {
    return (
      <a href={source.url} target="_blank" rel="noreferrer" className="press block overflow-hidden rounded-2xl bg-white ring-1 ring-cream-300 transition hover:ring-orange-400">
        <div className="flex items-center gap-2 px-4 pt-3 text-xs text-muted">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-orange-600 text-[10px] font-black text-white">r/</span>
          <span className="font-bold text-ink">{p.reddit.sub}</span>
          {p.reddit.author && <span>· {p.reddit.author}</span>}
          {p.reddit.age && <span>· {p.reddit.age}</span>}
        </div>
        <div className="px-4 pt-1.5 text-[15px] font-bold leading-snug text-ink">{title}</div>
        {p.excerpt && <p className={`px-4 pt-1 text-sm leading-snug text-ink/80 ${compact ? "line-clamp-2" : "line-clamp-4"}`}>{p.excerpt}</p>}
        {!compact && <Img src={p.image} className="mt-3 max-h-64 w-full bg-cream-100 object-cover" />}
        <div className="flex items-center justify-between px-4 py-2.5 text-xs font-semibold text-orange-700"><span>reddit.com</span><span>Open thread ↗</span></div>
      </a>
    );
  }

  if (/\/products?\//.test(source.url)) {
    return (
      <a href={source.url} target="_blank" rel="noreferrer" className="press flex items-center gap-3 overflow-hidden rounded-2xl bg-white p-3 ring-1 ring-cream-300 transition hover:ring-wine-600">
        <span className="grid h-20 w-16 shrink-0 place-items-center rounded-xl bg-cream-50">
          {p?.image ? <Img src={p.image} className="h-full w-full object-contain" />
            : <svg viewBox="0 0 40 96" className="h-14 w-6 text-wine-800/70" aria-hidden="true"><path fill="currentColor" d="M15 2h10v24c0 8 10 10 10 22v41a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V48c0-12 10-14 10-22z" /></svg>}
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-wine-700">On the shelf at {source.publisher || p?.host}</span>
          <span className="mt-0.5 block text-sm font-semibold leading-snug text-ink">{title}</span>
        </span>
      </a>
    );
  }

  return (
    <a href={source.url} target="_blank" rel="noreferrer" className={`press block overflow-hidden rounded-2xl bg-white ring-1 ring-cream-300 transition hover:ring-wine-600 ${compact ? "flex gap-3" : ""}`}>
      {compact ? <Img src={p?.image} className="h-auto w-24 shrink-0 bg-cream-100 object-cover" /> : <Img src={p?.image} className="h-40 w-full bg-cream-100 object-cover" />}
      <div className="min-w-0 p-4">
        <div className="text-[11px] font-bold uppercase tracking-wider text-wine-700">{source.publisher || p?.host}</div>
        <div className="mt-0.5 font-bold leading-snug text-ink">{title}</div>
        {text && <p className={`mt-1.5 border-l-2 border-wine-600 pl-3 text-sm italic leading-snug text-ink/75 ${compact ? "line-clamp-2" : "line-clamp-4"}`}>“{text}”</p>}
      </div>
    </a>
  );
}
