import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { ShieldCheck, Search, BookOpen, Hammer, Wrench, Gamepad2, Library, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { SearchDialog } from "@/components/SearchDialog";

const NAV = [
  { to: "/books/main-book", label: "Main Book", icon: BookOpen },
  { to: "/books/workbook", label: "Workbook", icon: Hammer },
  { to: "/tutorials", label: "Tutorials", icon: Wrench },
  { to: "/game", label: "3D Game", icon: Gamepad2 },
  { to: "/library", label: "Library", icon: Library },
  { to: "/about", label: "About", icon: UserRound },
];

export default function Layout({ children }: { children: React.ReactNode }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-ink-950">
      <header className="sticky top-0 z-40 border-b border-ink-700 bg-ink-950/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-accent shadow-[0_0_18px_rgba(55,220,242,0.25)]">
              <ShieldCheck className="h-5 w-5 text-cyan-glow" />
            </span>
            <span className="hidden flex-col leading-tight sm:flex">
              <span className="text-sm font-bold tracking-wide text-white">SENTINEL AGENTS</span>
              <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-cyan-glow">
                AI-Native Cybersecurity Operations
              </span>
            </span>
          </Link>
          <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-ink-700 text-cyan-glow"
                      : "text-ink-300 hover:bg-ink-800 hover:text-white",
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-lg border border-ink-600 bg-ink-800/70 px-3 py-2 text-sm text-ink-300 transition-colors hover:border-ink-500 hover:text-white"
            >
              <Search className="h-4 w-4" />
              <span className="hidden md:inline">Search curriculum</span>
              <kbd className="hidden rounded border border-ink-500 bg-ink-700 px-1.5 py-0.5 text-[10px] text-ink-300 md:inline">
                ⌘K
              </kbd>
            </button>
          </div>
        </div>
        {/* mobile nav */}
        <nav className="flex gap-1 overflow-x-auto border-t border-ink-800 px-2 py-2 lg:hidden">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium",
                  isActive ? "bg-ink-700 text-cyan-glow" : "text-ink-300 hover:text-white",
                )
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="min-h-[calc(100vh-8rem)]">{children}</main>

      <footer className="border-t border-ink-800 bg-ink-900/60">
        <div className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="max-w-md">
              <p className="text-sm font-semibold text-white">Sentinel Agents Series</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-300">
                Book One (Main Book), Book Two (Companion Workbook), a nine-part
                engineering tutorial series, and this interactive portal. All
                sample data depicts the fictional Meridian Logistics environment.
              </p>
              <p className="mt-3 text-xs text-ink-400">Draft Edition — by Sean Wong, Singapore</p>
            </div>
            <div className="grid grid-cols-2 gap-x-10 gap-y-2 text-sm sm:grid-cols-3">
              {NAV.map(({ to, label }) => (
                <Link key={to} to={to} className="text-ink-300 hover:text-cyan-glow">
                  {label}
                </Link>
              ))}
            </div>
          </div>
          <p className="mt-8 text-xs text-ink-400">
            Built with React 19 · Tailwind CSS · shadcn-style UI · React Three Fiber. Deployed
            as a fully static site — every fetch is base-path aware.
          </p>
        </div>
      </footer>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
