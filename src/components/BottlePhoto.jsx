import { useState } from "react";
import photos from "../../data/bottle-images.json";

const normalize = (name) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Exact names preserve the wine, vintage and bottle size when attaching storefront photos.
const byName = new Map(photos.flatMap((photo) => [photo.name, ...photo.aliases].map((name) => [normalize(name), photo])));

export default function BottlePhoto({ name, className = "h-32 w-20 sm:h-36 sm:w-24" }) {
  const photo = byName.get(normalize(name));
  const [failed, setFailed] = useState(null);
  const available = photo && failed !== photo.image;
  return (
    <div className={`flex shrink-0 flex-col items-center justify-center rounded-xl bg-white p-2 ${className}`}>
      {available ? <a href={photo.source} target="_blank" rel="noreferrer" title="View bottle at Some Good Wine" className="flex h-full w-full items-center justify-center">
        <img src={photo.image} alt={name} loading="lazy" onError={() => setFailed(photo.image)} className="h-full max-w-full object-contain" />
      </a> : <>
        <svg viewBox="0 0 40 96" className="h-20 w-9 text-cream-300" fill="currentColor" aria-hidden="true"><path d="M15 2h10v24c0 8 10 10 10 22v41a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V48c0-12 10-14 10-22z" /><path d="M7 52h26v26H7z" fill="#fffaf1" /></svg>
        <span className="mt-1 text-center text-[9px] text-muted">Photo unavailable</span>
      </>}
    </div>
  );
}
