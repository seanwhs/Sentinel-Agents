import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, BookOpen, Hammer, Wrench, Library, FileText } from "lucide-react";
import { search, type SearchHit } from "@/lib/search";
import { Badge } from "@/components/ui/badge";

const KIND_META: Record<string, { label: string; icon: React.ReactNode; badge: "default" | "cyan" | "warn" | "green" }> = {
  book: { label: "Main Book", icon: <BookOpen className="h-3.5 w-3.5" />, badge: "default" },
  workbook: { label: "Workbook", icon: <Hammer className="h-3.5 w-3.5" />, badge: "warn" },
  tutorial: { label: "Tutorial", icon: <Wrench className="h-3.5 w-3.5" />, badge: "cyan" },
  story: { label: "War Story", icon: <FileText className="h-3.5 w-3.5" />, badge: "green" },
  library: { label: "Library", icon: <Library className="h-3.5 w-3.5" />, badge: "green" },
};

export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery("");
      setHits([]);
    }
  }, [open]);

  useEffect(() => {
    if (!query.trim()) {
      setHits([]);
      return;
    }
    setLoading(true);
    let alive = true;
    search(query).then((r) => {
      if (alive) {
        setHits(r);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [query]);

  const grouped = useMemo(() => {
    const out = new Map<string, SearchHit[]>();
    for (const hit of hits) {
      (out.get(hit.kind) ?? out.set(hit.kind, []).get(hit.kind)!).push(hit);
    }
    return out;
  }, [hits]);

  if (!open) return null;

  const go = (route: string) => {
    onClose();
    navigate(route);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/80 p-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-ink-600 bg-ink-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-ink-700 px-4 py-3">
          <Search className="h-5 w-5 text-ink-300" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapters, labs, tutorials, stories…"
            className="w-full bg-transparent text-base text-white placeholder:text-ink-400 focus:outline-none"
          />
          <kbd className="rounded border border-ink-500 bg-ink-700 px-1.5 py-0.5 text-[10px] text-ink-300">ESC</kbd>
        </div>
        <div className="thin-scroll max-h-[50vh] overflow-y-auto p-2" onKeyDown={(e) => e.key === "Escape" && onClose()}>
          {query && !loading && hits.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-ink-300">
              Nothing matched “{query}”. Try “safety ladder”, “alert budget”, “playbook”, “twin”.
            </p>
          )}
          {loading && query && <p className="px-4 py-8 text-center text-sm text-ink-300">Searching…</p>}
          {!query && (
            <div className="px-4 py-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-400">Try searching for</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {["alert budget", "safety ladder", "evidence pack", "digital twin", "prompt injection", "ReAct", "playbook", "drift"].map((s) => (
                  <button
                    key={s}
                    onClick={() => setQuery(s)}
                    className="rounded-lg border border-ink-600 px-3 py-1.5 text-xs text-ink-300 hover:border-cyan-glow/40 hover:text-cyan-glow"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {[...grouped.entries()].map(([kind, items]) => (
            <div key={kind} className="mb-2">
              <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-400">
                {KIND_META[kind]?.label ?? kind}
              </p>
              {items.map((hit) => (
                <button
                  key={hit.id}
                  onClick={() => go(hit.route)}
                  className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-ink-700"
                >
                  <span className="mt-0.5"><Badge variant={KIND_META[hit.kind]?.badge ?? "outline"}>{hit.title.split(":")[0]}</Badge></span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-white">{hit.title}</span>
                    <span className="block truncate text-xs text-ink-300">{hit.subtitle}</span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="border-t border-ink-700 px-4 py-2 text-[11px] text-ink-400">
          Searches the full Main Book, Companion Workbook, all nine tutorial parts, war stories, and library items.
        </div>
      </div>
    </div>
  );
}
