/** Lightweight client-side search across books, workbook, tutorials, stories,
 * and library metadata. Built lazily after content loads; scored by field. */
import { loadBook, loadManifest, loadTutorial, TUTORIAL_FILES } from "./content";
import type { Block, Book, ManifestItem } from "./types";

export interface SearchDoc {
  id: string;
  kind: "book" | "workbook" | "tutorial" | "story" | "library";
  title: string;
  subtitle: string;
  body: string;
  route: string;
}

export interface SearchHit extends SearchDoc {
  score: number;
}

function blockText(blocks: Block[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    switch (b.t) {
      case "p":
      case "h2":
      case "h3":
      case "quote":
        parts.push(b.x);
        break;
      case "code":
        parts.push(b.caption ?? "", b.x);
        break;
      case "callout":
        parts.push(b.title, ...(Array.isArray(b.x) ? b.x : [b.x]));
        break;
      case "list":
        parts.push(...b.items);
        break;
      case "key":
        parts.push(...b.points);
        break;
      case "checklist":
        parts.push(...b.items);
        break;
      case "table":
      case "ws":
        parts.push(b.caption ?? "", ...b.headers, ...b.rows.flat());
        break;
      case "fourq":
        parts.push(b.subject, b.what, b.why, b.when, b.how);
        break;
      case "img":
        parts.push(b.caption);
        break;
    }
  }
  return parts.join(" ");
}

function stripMd(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~|-]/g, " ");
}

let indexPromise: Promise<SearchDoc[]> | null = null;

async function buildIndex(): Promise<SearchDoc[]> {
  const docs: SearchDoc[] = [];
  const bookJobs: Promise<void>[] = [];

  const addBook = async (slug: string, kind: "book" | "workbook", route: string) => {
    const book: Book = await loadBook(slug);
    for (const ch of book.chapters) {
      docs.push({
        id: `${slug}:${ch.id}`,
        kind,
        title: `${ch.label ? `${ch.label} ${ch.num}: ` : ""}${ch.title}`,
        subtitle: book.title,
        body: blockText(ch.blocks),
        route,
      });
    }
  };

  bookJobs.push(addBook("main-book", "book", "/books/main"));
  bookJobs.push(addBook("companion-workbook", "workbook", "/books/workbook"));

  for (const t of TUTORIAL_FILES) {
    bookJobs.push(
      loadTutorial(t.slug).then((md) => {
        docs.push({
          id: `tut:${t.slug}`,
          kind: "tutorial",
          title: t.title,
          subtitle: "sentinel-ops engineering tutorials",
          body: stripMd(md),
          route: `/tutorials/${t.slug}`,
        });
      }),
    );
  }

  const manifest = await loadManifest();
  for (const item of manifest.items) {
    if (item.type === "story" && item.src) {
      bookJobs.push(
        fetch(new URL(item.src, document.baseURI).href)
          .then((r) => r.json())
          .then((story: { title: string; setting: string; body: { heading: string; text: string }[]; lessons: string[] }) => {
            docs.push({
              id: `story:${item.id}`,
              kind: "story",
              title: story.title,
              subtitle: story.setting,
              body: story.body.map((b) => `${b.heading} ${b.text}`).join(" ") + " " + story.lessons.join(" "),
              route: `/library`,
            });
          })
          .catch(() => undefined),
      );
    } else {
      docs.push({
        id: `lib:${item.id}`,
        kind: "library",
        title: item.title,
        subtitle: item.category,
        body: `${item.description} ${item.tags.join(" ")}`,
        route: `/library`,
      });
    }
  }

  await Promise.allSettled(bookJobs);
  return docs;
}

export function getSearchIndex(): Promise<SearchDoc[]> {
  if (!indexPromise) indexPromise = buildIndex();
  return indexPromise;
}

function scoreDoc(doc: SearchDoc, query: string): number {
  const q = query.toLowerCase();
  if (!q) return 0;
  const terms = q.split(/\s+/).filter(Boolean);
  const title = doc.title.toLowerCase();
  const subtitle = doc.subtitle.toLowerCase();
  const body = doc.body.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 40;
    if (subtitle.includes(term)) score += 10;
    const occurrences = body.split(term).length - 1;
    if (occurrences > 0) score += Math.min(occurrences, 8) * 3;
  }
  return score;
}

export async function search(query: string, limit = 12): Promise<SearchHit[]> {
  const docs = await getSearchIndex();
  return docs
    .map((d) => ({ ...d, score: scoreDoc(d, query) }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function manifestByType(items: ManifestItem[]): Record<string, ManifestItem[]> {
  const out: Record<string, ManifestItem[]> = {};
  for (const item of items) {
    (out[item.type] ??= []).push(item);
  }
  return out;
}
