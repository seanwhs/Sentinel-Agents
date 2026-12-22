import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, List, PanelLeftClose, Download, BookOpen } from "lucide-react";
import { loadBook } from "@/lib/content";
import { contentUrl, cn } from "@/lib/utils";
import type { Book, Chapter } from "@/lib/types";
import { BlockView, slugify } from "@/components/Blocks";
import { Progress } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const BOOK_META: Record<string, { pdf: string; label: string }> = {
  "main-book": { pdf: "content/books/main-book.pdf", label: "Main Book" },
  "companion-workbook": { pdf: "content/books/companion-workbook.pdf", label: "Companion Workbook" },
};

/** Short route names (/books/main, /books/workbook) -> content file slugs. */
const SLUG_ALIASES: Record<string, string> = {
  main: "main-book",
  workbook: "companion-workbook",
};

export default function BookPage() {
  const { slug: rawSlug } = useParams();
  const slug = SLUG_ALIASES[rawSlug ?? ""] ?? rawSlug ?? "main-book";
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string>("");
  const [navOpen, setNavOpen] = useState(false);
  const meta = BOOK_META[slug] ?? BOOK_META["main-book"];

  useEffect(() => {
    setBook(null);
    setError(null);
    loadBook(slug)
      .then((b) => {
        setBook(b);
        setActiveId(b.chapters[0]?.id ?? "");
      })
      .catch((e) => setError(String(e)));
  }, [slug]);

  const active: Chapter | undefined = useMemo(
    () => book?.chapters.find((c) => c.id === activeId) ?? book?.chapters[0],
    [book, activeId],
  );

  const idx = book ? book.chapters.findIndex((c) => c.id === active?.id) : -1;
  const prev = idx > 0 ? book!.chapters[idx - 1] : undefined;
  const next = idx >= 0 && idx < (book?.chapters.length ?? 0) - 1 ? book!.chapters[idx + 1] : undefined;

  const headings = useMemo(() => {
    if (!active) return [];
    return active.blocks
      .filter((b) => b.t === "h2")
      .map((b) => (b as { t: "h2"; x: string }).x);
  }, [active]);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <p className="text-lg text-red-300">Could not load the book content: {error}</p>
        <p className="mt-2 text-sm text-ink-300">
          Check that <code className="text-cyan-glow">website/public/content/books/{slug}.json</code> exists in the deployed site.
        </p>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-ink-600 border-t-cyan-glow" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
      {/* book header */}
      <div className="mb-8 rounded-2xl border border-ink-600 bg-gradient-to-br from-ink-800 to-ink-900 p-6 lg:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="cyan">
            <BookOpen className="mr-1 h-3.5 w-3.5" /> {meta.label}
          </Badge>
          <Badge variant="warn">{book.badge}</Badge>
        </div>
        <h1 className="mt-4 text-2xl font-bold text-white lg:text-3xl">{book.title}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-300">{book.subtitle}</p>
        <p className="mt-1 text-sm text-ink-400">by {book.author}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <a href={contentUrl(meta.pdf)} download target="_blank" rel="noreferrer">
            <Button variant="glow">
              <Download className="h-4 w-4" /> Download PDF ({meta.label})
            </Button>
          </a>
          <Link to={slug === "main-book" ? "/books/workbook" : "/books/main"}>
            <Button variant="outline">
              {slug === "main-book" ? "Open the Companion Workbook" : "Open the Main Book"}
            </Button>
          </Link>
        </div>
      </div>

      <div className="flex gap-6">
        {/* chapter navigation */}
        <aside
          className={cn(
            "w-72 shrink-0",
            navOpen
              ? "fixed inset-y-16 left-0 z-30 w-72 overflow-y-auto border-r border-ink-700 bg-ink-900 p-4 lg:static lg:inset-auto lg:bg-transparent lg:border-0 lg:p-0"
              : "hidden lg:block",
          )}
        >
          <div className="thin-scroll sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto rounded-xl border border-ink-600 bg-ink-800/50 p-3">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">
              Contents · {book.chapters.length} {slug === "companion-workbook" ? "parts & labs" : "chapters"}
            </p>
            <nav className="space-y-0.5">
              {book.chapters.map((ch) => (
                <button
                  key={ch.id}
                  onClick={() => {
                    setActiveId(ch.id);
                    setNavOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                    ch.id === active?.id
                      ? "bg-teal-accent/30 text-cyan-glow"
                      : "text-ink-300 hover:bg-ink-700 hover:text-white",
                  )}
                >
                  <span className="mt-0.5 w-7 shrink-0 font-mono text-xs text-ink-400">
                    {ch.label === "" ? "§" : `${ch.label ?? "Ch"} ${ch.num}`}
                  </span>
                  <span className="leading-snug">{ch.title}</span>
                </button>
              ))}
            </nav>
          </div>
        </aside>

        {/* reading pane */}
        <article className="min-w-0 flex-1">
          <div className="flex items-center justify-between lg:hidden">
            <Button variant="outline" size="sm" onClick={() => setNavOpen((v) => !v)}>
              <List className="h-4 w-4" /> Contents
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setNavOpen(false)}>
              <PanelLeftClose className="h-4 w-4" /> Close
            </Button>
          </div>

          {active && (
            <div className="rounded-2xl border border-ink-700 bg-ink-900/60 p-6 lg:p-10">
              <p className="text-sm font-semibold uppercase tracking-wider text-teal-bright">
                {active.label === "" ? "Answer Key" : `${active.label ?? "Chapter"} ${active.num}`}
              </p>
              <h2 className="mt-1 text-3xl font-bold text-white">{active.title}</h2>
              {active.tagline && (
                <p className="mt-3 border-b border-ink-600 pb-6 text-base italic leading-7 text-ink-300">
                  {active.tagline}
                </p>
              )}
              {headings.length > 2 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {headings.map((h) => (
                    <a
                      key={h}
                      href={`#${slugify(h)}`}
                      className="rounded-lg border border-ink-600 px-2.5 py-1 text-xs text-ink-300 hover:border-cyan-glow/40 hover:text-cyan-glow"
                    >
                      {h.length > 42 ? h.slice(0, 42) + "…" : h}
                    </a>
                  ))}
                </div>
              )}
              <div className="mt-2">
                {active.blocks.map((b, i) => (
                  <BlockView key={i} block={b} />
                ))}
              </div>

              {/* pager */}
              <div className="mt-10 flex items-center justify-between gap-4 border-t border-ink-700 pt-6">
                {prev ? (
                  <Button variant="outline" onClick={() => setActiveId(prev.id)}>
                    <ChevronLeft className="h-4 w-4" />
                    <span className="max-w-[180px] truncate">{prev.title}</span>
                  </Button>
                ) : (
                  <span />
                )}
                {next ? (
                  <Button variant="default" onClick={() => setActiveId(next.id)}>
                    <span className="max-w-[180px] truncate">{next.title}</span>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <WorkbookProgressNote slug={slug} chapterCount={book.chapters.length} />
                )}
              </div>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}

function WorkbookProgressNote({ slug, chapterCount }: { slug: string; chapterCount: number }) {
  if (slug !== "companion-workbook") return null;
  return (
    <div className="text-right">
      <p className="text-xs text-ink-400">Track your labs:</p>
      <WorkbookProgress chapterCount={chapterCount} />
    </div>
  );
}

function WorkbookProgress({ chapterCount }: { chapterCount: number }) {
  const [done, setDone] = useState(0);
  useEffect(() => {
    const update = () => {
      let count = 0;
      for (let i = 0; i < localStorage.length; i++) {
        if (localStorage.key(i)?.startsWith("sent-check:")) count++;
      }
      setDone(count);
    };
    update();
    window.addEventListener("storage", update);
    const timer = setInterval(update, 2000);
    return () => {
      window.removeEventListener("storage", update);
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="mt-1 flex items-center gap-3">
      <Progress value={(done / Math.max(chapterCount * 4, 1)) * 100} className="w-40" />
      <span className="text-xs text-ink-300">{done} checklist items done</span>
    </div>
  );
}
