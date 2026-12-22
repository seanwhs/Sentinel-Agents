import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Library as LibraryIcon, Upload, Trash2, Download, UploadCloud, ExternalLink,
  BookOpen, FileText, Image as ImageIcon, Film, ScrollText, Link2, FileDown, Search as SearchIcon,
} from "lucide-react";
import { loadManifest } from "@/lib/content";
import type { ManifestItem } from "@/lib/types";
import {
  allItems, putItem, deleteItem, getBlob, saveImportedManifest, loadImportedManifest,
  type LibraryItemRecord,
} from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { MarkdownView } from "@/components/MarkdownView";
import { cn } from "@/lib/utils";

type Entry = ManifestItem | (LibraryItemRecord & { seeded?: false });

function isUserItem(e: Entry): e is LibraryItemRecord {
  return "hasBlob" in e;
}

const TYPE_META: Record<string, { label: string; icon: React.ReactNode; accent: string }> = {
  book: { label: "Books", icon: <BookOpen className="h-4 w-4" />, accent: "text-cyan-glow" },
  pdf: { label: "PDFs", icon: <FileDown className="h-4 w-4" />, accent: "text-red-300" },
  tutorial: { label: "Tutorials", icon: <FileText className="h-4 w-4" />, accent: "text-teal-bright" },
  comic: { label: "Comics", icon: <ImageIcon className="h-4 w-4" />, accent: "text-signal-orange" },
  video: { label: "Videos", icon: <Film className="h-4 w-4" />, accent: "text-purple-300" },
  story: { label: "Stories", icon: <ScrollText className="h-4 w-4" />, accent: "text-emerald-300" },
  doc: { label: "Docs", icon: <FileText className="h-4 w-4" />, accent: "text-ink-200" },
  link: { label: "Links", icon: <Link2 className="h-4 w-4" />, accent: "text-blue-300" },
};

const UPLOAD_CATEGORIES = [
  { value: "book", label: "Book (docx / pdf)" },
  { value: "doc", label: "Doc (md / txt / json)" },
  { value: "comic", label: "Comic / image (png / jpg / webp)" },
  { value: "video", label: "Video (mp4 / webm)" },
  { value: "story", label: "Story (text)" },
  { value: "link", label: "Link (external URL)" },
] as const;

