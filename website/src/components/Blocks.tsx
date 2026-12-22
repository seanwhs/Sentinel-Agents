import * as React from "react";
import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Info, Lightbulb, Quote } from "lucide-react";
import { contentUrl, cn } from "@/lib/utils";
import type { Block } from "@/lib/types";

/** Renders inline markup from the book source: **bold** and `mono`. */
function inline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-white">
          {tok.slice(2, -2)}
        </strong>,
      );
    } else {
      parts.push(
        <code key={key++} className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[0.85em] text-cyan-glow">
          {tok.slice(1, -1)}
        </code>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function figureSrc(src: string): string {
  if (src.startsWith("cartoon:")) return contentUrl(`content/comics/cartoon-${src.slice(8)}.png`);
  return contentUrl(`content/comics/${src}.png`);
}

const CALLOUT_STYLE = {
  note: { bg: "bg-teal-accent/10", border: "border-l-teal-bright", icon: <Info className="h-5 w-5 text-teal-bright" />, label: "text-teal-bright" },
  tip: { bg: "bg-signal-green/10", border: "border-l-emerald-400", icon: <Lightbulb className="h-5 w-5 text-emerald-300" />, label: "text-emerald-300" },
  warn: { bg: "bg-signal-orange/10", border: "border-l-signal-orange", icon: <AlertTriangle className="h-5 w-5 text-signal-orange" />, label: "text-signal-orange" },
  case: { bg: "bg-[#6b5fa8]/10", border: "border-l-[#8b7fd0]", icon: <Quote className="h-5 w-5 text-[#b0a6e8]" />, label: "text-[#b0a6e8]" },
} as const;

export function BlockView({ block, onCheckbox }: { block: Block; onCheckbox?: (index: number, checked: boolean) => void; }) {
  switch (block.t) {
    case "p":
      return <p className="my-4 leading-7 text-ink-100/90">{inline(block.x)}</p>;

    case "h2":
      return (
        <h3 id={slugify(block.x)} className="mb-3 mt-10 scroll-mt-24 text-xl font-bold text-cyan-glow">
          {block.x}
        </h3>
      );

    case "h3":
      return (
        <h4 id={slugify(block.x)} className="mb-2 mt-7 scroll-mt-24 text-lg font-bold text-white">
          {block.x}
        </h4>
      );

    case "code":
      return (
        <figure className="my-6 overflow-hidden rounded-xl border border-ink-600">
          <div className="flex items-center justify-between bg-teal-accent px-4 py-1.5">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
              {block.lang}
            </span>
          </div>
          <div className="thin-scroll overflow-x-auto bg-[#0d141c]">
            <pre className="min-w-max px-4 py-3 font-mono text-[13px] leading-relaxed text-[#d5dee7]">
              {highlightCode(block.lang, block.x)}
            </pre>
          </div>
          {block.caption && (
            <figcaption className="border-t border-ink-600 bg-ink-800 px-4 py-2 text-xs italic text-ink-300">
              {inline(block.caption)}
            </figcaption>
          )}
        </figure>
      );

    case "callout": {
      const s = CALLOUT_STYLE[block.kind] ?? CALLOUT_STYLE.note;
      const paras = Array.isArray(block.x) ? block.x : [block.x];
      return (
        <aside className={cn("my-6 rounded-xl border border-ink-600 border-l-4 bg-ink-800/60 p-5", s.border, s.bg)}>
          <p className={cn("flex items-center gap-2 text-sm font-bold uppercase tracking-wide", s.label)}>
            {s.icon}
            {block.kind === "case" ? "Field note" : block.kind} — {block.title}
          </p>
          {paras.map((t, i) => (
            <p key={i} className="mt-2 leading-7 text-ink-100/90">
              {inline(t)}
            </p>
          ))}
        </aside>
      );
    }

    case "fourq":
      return (
        <div className="my-6 overflow-hidden rounded-xl border border-teal-accent/60">
          <div className="bg-teal-accent px-5 py-3">
            <p className="text-sm font-bold uppercase tracking-wider text-white">
              The Four-Question Framework: {block.subject}
            </p>
          </div>
          <div className="divide-y divide-ink-600 bg-ink-800/60">
            {[
              ["What it is", block.what],
              ["Why it matters", block.why],
              ["When to use it", block.when],
              ["How it works", block.how],
            ].map(([q, a]) => (
              <div key={q} className="grid gap-2 p-4 sm:grid-cols-[160px_1fr]">
                <p className="text-xs font-bold uppercase tracking-wide text-cyan-glow">{q}</p>
                <p className="text-sm leading-7 text-ink-100/90">{inline(a)}</p>
              </div>
            ))}
          </div>
        </div>
      );

    case "key":
      return (
        <div className="my-8 overflow-hidden rounded-xl border border-ink-600">
          <div className="bg-ink-800 px-5 py-3">
            <p className="text-sm font-bold uppercase tracking-wider text-white">Key Concepts — lock these in</p>
          </div>
          <ul className="space-y-2 bg-ink-100/5 p-5">
            {block.points.map((pt, i) => (
              <li key={i} className="flex gap-2.5 text-sm leading-7 text-ink-100/90">
                <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-glow" />
                <span>{inline(pt)}</span>
              </li>
            ))}
          </ul>
        </div>
      );

    case "list":
      return block.ordered ? (
        <ol className="my-4 list-decimal space-y-2 pl-6 leading-7 text-ink-100/90">
          {block.items.map((it, i) => (
            <li key={i}>{inline(it)}</li>
          ))}
        </ol>
      ) : (
        <ul className="my-4 space-y-2 pl-1 leading-7 text-ink-100/90">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-bright" />
              <span>{inline(it)}</span>
            </li>
          ))}
        </ul>
      );

    case "checklist":
      return (
        <div className="my-5 rounded-xl border border-ink-600 bg-ink-800/50 p-4">
          {block.items.map((it, i) => (
            <ChecklistItem key={i} index={i} text={it} onCheckbox={onCheckbox} />
          ))}
        </div>
      );

    case "table":
    case "ws":
      return (
        <figure className="my-6">
          {block.caption && (
            <figcaption className="mb-2 text-sm font-semibold text-white">{inline(block.caption)}</figcaption>
          )}
          <div className="thin-scroll overflow-x-auto rounded-xl border border-ink-600">
            <table className="w-full min-w-max border-collapse text-sm">
              <thead>
                <tr className="bg-teal-accent text-left">
                  {block.headers.map((h, i) => (
                    <th
                      key={i}
                      className="border-b border-ink-600 px-4 py-2.5 font-semibold text-white"
                      style={block.widths ? { width: `${block.widths[i]}%` } : undefined}
                    >
                      {inline(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, ri) => (
                  <tr key={ri} className={cn(ri % 2 === 0 ? "bg-ink-800/40" : "bg-ink-800/70")}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="border-b border-ink-700 px-4 py-2.5 align-top text-ink-100/90">
                        {cell === "" ? (
                          <span className="block h-6" data-worksheet-cell />
                        ) : (
                          inline(cell)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {block.t === "ws" && (
            <p className="mt-2 text-xs italic text-ink-400">
              Worksheet — the empty ruled cells are yours to fill. Worked answers live in the Answer Keys and in the printed workbook.
            </p>
          )}
        </figure>
      );

    case "img":
      return (
        <figure className="my-7">
          <img
            src={figureSrc(block.src)}
            alt={block.caption}
            loading="lazy"
            className="mx-auto max-w-full rounded-xl border border-ink-600 shadow-lg"
          />
          <figcaption className="mt-2 text-center text-xs italic text-ink-300">{inline(block.caption)}</figcaption>
        </figure>
      );

    case "quote":
      return (
        <blockquote className="my-6 border-y border-cyan-glow/30 px-6 py-4 text-center">
          <p className="text-lg italic leading-8 text-ink-100">“{block.x}”</p>
          {block.source && <p className="mt-2 text-sm text-ink-300">— {block.source}</p>}
        </blockquote>
      );

    default:
      return null;
  }
}

function ChecklistItem({ index, text, onCheckbox }: { index: number; text: string; onCheckbox?: (i: number, c: boolean) => void }) {
  const storageKey = useMemo(() => `sent-check:${slugify(text).slice(0, 80)}`, [text]);
  const [checked, setChecked] = React.useState(false);

  React.useEffect(() => {
    setChecked(localStorage.getItem(storageKey) === "1");
  }, [storageKey]);

  const toggle = () => {
    const next = !checked;
    setChecked(next);
    localStorage.setItem(storageKey, next ? "1" : "0");
    onCheckbox?.(index, next);
  };

  return (
    <label className="flex cursor-pointer items-start gap-3 py-1.5">
      <button
        type="button"
        onClick={toggle}
        aria-checked={checked}
        role="checkbox"
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors",
          checked ? "border-cyan-glow bg-cyan-glow/20" : "border-ink-400 bg-transparent hover:border-cyan-glow/50",
        )}
      >
        {checked && <CheckCircle2 className="h-4 w-4 text-cyan-glow" />}
      </button>
      <span className={cn("text-sm leading-6", checked ? "text-ink-300 line-through" : "text-ink-100/90")}>
        {inline(text)}
      </span>
    </label>
  );
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Minimal tokenizer for display: comments, strings, numbers, keywords. */
const KEYWORDS =
  /\b(def|class|return|if|elif|else|for|while|in|not|and|or|import|from|as|with|try|except|finally|raise|lambda|None|True|False|yield|async|await|pass|break|continue|global|assert|const|let|var|function|export|interface|type|new|this|typeof|instanceof|enum|extends|implements|public|private|readonly|FROM|SELECT|WHERE|INSERT|UPDATE|DELETE|JOIN|echo|fi|then|do|done|case|esac)\b/g;

export function highlightCode(lang: string, code: string): React.ReactNode[] {
  const lines = code.split("\n");
  const out: React.ReactNode[] = [];
  lines.forEach((line, li) => {
    const nodes: React.ReactNode[] = [];
    let rest = line;
    let key = 0;
    // tokenize comments first
    const commentIdx = findComment(lang, rest);
    let commentNode: React.ReactNode = null;
    if (commentIdx >= 0) {
      commentNode = (
        <span key={`c${key++}`} className="hljs-comment">
          {rest.slice(commentIdx)}
        </span>
      );
      rest = rest.slice(0, commentIdx);
    }
    // strings
    const parts = rest.split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/g);
    parts.forEach((part) => {
      if (/^["']/.test(part)) {
        nodes.push(
          <span key={`s${key++}`} className="hljs-string">
            {part}
          </span>,
        );
      } else {
        // keywords + numbers within plain segments
        let lastIndex = 0;
        let kmatch: RegExpExecArray | null;
        KEYWORDS.lastIndex = 0;
        while ((kmatch = KEYWORDS.exec(part)) !== null) {
          if (kmatch.index > lastIndex) nodes.push(part.slice(lastIndex, kmatch.index));
          nodes.push(
            <span key={`k${key++}`} className="hljs-keyword">
              {kmatch[0]}
            </span>,
          );
          lastIndex = kmatch.index + kmatch[0].length;
        }
        if (lastIndex < part.length) nodes.push(part.slice(lastIndex));
      }
    });
    if (commentNode) nodes.push(commentNode);
    out.push(
      <div key={li}>
        {nodes.length ? nodes : line.length ? " " : ""}
      </div>,
    );
  });
  return out;
}

function findComment(lang: string, line: string): number {
  const markers = ["bash", "sh", "shell", "text", "yaml", "yml", "make", "makefile"].includes(lang.toLowerCase())
    ? ["#"]
    : ["#"];
  let best = -1;
  for (const mchar of markers) {
    // find first non-string occurrence (approximate: skip if inside quotes)
    let inStr: string | null = null;
    for (let i = 0; i < line.length - 1; i++) {
      const ch = line[i];
      if (inStr) {
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        continue;
      }
      if (ch === mchar) return i;
    }
  }
  return best;
}
