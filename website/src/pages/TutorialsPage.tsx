import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Wrench, ArrowRight, CheckCircle2 } from "lucide-react";
import { TUTORIAL_FILES, loadTutorial } from "@/lib/content";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface PartPreview {
  slug: string;
  title: string;
  statusLine: string;
  goal: string;
  words: number;
}

/** Extracts the status banner and goal line from each part's markdown. */
function previewFrom(slug: string, title: string, md: string): PartPreview {
  const statusMatch = md.match(/\*\*Status:\*\*[^|]*\|\s*([^|]+)\|/);
  const status = statusMatch ? statusMatch[1].trim().replace(/\[|\]/g, "") : "";
  const goalMatch = md.match(/\*\*Goal:\*\*\s*([\s\S]*?)(\n\n|\n>)/);
  const goal = goalMatch ? goalMatch[1].replace(/\n/g, " ").trim() : "Build the next layer of sentinel-ops.";
  return { slug, title, statusLine: status || "Active part", goal: goal.slice(0, 240), words: md.split(/\s+/).length };
}

export default function TutorialsPage() {
  const [previews, setPreviews] = useState<PartPreview[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all(
      TUTORIAL_FILES.map(async (t) => {
        const md = await loadTutorial(t.slug);
        return previewFrom(t.slug, t.title, md);
      }),
    ).then((ps) => {
      if (alive) {
        setPreviews(ps);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 lg:px-8">
      <div className="mb-10">
        <Badge variant="cyan" className="mb-4">
          <Wrench className="mr-1.5 h-3.5 w-3.5" /> sentinel-ops engineering tutorials
        </Badge>
        <h1 className="text-3xl font-bold text-white lg:text-4xl">The Multi-Part Tutorial Series</h1>
        <p className="mt-3 max-w-3xl leading-7 text-ink-300">
          Nine standalone parts build <span className="font-mono text-cyan-glow">sentinel-ops</span> — an agentic
          SOC triage service in Python 3.12 + FastAPI — from empty directory to containerized,
          twin-rehearsed, harness-gated system. Every implementation step follows the same four beats:
          <span className="text-white"> The Target · The Concept · The Implementation · The Verification</span>.
        </p>
      </div>

      {loading ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink-600 border-t-cyan-glow" />
        </div>
      ) : (
        <div className="space-y-4">
          {previews.map((p, i) => (
            <Link key={p.slug} to={`/tutorials/${p.slug}`} className="block">
              <Card className="transition-colors hover:border-cyan-glow/40">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={cn(
                        "flex h-9 w-9 items-center justify-center rounded-lg font-mono text-sm font-bold",
                        i === TUTORIAL_FILES.length - 1
                          ? "bg-signal-orange/20 text-signal-orange"
                          : "bg-teal-accent/30 text-cyan-glow",
                      )}
                    >
                      {String(i).padStart(2, "0")}
                    </span>
                    <CardTitle className="text-white">{p.title}</CardTitle>
                    <Badge variant="green">
                      <CheckCircle2 className="mr-1 h-3 w-3" /> {p.statusLine}
                    </Badge>
                  </div>
                  <CardDescription className="pt-2 leading-6">{p.goal}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-xs text-ink-400">
                  <span>{p.words.toLocaleString()} words · complete with verification steps and troubleshooting</span>
                  <span className="flex items-center gap-1 font-medium text-cyan-glow">
                    Read part <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