export default function LibraryPage() {
  const [manifest, setManifest] = useState<ManifestItem[]>([]);
  const [userItems, setUserItems] = useState<LibraryItemRecord[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("doc");
  const [linkUrl, setLinkUrl] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ title: string; content: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    const [m, items] = await Promise.all([loadManifest(), allItems()]);
    setManifest(m.items);
    const imported = loadImportedManifest();
    // merge: IndexedDB records + imported manifest entries (metadata-only)
    const byId = new Map(items.map((i) => [i.id, i]));
    for (const imp of imported) if (!byId.has(imp.id)) byId.set(imp.id, imp);
    setUserItems([...byId.values()]);
  }, []);

  useEffect(() => {
    refresh().catch((e) => setNotice(`Failed to load library: ${String(e)}`));
  }, [refresh]);

  const entries: Entry[] = useMemo(
    () => [...manifest.map((i) => ({ ...i, seeded: true })), ...userItems],
    [manifest, userItems],
  );

  const visible = useMemo(() => {
    let out = entries;
    if (filter !== "all") out = out.filter((e) => e.type === filter);
    if (query.trim()) {
      const q = query.toLowerCase();
      out = out.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.tags.join(" ").toLowerCase().includes(q),
      );
    }
    return out;
  }, [entries, filter, query]);

  const uploadFiles = useCallback(
    async (files: FileList | File[]) => {
      let added = 0;
      for (const file of Array.from(files)) {
        try {
          const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
          const isText = ["md", "txt", "json", "csv"].includes(ext);
          const isImage = ["png", "jpg", "jpeg", "webp", "gif"].includes(ext);
          const isVideo = ["mp4", "webm", "mov"].includes(ext);
          const isDoc = ["docx", "pdf"].includes(ext);
          let type: LibraryItemRecord["type"] = "doc";
          if (category === "comic" && isImage) type = "comic";
          else if (category === "video" && (isVideo || true)) type = "video";
          else if (category === "book" && isDoc) type = "book";
          else if (category === "story" && isText) type = "story";
          else if (category === "doc") type = "doc";
          else type = (category as LibraryItemRecord["type"]) ?? "doc";

          let text: string | undefined;
          if (isText) text = await file.text();

          const record: LibraryItemRecord = {
            id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            type,
            title: file.name.replace(/\.[^.]+$/, ""),
            description: `Uploaded ${type} · ${(file.size / 1024).toFixed(0)} KB · sample/user content`,
            category: category,
            tags: [type, "uploaded"],
            addedAt: new Date().toISOString(),
            mime: file.type || undefined,
            size: file.size,
            hasBlob: !isText,
            text,
            fileName: file.name,
          };
          await putItem(record, isText ? undefined : file);
          added++;
        } catch (e) {
          setNotice(`Could not store ${file.name}: ${String(e)}`);
        }
      }
      if (added) {
        setNotice(`Added ${added} item${added > 1 ? "s" : ""} to your local library (IndexedDB).`);
        refresh();
      }
    },
    [category, refresh],
  );

  const addLink = useCallback(async () => {
    const url = linkUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      setNotice("Enter a valid http(s) URL, e.g. a YouTube walkthrough.");
      return;
    }
    await putItem({
      id: `usr-${Date.now()}`,
      type: "link",
      title: url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60),
      description: "External link added from the uploader",
      category: "link",
      tags: ["link", "uploaded"],
      addedAt: new Date().toISOString(),
      hasBlob: false,
      url,
    });
    setLinkUrl("");
    setNotice("Link added to your local library.");
    refresh();
  }, [linkUrl, refresh]);

  const remove = useCallback(
    async (id: string) => {
      await deleteItem(id);
      const imported = loadImportedManifest().filter((i) => i.id !== id);
      saveImportedManifest(imported);
      refresh();
    },
    [refresh],
  );

  const openItem = useCallback(async (e: Entry) => {
    if (isUserItem(e)) {
      if (e.type === "link" && e.url) {
        window.open(e.url, "_blank", "noreferrer");
        return;
      }
      if (e.hasBlob) {
        const blob = await getBlob(e.id);
        if (blob) {
          const url = URL.createObjectURL(blob);
          window.open(url, "_blank", "noreferrer");
          setTimeout(() => URL.revokeObjectURL(url), 60_000);
        }
        return;
      }
      if (e.text !== undefined) {
        setViewer({ title: e.title, content: e.text });
      }
      return;
    }
    // seeded items
    if (e.type === "pdf" && e.src) {
      window.open(new URL(e.src, document.baseURI).href, "_blank", "noreferrer");
      return;
    }
    if (e.href) {
      navigate(e.href);
      return;
    }
    if (e.src) {
      const ext = e.src.split(".").pop() ?? "";
      if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
        window.open(new URL(e.src, document.baseURI).href, "_blank", "noreferrer");
        return;
      }
      if (ext === "mp4") {
        setViewer({ title: e.title, content: `:::video ${e.src}` });
        return;
      }
      if (["md", "txt", "json"].includes(ext)) {
        const res = await fetch(new URL(e.src, document.baseURI).href);
        setViewer({ title: e.title, content: await res.text() });
        return;
      }
    }
  }, []);

  const exportManifest = useCallback(() => {
    const data = {
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      note: "Sentinel Agents library manifest. Seeded entries reference public/content; user entries with `inlineText` carry full content. Binary uploads live in IndexedDB — save them under website/public/content/uploads/ to commit them to the repo, then set src accordingly.",
      seeded: manifest,
      user: userItems.map((u) => ({
        id: u.id,
        type: u.type,
        title: u.title,
        description: u.description,
        category: u.category,
        tags: u.tags,
        addedAt: u.addedAt,
        fileName: u.fileName,
        size: u.size,
        url: u.url,
        inlineText: u.text,
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "sentinel-library-manifest.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }, [manifest, userItems]);

  const importManifest = useCallback(
    async (file: File) => {
      try {
        const data = JSON.parse(await file.text());
        const items: LibraryItemRecord[] = (data.user ?? []).map((u: Record<string, unknown>) => ({
          id: String(u.id),
          type: u.type as LibraryItemRecord["type"],
          title: String(u.title),
          description: String(u.description),
          category: String(u.category),
          tags: (u.tags as string[]) ?? [],
          addedAt: String(u.addedAt ?? new Date().toISOString()),
          hasBlob: false, // binaries are not in the manifest; note points to uploads/
          text: u.inlineText as string | undefined,
          url: u.url as string | undefined,
          fileName: u.fileName as string | undefined,
          size: u.size as number | undefined,
        }));
        saveImportedManifest([...loadImportedManifest().filter((o) => !items.some((n) => n.id === o.id)), ...items]);
        setNotice(`Imported ${items.length} manifest entries (text content restored; binary entries reference the repo's uploads folder).`);
        refresh();
      } catch (e) {
        setNotice(`Import failed: ${String(e)}`);
      }
    },
    [refresh],
  );

  const types = Object.keys(TYPE_META);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="cyan" className="mb-3">
            <LibraryIcon className="mr-1.5 h-3.5 w-3.5" /> seeded + your content, stored locally
          </Badge>
          <h1 className="text-3xl font-bold text-white">Library & Content Uploader</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-300">
            The seeded curriculum lives here alongside anything you upload: books (docx/pdf),
            docs (md/txt), comics (images), videos (mp4/links), and stories. Uploads persist in
            your browser's IndexedDB; export the JSON manifest to commit changes back to the repo.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportManifest}>
            <Download className="h-4 w-4" /> Export manifest
          </Button>
          <Button variant="outline" onClick={() => fileRef.current?.click()}>
            <UploadCloud className="h-4 w-4" /> Import manifest
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importManifest(f);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {notice && (
        <div className="mb-5 rounded-lg border border-teal-accent/60 bg-teal-accent/10 px-4 py-3 text-sm text-teal-bright">
          {notice}
        </div>
      )}

      {/* uploader */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-white">
            <Upload className="h-5 w-5 text-cyan-glow" /> Upload content
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            <div className="space-y-3">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {UPLOAD_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
              <div className="flex gap-2">
                <Input
                  placeholder="https://… video/link URL"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                />
                <Button variant="outline" onClick={addLink} className="shrink-0">
                  Add link
                </Button>
              </div>
              <p className="text-xs leading-5 text-ink-400">
                Files never leave your browser — they are stored in IndexedDB as Blobs. Use
                “Export manifest” to produce the JSON you can commit under{" "}
                <span className="font-mono text-cyan-glow">public/content/</span>.
              </p>
            </div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex min-h-[160px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                dragging ? "border-cyan-glow bg-cyan-glow/10" : "border-ink-500 bg-ink-900/50 hover:border-teal-bright/60",
              )}
              onClick={() => fileRef.current?.click()}
            >
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) uploadFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <UploadCloud className={cn("h-8 w-8", dragging ? "text-cyan-glow" : "text-ink-400")} />
              <p className="mt-2 text-sm font-medium text-ink-100">
                Drag & drop files here, or click to browse
              </p>
              <p className="mt-1 text-xs text-ink-400">
                .docx · .pdf · .md · .txt · .json · .png · .jpg · .mp4 · .webm
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* filters */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs
          tabs={[{ id: "all", label: `All (${entries.length})` }, ...types.filter((t) => entries.some((e) => e.type === t)).map((t) => ({ id: t, label: `${TYPE_META[t].label} (${entries.filter((e) => e.type === t).length})` }))]}
          active={filter}
          onChange={setFilter}
        />
        <div className="relative ml-auto w-full max-w-xs">
          <SearchIcon className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <Input placeholder="Filter by title, tag, description…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
      </div>

      {/* grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((e) => {
          const meta = TYPE_META[e.type] ?? TYPE_META.doc;
          const user = isUserItem(e);
          return (
            <Card key={e.id} className="group flex flex-col">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg bg-ink-700", meta.accent)}>
                    {meta.icon}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {user ? <Badge variant="warn">yours</Badge> : <Badge variant="cyan">seeded</Badge>}
                    {user && (
                      <button
                        onClick={() => remove(e.id)}
                        className="rounded p-1 text-ink-400 hover:bg-signal-red/20 hover:text-red-300"
                        title="Remove from library"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
                <CardTitle className="pt-2 text-base leading-snug text-white">{e.title}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between">
                <p className="text-sm leading-6 text-ink-300">{e.description}</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {e.tags.slice(0, 3).map((t) => (
                    <Badge key={t} variant="outline">{t}</Badge>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => openItem(e)}
                >
                  {e.type === "link" ? <ExternalLink className="h-3.5 w-3.5" /> : <BookOpen className="h-3.5 w-3.5" />}
                  Open{user && e.hasBlob ? " (local file)" : ""}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
      {visible.length === 0 && (
        <p className="py-16 text-center text-ink-300">
          No items match this filter. Upload something, or clear the search box.
        </p>
      )}

      {/* viewer modal */}
      {viewer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/85 p-4" onClick={() => setViewer(null)}>
          <div
            className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-ink-600 bg-ink-900"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-ink-700 px-5 py-3">
              <p className="font-semibold text-white">{viewer.title}</p>
              <Button variant="ghost" size="sm" onClick={() => setViewer(null)}>Close</Button>
            </div>
            <div className="thin-scroll overflow-y-auto px-6 py-4">
              {viewer.content.startsWith(":::video ") ? (
                <video controls className="mx-auto max-w-full rounded-xl" src={new URL(viewer.content.slice(8), document.baseURI).href} />
              ) : (
                <MarkdownView markdown={viewer.content} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
