import { memo, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { cn } from "@/lib/utils";

/** Tutorial reader: GFM markdown with syntax-highlighted code fences. */
export const MarkdownView = memo(function MarkdownView({ markdown, className }: { markdown: string; className?: string }) {
  // re-highlight injects classes into generated HTML; scoped styles live in index.css
  return (
    <div className={cn("tutorial-markdown", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          h1: (p) => <h1 className="mb-4 mt-8 text-3xl font-bold text-white" {...p} />,
          h2: (p) => <h2 className="mb-3 mt-10 border-b border-ink-700 pb-2 text-2xl font-bold text-cyan-glow" {...p} />,
          h3: (p) => <h3 className="mb-2 mt-7 text-xl font-bold text-white" {...p} />,
          p: (p) => <p className="my-4 leading-7 text-ink-100/90" {...p} />,
          a: (p) => <a className="text-cyan-glow underline-offset-4 hover:underline" {...p} />,
          ul: (p) => <ul className="my-4 list-disc space-y-1.5 pl-6 leading-7 marker:text-teal-bright" {...p} />,
          ol: (p) => <ol className="my-4 list-decimal space-y-1.5 pl-6 leading-7 marker:text-teal-bright" {...p} />,
          li: (p) => <li className="text-ink-100/90" {...p} />,
          blockquote: (p) => (
            <blockquote className="my-5 rounded-r-lg border-l-4 border-teal-bright bg-teal-accent/10 py-2 pl-4 pr-3 [&_p]:my-1" {...p} />
          ),
          table: (p) => (
            <div className="thin-scroll my-5 overflow-x-auto rounded-xl border border-ink-600">
              <table className="w-full min-w-max border-collapse text-sm" {...p} />
            </div>
          ),
          thead: (p) => <thead className="bg-teal-accent/80" {...p} />,
          th: (p) => <th className="border-b border-ink-600 px-4 py-2 text-left font-semibold text-white" {...p} />,
          td: (p) => <td className="border-b border-ink-700 px-4 py-2 align-top text-ink-100/90" {...p} />,
          tr: (p) => <tr className="odd:bg-ink-800/40 even:bg-ink-800/70" {...p} />,
          code: ({ className, children, ...rest }) => {
            const isBlock = /language-/.test(className ?? "");
            if (isBlock) {
              return (
                <code className={cn(className, "font-mono text-[13px] leading-relaxed text-[#d5dee7]")} {...rest}>
                  {children}
                </code>
              );
            }
            return (
              <code className="rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[0.85em] text-cyan-glow" {...rest}>
                {children}
              </code>
            );
          },
          pre: (p) => (
            <div className="thin-scroll my-5 overflow-hidden rounded-xl border border-ink-600 bg-[#0d141c]">
              <div className="border-b border-ink-700 bg-teal-accent/70 px-4 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                code
              </div>
              <pre className="thin-scroll overflow-x-auto px-4 py-3" {...p} />
            </div>
          ),
          hr: (p) => <hr className="my-8 border-ink-700" {...p} />,
          strong: (p) => <strong className="font-semibold text-white" {...p} />,
        }}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
});

/** Anchor-scroll helper: scrolls to :target after markdown renders. */
export function useScrollToAnchor(hash: string, ready: boolean) {
  useEffect(() => {
    if (!ready || !hash) return;
    const el = document.getElementById(hash.replace(/^#/, ""));
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, ready]);
}
