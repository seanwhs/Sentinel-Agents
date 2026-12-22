/** Minimal IndexedDB wrapper for the Library: two stores — "items" (metadata)
 * and "blobs" (binary files). No external dependency, promise-based. */

const DB_NAME = "sentinel-agents-library";
const DB_VERSION = 1;
const STORE_ITEMS = "items";
const STORE_BLOBS = "blobs";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ITEMS)) db.createObjectStore(STORE_ITEMS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function withStore<T>(
  store: string,
  mode: IDBTransactionMode,
  // IDBRequest<T> is invariant in T under strict TS; `any` here is scoped to
  // this 10-line helper and every caller keeps its concrete result type.
  fn: (s: IDBObjectStore) => IDBRequest<any> | void,
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const s = tx.objectStore(store);
    let request: IDBRequest<unknown> | void = fn(s);
    if (request) {
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    }
    tx.oncomplete = () => resolve(request ? (request.result as T) : undefined);
    tx.onerror = () => reject(tx.error);
  });
}

export interface LibraryItemRecord {
  id: string;
  type: "book" | "doc" | "comic" | "video" | "story" | "link";
  title: string;
  description: string;
  category: string;
  tags: string[];
  addedAt: string;
  mime?: string;
  size?: number;
  hasBlob: boolean;
  /** inline text content for text-type items (doc/story), so exports are portable */
  text?: string;
  /** external URL for link items */
  url?: string;
  /** original file name for binary items (guides the repo-commit path) */
  fileName?: string;
}

export async function putItem(item: LibraryItemRecord, blob?: Blob): Promise<void> {
  await withStore<void>(STORE_ITEMS, "readwrite", (s) => s.put(item));
  if (blob) await withStore<void>(STORE_BLOBS, "readwrite", (s) => s.put(blob, item.id));
}

export async function deleteItem(id: string): Promise<void> {
  await withStore<void>(STORE_ITEMS, "readwrite", (s) => s.delete(id));
  await withStore<void>(STORE_BLOBS, "readwrite", (s) => s.delete(id));
}

export async function allItems(): Promise<LibraryItemRecord[]> {
  const out = await withStore<LibraryItemRecord[]>(STORE_ITEMS, "readonly", (s) => s.getAll());
  return out ?? [];
}

export async function getBlob(id: string): Promise<Blob | undefined> {
  return withStore<Blob>(STORE_BLOBS, "readonly", (s) => s.get(id));
}

const LIB_KEY = "sentinel-agents-imported";

export function saveImportedManifest(items: LibraryItemRecord[]): void {
  localStorage.setItem(LIB_KEY, JSON.stringify(items));
}

export function loadImportedManifest(): LibraryItemRecord[] {
  try {
    const raw = localStorage.getItem(LIB_KEY);
    return raw ? (JSON.parse(raw) as LibraryItemRecord[]) : [];
  } catch {
    return [];
  }
}
