import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, List } from "lucide-react";
import { loadTutorial, TUTORIAL_FILES } from "@/lib/content";
import { MarkdownView } from "@/components/MarkdownView";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export default function TutorialPartPage() {
  const { slug = "part-00-introduction" } = useParams();
  const [md, setMd] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const idx = TUTORIAL_FILES.findIndex((t) => t.slug === slug);
  const prev = idx > 0 ? TUTORIAL_FILES[idx - 1] : undefined;
  const next = idx >= 0 && idx < TUTORIAL_FILES.length - 1 ? TUTORIAL_FILES[idx + 1] : undefined;

  const headings = useMemo(() => {
    if (!md) return [];
    const out: { level: number; text: string; id: string }[] = [];
    const lines = md.split("\n");
    let inCode = false;
    for (const line of lines) {
      if (line.startsWith("```")) {
        inCode = !inCode;
        continue;
      }
      if (inCode) continue;
      const m = line.match(/^(#{2,3})\s+(.*)$/);
      if (m) {
        const text = m[2].replace(/`/g, "");
        out.push({ level: m[1].length, text, id: slugifyMd(text) });
      }
    }
    return out;
  }, [md]);

  useEffect(() => {
    setMd(null);
    setError(null);
    loadTutorial(slug)
      .then(setMd)
      .catch((e) => setError(String(e)));
  }, [slug]);

  useEffect(() => {
    if (!md) return;
    if (location.hash) {
      const el = document.getElementById(location.hash.replace(/^#/, ""));
      if (el) {
        setTimeout(() => el.scrollIntoView({ block: "start" }), 100);
        return;
      }
    }
    window.scrollTo({ top: 0 });
  }, [md]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center text-red-300">
        Could not load tutorial part: {error}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link to="/tutorials">
          <Button variant="ghost" size="sm">
            <ChevronLeft className="h-4 w-4" /> All parts
          </Button>
        </Link>
        <Badge variant="cyan">Part {idx} of {TUTORIAL_FILES.length - 1}</Badge>
      </div>

      <div className="flex gap-6">
        <aside className="hidden w-64 shrink-0 xl:block">
          <div className="thin-scroll sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto rounded-xl border border-ink-600 bg-ink-800/50 p-4">
            <p className="flex items-center gap-2 pb-3 text-xs font-semibold uppercase tracking-wider text-ink-400">
              <List className="h-3.5 w-3.5" /> On this page
            </p>
            <nav className="space-y-1">
              {headings.map((h, i) => (
                <a
                  key={i}
                  href={`#${h.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className={cn(
                    "block rounded px-2 py-1 text-xs leading-5 text-ink-300 hover:bg-ink-700 hover:text-white",
                    h.level === 3 && "pl-5",
                  )}
                >
                  {h.text.length > 44 ? h.text.slice(0, 44) + "…" : h.text}
                </a>
              ))}
            </nav>
          </div>
        </aside>

        <article className="min-w-0 flex-1 rounded-2xl border border-ink-700 bg-ink-900/60 p-6 lg:p-10">
          {md ? (
            <>
              <MarkdownView markdown={md} />
              <div className="mt-12 flex items-center justify-between gap-4 border-t border-ink-700 pt-6">
                {prev ? (
                  <Link to={`/tutorials/${prev.slug}`}>
                    <Button variant="outline">
                      <ChevronLeft className="h-4 w-4" /> <span className="max-w-[200px] truncate">{prev.title}</span>
                    </Button>
                  </Link>
                ) : (
                  <span />
                )}
                {next ? (
                  <Link to={`/tutorials/${next.slug}`}>
                    <Button>
                      <span className="max-w-[200px] truncate">{next.title}</span> <ChevronRight className="h-4 w-4" />
                    </Button>
                  </Link>
                ) : (
                  <Link to="/books/main">
                    <Button variant="glow">Continue with the Main Book</Button>
                  </Link>
                )}
              </div>
            </>
          ) : (
            <div className="flex min-h-[40vh] items-center justify-center">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-ink-600 border-t-cyan-glow" />
            </div>
          )}
        </article>
      </div>
    </div>
  );
}

function slugifyMd(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
