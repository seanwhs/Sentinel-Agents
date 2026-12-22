/** Shared content types for the seeded curriculum (mirrors the book generator's
 * block schema) and the library manifest. */

export type Block =
  | { t: "p"; x: string }
  | { t: "h2"; x: string }
  | { t: "h3"; x: string }
  | { t: "code"; lang: string; x: string; caption?: string }
  | { t: "callout"; kind: "note" | "tip" | "warn" | "case"; title: string; x: string | string[] }
  | { t: "list"; items: string[]; ordered?: boolean }
  | { t: "table"; caption?: string; headers: string[]; rows: string[][]; widths?: number[] }
  | { t: "ws"; caption: string; headers: string[]; rows: string[][]; widths?: number[] }
  | { t: "checklist"; items: string[] }
  | { t: "img"; src: string; caption: string }
  | { t: "fourq"; subject: string; what: string; why: string; when: string; how: string }
  | { t: "key"; points: string[] }
  | { t: "quote"; x: string; source?: string };

export interface Chapter {
  num: number;
  id: string;
  title: string;
  tagline?: string;
  label?: string;
  blocks: Block[];
}

export interface Book {
  slug: string;
  title: string;
  subtitle: string;
  author: string;
  badge: string;
  chapters: Chapter[];
}

export type ManifestType =
  | "book"
  | "pdf"
  | "tutorial"
  | "comic"
  | "video"
  | "story"
  | "doc"
  | "link";

export interface ManifestItem {
  id: string;
  type: ManifestType;
  title: string;
  description: string;
  category: string;
  tags: string[];
  src?: string;        // base-relative path (public content) or blob-backed key
  href?: string;       // internal route for interactive items
  addedAt?: string;
  seeded?: boolean;
}

export interface Manifest {
  version: string;
  series: string;
  items: ManifestItem[];
}

export interface StoryDoc {
  id: string;
  title: string;
  setting: string;
  body: { heading: string; text: string }[];
  lessons: string[];
  relatedChapter: string;
}
