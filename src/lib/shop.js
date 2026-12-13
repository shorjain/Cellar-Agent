// The shop's name for the greeting: what String read off its website, else the name Maps gave on the landing page.
const KEY = "cellar.shop";
const looksLikeHost = (s) => /^[\w.-]+\.[a-z]{2,}$/i.test(s || "");
const fromHost = (h) => h.replace(/^www\./, "").split(".")[0].split(/[-_]/).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");

export function rememberShop(name) {
  try { if (name) localStorage.setItem(KEY, name); } catch { /* not kept */ }
}

export function shopName(status) {
  const fromSite = status?.profile?.name;
  if (fromSite && !looksLikeHost(fromSite)) return fromSite;
  try { const saved = localStorage.getItem(KEY); if (saved && saved !== "Your shop") return saved; } catch { /* none */ }
  return fromSite ? fromHost(fromSite) : "";
}
