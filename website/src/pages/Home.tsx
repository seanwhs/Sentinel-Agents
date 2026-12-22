import { Link } from "react-router-dom";
import { BookOpen, Hammer, Wrench, Gamepad2, Library, Download, ArrowRight, ShieldCheck, Cpu, UserCheck, Bot } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { contentUrl } from "@/lib/utils";

const LEARNING_PATH = [
  { step: 1, title: "Read the case for change", desc: "Chapter 1 quantifies alert fatigue and introduces the Sentinel Loop.", to: "/books/main-book" },
  { step: 2, title: "Build the mental models", desc: "Chapters 2–3: LLMs, agents, and the seven-layer reference architecture.", to: "/books/main-book" },
  { step: 3, title: "Go hands-on with labs", desc: "The workbook mirrors every chapter — labs, debugging challenges, full answer keys.", to: "/books/workbook" },
  { step: 4, title: "Build sentinel-ops", desc: "Nine tutorial parts assemble the runnable Python service, part by part.", to: "/tutorials" },
  { step: 5, title: "Train your instincts", desc: "Packet Defense turns the mitigation matrix into reflexes in a 3D arena.", to: "/game" },
];

const FEATURES = [
  { icon: BookOpen, title: "The Main Book, online", desc: "Ten chapters of AI-native SOC design — grounded, cited, and illustrated — with the full PDF a click away.", to: "/books/main-book", cta: "Read Book One" },
  { icon: Hammer, title: "Companion Workbook", desc: "Ten labs with fixtures, worksheets, debugging challenges, self-assessment rubrics, and complete answer keys.", to: "/books/workbook", cta: "Open the labs" },
  { icon: Wrench, title: "Engineering tutorials", desc: "Part 0 through Part 8 build sentinel-ops — a working agentic SOC triage service in Python 3.12 + FastAPI.", to: "/tutorials", cta: "Start Part 0" },
  { icon: Gamepad2, title: "Packet Defense (3D)", desc: "A React Three Fiber simulation: sort live attacks, pick the right mitigation, and defend the core.", to: "/game", cta: "Play the arena" },
  { icon: Library, title: "Library & uploader", desc: "Bring your own books, docs, comics, videos, and stories — stored locally, exported back to the repo.", to: "/library", cta: "Manage content" },
  { icon: Download, title: "PDF downloads", desc: "Both books ship as polished PDFs alongside the docx sources in the repository.", to: "/books/main-book", cta: "Get the PDFs" },
];

export default function Home() {
  return (
    <div>
      {/* hero */}
      <section className="relative overflow-hidden border-b border-ink-700">
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            background:
              "radial-gradient(60% 50% at 70% 20%, rgba(27,107,122,0.55) 0%, rgba(11,18,32,0) 60%), radial-gradient(40% 40% at 20% 80%, rgba(23,162,184,0.28) 0%, rgba(11,18,32,0) 60%)",
          }}
        />
        <div className="relative mx-auto max-w-7xl px-4 py-20 lg:px-8 lg:py-28">
          <Badge variant="cyan" className="mb-5 px-3 py-1 text-xs">
            <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Sentinel Agents · Two-Book Suite · Tutorial Series · 3D Game
          </Badge>
          <h1 className="max-w-4xl text-4xl font-bold leading-tight text-white sm:text-5xl lg:text-6xl" style={{ fontSize: "clamp(2rem, 5.5vw, 3.75rem)" }}>
            Building{" "}
            <span className="bg-gradient-to-r from-teal-bright to-cyan-glow bg-clip-text text-transparent">
              AI-Native Cybersecurity Operations
            </span>
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-8 text-ink-200">
            The complete learning ecosystem: a publication-grade main book and companion
            workbook, a code-heavy engineering tutorial series, an interactive 3D training
            arena, and a personal content library — everything a team needs to move from
            AI pilots to resilient production security operations.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link to="/books/main-book">
              <Button variant="glow" size="lg">
                <BookOpen className="h-5 w-5" /> Start reading
              </Button>
            </Link>
            <Link to="/game">
              <Button variant="outline" size="lg">
                <Gamepad2 className="h-5 w-5" /> Play Packet Defense
              </Button>
            </Link>
            <a href={contentUrl("content/books/main-book.pdf")} target="_blank" rel="noreferrer">
              <Button variant="ghost" size="lg">
                <Download className="h-5 w-5" /> Main Book PDF
              </Button>
            </a>
          </div>
          <div className="mt-10 flex flex-wrap gap-6 text-sm text-ink-300">
            <span className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-teal-bright" /> 10 chapters</span>
            <span className="flex items-center gap-2"><Hammer className="h-4 w-4 text-signal-orange" /> 10 labs + answer keys</span>
            <span className="flex items-center gap-2"><Wrench className="h-4 w-4 text-cyan-glow" /> 9 tutorial parts</span>
            <span className="flex items-center gap-2"><Bot className="h-4 w-4 text-emerald-300" /> 4 agents, 1 twin</span>
          </div>
        </div>
      </section>

      {/* features */}
      <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
        <h2 className="text-2xl font-bold text-white lg:text-3xl">The Learning Hub</h2>
        <p className="mt-2 max-w-2xl text-ink-300">
          Every deliverable of the series is readable here, seeded and ready — no setup required.
        </p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, desc, to, cta }) => (
            <Card key={title} className="group transition-colors hover:border-cyan-glow/40">
              <CardHeader>
                <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-teal-accent/40">
                  <Icon className="h-5 w-5 text-cyan-glow" />
                </span>
                <CardTitle className="text-white">{title}</CardTitle>
                <CardDescription className="leading-6">{desc}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link to={to} className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-glow hover:underline">
                  {cta} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* learning path */}
      <section className="border-y border-ink-700 bg-ink-900/50">
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
          <div className="flex items-center gap-3">
            <Cpu className="h-6 w-6 text-cyan-glow" />
            <h2 className="text-2xl font-bold text-white lg:text-3xl">The Learning Path</h2>
          </div>
          <p className="mt-2 max-w-2xl text-ink-300">
            Five moves take a curious engineer from reader to operator.
          </p>
          <div className="mt-8 grid gap-4 md:grid-cols-5">
            {LEARNING_PATH.map(({ step, title, desc, to }) => (
              <Link key={step} to={to} className="group relative rounded-xl border border-ink-600 bg-ink-800/60 p-5 transition-colors hover:border-teal-bright/50">
                <span className="text-3xl font-bold text-ink-600 group-hover:text-teal-bright">{String(step).padStart(2, "0")}</span>
                <p className="mt-2 font-semibold text-white">{title}</p>
                <p className="mt-1 text-sm leading-6 text-ink-300">{desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* principles */}
      <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-3">
          {[
            { icon: ShieldCheck, title: "Guardrails are first-class", desc: "The safety ladder (L0–L4), approval gates, and audit trails are engineered as carefully as the capabilities they bound." },
            { icon: UserCheck, title: "Humans stay in the loop", desc: "Agents assemble and propose; humans judge and approve. The evidence pack makes those judgments fast and informed." },
            { icon: Bot, title: "Sample data, honestly labeled", desc: "Meridian Logistics — its alerts, metrics, and incidents — is a worked sample scenario. Every figure is computed or marked as sample data." },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="rounded-xl border border-ink-700 bg-ink-800/40 p-6">
              <Icon className="h-6 w-6 text-cyan-glow" />
              <p className="mt-3 font-semibold text-white">{title}</p>
              <p className="mt-1.5 text-sm leading-6 text-ink-300">{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
