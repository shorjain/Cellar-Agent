import { useState } from "react";
import { shopImage } from "../../shared/shop-identity.js";
import { greeting } from "../lib/format.js";

export default function ShopHeader({ name, profile }) {
  const photo = shopImage(profile, name);
  const [failed, setFailed] = useState(null);
  const showPhoto = photo && failed !== photo.url;
  if (!name) return <h1 className="font-display text-4xl text-wine-950">{greeting()}</h1>;

  return (
    <header className="relative isolate overflow-hidden rounded-3xl bg-wine-950 text-cream-50 shadow-sm">
      {showPhoto && <img src={photo.url} alt={photo.alt || `Inside ${name}`} onError={() => setFailed(photo.url)}
        className="absolute inset-y-0 right-0 -z-20 h-full w-3/4 object-cover object-[center_55%]" />}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-wine-950 via-wine-950/85 to-wine-950/10" />
      <div className="flex min-h-52 flex-col items-start justify-center px-6 py-7 sm:min-h-60 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cream-200">Your shop · Your agent</p>
        <p className="mt-5 text-sm text-cream-200">{greeting()}</p>
        <h1 className="mt-1 max-w-[85%] font-display text-4xl leading-tight sm:text-5xl">{name}</h1>
        {showPhoto && <a href={photo.source} target="_blank" rel="noreferrer" className="mt-4 text-xs font-medium text-cream-200 underline decoration-white/40 underline-offset-4 hover:text-white">Visit your shop ↗</a>}
      </div>
    </header>
  );
}
