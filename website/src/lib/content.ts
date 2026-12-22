/** Base-aware content loading with in-memory caching. Every fetch goes through
 * contentUrl(), so the site works under any deploy base path. */
import { contentUrl } from "./utils";
import type { Book, Manifest, StoryDoc } from "./types";

const cache = new Map<string, Promise<unknown>>();

async function cachedJson<T>(path: string): Promise<T> {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(contentUrl(path))
        .then((r) => {
          if (!r.ok) throw new Error(`failed to load ${path}: ${r.status}`);
          return r.json() as Promise<T>;
        })
        .catch((e) => {
          cache.delete(path);
          throw e;
        }),
    );
  }
  return cache.get(path) as Promise<T>;
}

async function cachedText(path: string): Promise<string> {
  if (!cache.has(path)) {
    cache.set(
      path,
      fetch(contentUrl(path))
        .then((r) => {
          if (!r.ok) throw new Error(`failed to load ${path}: ${r.status}`);
          return r.text();
        })
        .catch((e) => {
          cache.delete(path);
          throw e;
        }),
    );
  }
  return cache.get(path) as Promise<string>;
}

export function loadManifest(): Promise<Manifest> {
  return cachedJson<Manifest>("content/manifest.json");
}

export function loadBook(slug: string): Promise<Book> {
  return cachedJson<Book>(`content/books/${slug}.json`);
}

export const TUTORIAL_FILES = [
  { slug: "part-00-introduction", title: "Part 0 — Introduction & Architecture" },
  { slug: "part-01-project-scaffolding-and-tooling", title: "Part 1 — Scaffolding & Tooling" },
  { slug: "part-02-schemas-and-telemetry", title: "Part 2 — Schemas & Telemetry" },
  { slug: "part-03-detection-engine", title: "Part 3 — Detection Engine" },
  { slug: "part-04-agent-core", title: "Part 4 — The Agent Core" },
  { slug: "part-05-response-playbooks", title: "Part 5 — Response Playbooks" },
  { slug: "part-06-fastapi-service", title: "Part 6 — The FastAPI Service" },
  { slug: "part-07-guardrails-and-safety", title: "Part 7 — Guardrails & Safety" },
  { slug: "part-08-docker-and-capstone", title: "Part 8 — Docker, Twin & Capstone" },
] as const;

export function loadTutorial(slug: string): Promise<string> {
  return cachedText(`content/tutorials/${slug}.md`);
}

export function loadStory(id: string): Promise<StoryDoc> {
  return cachedJson<StoryDoc>(`content/stories/${id}.json`);
}
