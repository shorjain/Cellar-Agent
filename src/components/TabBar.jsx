// Bottom navigation, phone-first. Add a tab here when its screen lands.
import { navigate } from "../App.jsx";

// Three tabs. Cash, Pay and the agent log are opened from the feed, not from here.
export const TABS = [
  { path: "/", label: "Feed", icon: "M4 6h16M4 12h16M4 18h10", match: ["/", "/feed", "/cash", "/balance", "/pay", "/activity"] },
  { path: "/ask", label: "Ask", icon: "M4 5h16v11H8l-4 4z", match: ["/ask"] },
  { path: "/upload", label: "Upload", icon: "M12 16V4M7 9l5-5 5 5M4 20h16", match: ["/upload", "/your-data"] },
];

export default function TabBar({ path }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-cream-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto flex max-w-xl">
        {TABS.map((t) => {
          const active = t.match.some((m) => (m === "/" ? path === "/" : path.startsWith(m)));
          return (
            <li key={t.path} className="flex-1">
              <a href={t.path}
                onClick={(e) => { e.preventDefault(); navigate(t.path); window.scrollTo(0, 0); }}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? "text-wine-800" : "text-muted"}`}>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={t.icon} />
                </svg>
                {t.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
