// Bottom navigation, phone-first. Add a tab here when its screen lands.
import { navigate } from "../App.jsx";

export const TABS = [
  { path: "/", label: "Feed", icon: "M4 6h16M4 12h16M4 18h10" },
  { path: "/cash", label: "Cash", icon: "M3 17l5-5 4 4 8-8M15 8h5v5" },
  { path: "/pay", label: "Pay", icon: "M3 7h18v10H3zM3 11h18M7 15h3" },
];

export default function TabBar({ path }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-cream-300 bg-cream-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto flex max-w-xl">
        {TABS.map((t) => {
          const active = t.path === "/" ? path === "/" : path.startsWith(t.path);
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
