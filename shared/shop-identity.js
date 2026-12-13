// Verified shop imagery is only used for the matching business, never as a generic backdrop.
const SOME_GOOD_WINE = {
  url: "/images/some-good-wine-shop.jpg",
  alt: "Wine shelves and handwritten region signs inside Some Good Wine",
  source: "https://somegoodwine.com/",
};

export function shopImage(profile = {}, name = "") {
  const photo = profile.image;
  if (photo?.url && /^https?:\/\//i.test(photo.url)) return photo;
  let host = "";
  try { host = new URL(profile.url).hostname.replace(/^www\./, ""); } catch { /* no website saved yet */ }
  if (host === "somegoodwine.com" || (!host && /^some good wine(?: new york ny)?$/i.test(name.trim()))) return SOME_GOOD_WINE;
  return null;
}

/** Keep an identifiable shop photo from String's homepage markdown, rather than a product or logo. */
export function imageFromMarkdown(markdown, base) {
  const candidates = [];
  for (const match of markdown.matchAll(/!\[([^\]]*)\]\(\s*(<?[^\s)]+>?)\s*(?:"[^"]*")?\s*\)/g)) {
    const alt = match[1].trim();
    if (/logo|icon|wine label|product shot/i.test(alt)) continue;
    const exterior = /storefront|store front|shop front|exterior|entrance/i.test(alt);
    const interior = /shop floor|inside.{0,35}(shop|store)|shop interior|store interior|wine (racks|shelves)|shop counter/i.test(alt);
    if (!exterior && !interior) continue;
    try {
      const url = new URL(match[2].replace(/^<|>$/g, ""), base);
      if (!/^https?:$/.test(url.protocol)) continue;
      candidates.push({ url: url.href, alt, source: base, score: exterior ? 2 : 1 });
    } catch { /* ignore malformed image URLs */ }
  }
  const best = candidates.sort((a, b) => b.score - a.score)[0];
  if (!best) return null;
  const { score, ...image } = best;
  return image;
}
