import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserRound, GraduationCap, ShieldCheck, Cpu } from "lucide-react";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 lg:px-8">
      <Badge variant="cyan" className="mb-4">
        <UserRound className="mr-1.5 h-3.5 w-3.5" /> About the author & the series
      </Badge>
      <h1 className="text-3xl font-bold text-white lg:text-4xl">About the Author</h1>

      <div className="mt-8 flex flex-col gap-6 rounded-2xl border border-ink-600 bg-gradient-to-br from-ink-800 to-ink-900 p-8 sm:flex-row">
        <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-teal-accent shadow-[0_0_24px_rgba(55,220,242,0.2)]">
          <span className="text-2xl font-bold text-cyan-glow">SW</span>
        </span>
        <div>
          <p className="text-xl font-bold text-white">Sean Wong</p>
          <p className="mt-1 text-sm font-medium text-cyan-glow">
            Enterprise Architect · AI-Native Full-Stack Developer · ACTA-Certified Technical Trainer · Singapore
          </p>
          <p className="mt-4 leading-7 text-ink-200">
            Sean Wong is an Enterprise Architect, AI-Native Full-Stack Developer, and
            ACTA-certified Technical Trainer based in Singapore. He works at the
            intersection of agentic AI engineering and cybersecurity operations,
            designing secure, AI-augmented systems for high-stakes environments.
          </p>
          <p className="mt-3 leading-7 text-ink-200">
            Through training in Singapore and regulated industries, he helps engineers
            and technical leaders move from experimental AI pilots to resilient
            production systems — the exact journey this series was written to guide.
          </p>
        </div>
      </div>

      <div className="mt-12 grid gap-5 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <GraduationCap className="h-6 w-6 text-cyan-glow" />
            <CardTitle className="text-white">The teaching philosophy</CardTitle>
          </CardHeader>
          <CardContent className="leading-7 text-ink-200">
            Every concept faces the <strong className="text-white">Four-Question Framework</strong> —
            what it is, why it matters, when to use it, and how it works — because the
            four questions are the difference between recognizing a term and being able
            to make a decision with it. Jargon is defined on first use; every figure is
            computed or marked as sample data; every lab has a complete answer key.
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <ShieldCheck className="h-6 w-6 text-cyan-glow" />
            <CardTitle className="text-white">The security stance</CardTitle>
          </CardHeader>
          <CardContent className="leading-7 text-ink-200">
            The series is <strong className="text-white">defensive and dual-use aware</strong>:
            the code targets fixtures and an isolated digital twin, guardrails are
            enforced in runtime code rather than prompts, and the safety ladder
            (L0–L4) climbs only with evaluation evidence. Tools never touch systems
            you do not own or lack written authorization to test.
          </CardContent>
        </Card>
        <Card className="sm:col-span-2">
          <CardHeader>
            <Cpu className="h-6 w-6 text-cyan-glow" />
            <CardTitle className="text-white">The ecosystem this builds on</CardTitle>
          </CardHeader>
          <CardContent className="leading-7 text-ink-200">
            The reference architecture synthesizes patterns proven by the open-source
            agentic-security ecosystem — ReAct loops and provider abstractions (Watchtower,
            PentestAgent), MCP-scale tool registries (HexStrike AI), multi-level permission
            engines and context compaction (DRX-Operator), state-space framing of
            investigations (Cairn), and twin-based attack rehearsal with ML detection
            modules (CyberX-AI-Digital-Twin). The tutorials teach you to build the
            skeleton yourself, so you can evaluate any of them on its merits.
          </CardContent>
        </Card>
      </div>

      <div className="mt-12 rounded-xl border border-ink-700 bg-ink-800/40 p-6">
        <p className="text-sm font-semibold text-white">About this portal</p>
        <p className="mt-2 text-sm leading-7 text-ink-300">
          The site is a fully static React 19 application (Vite + Tailwind CSS + shadcn-style
          UI + React Three Fiber + React Router v7) that ships the complete curriculum as
          seeded content. Books and the workbook render from structured JSON, tutorials from
          Markdown with syntax highlighting, and the 3D game runs entirely client-side.
          Deployment targets GitHub Pages with base-path-aware routing, asset URLs, and
          SPA fallback. The repository name <span className="font-mono text-cyan-glow">sentinel-agents</span>{" "}
          identifies the series; the fictional company in all examples is Meridian Logistics.
        </p>
      </div>
    </div>
  );
}
