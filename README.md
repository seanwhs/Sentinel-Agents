# Sentinel Agents — Building AI-Native Cybersecurity Operations

A complete, cohesive educational ecosystem for **AI-native cybersecurity operations**:
a publication-grade two-book suite, a nine-part engineering tutorial series, and an
interactive React learning portal with a 3D simulation game — packaged as one
GitHub repository and deployable to GitHub Pages in a single click.

> **Draft Edition** — by **Sean Wong**, Enterprise Architect, AI-Native Full-Stack
> Developer, and ACTA-certified Technical Trainer (Singapore). All scenario data
> depicts the fictional **Meridian Logistics** environment and is labeled sample data.

---

## What is inside

```text
sentinel-agents/
├── README.md                        ← you are here
├── books/
│   ├── main-book.docx               Book One — 10 chapters, publication-grade
│   ├── main-book.pdf                … as a polished PDF
│   ├── companion-workbook.docx      Book Two — 10 labs + complete answer keys
│   └── companion-workbook.pdf       … as a polished PDF
├── tutorials/
│   ├── part-00-introduction.md      … through …
│   └── part-08-docker-and-capstone.md
│   └── fixtures/                    sample data for every tutorial & lab
├── website/                         fully self-contained learning portal
│   ├── package.json + package-lock.json   (npm ci deterministic)
│   ├── src/                         React 19 + Vite 7 + TS + Tailwind 4
│   └── public/content/              seeded books, PDFs, tutorials, comics, video, manifest
└── .github/workflows/deploy-pages.yml   GitHub Pages CI (npm ci, VITE_BASE, SPA fallback)
```

## The curriculum

| Deliverable | Contents |
| --- | --- |
| **Main Book** (Book One) | Why AI-native SOCs, LLM/agent foundations, the seven-layer Sentinel architecture, telemetry pipelines, ML detection engineering, the agent core (tools/planning/context), response automation & human-in-the-loop, cyber digital twins, guardrails (safety ladder L0–L4, prompt-injection defense, secret hygiene), and the pilot-to-production playbook. Every concept follows the Four-Question Framework (What / Why / When / How). |
| **Companion Workbook** (Book Two) | Ten labs mirroring the chapters: use-case canvas, agent loop, architecture worksheets, mini pipeline, alert-budget classifier evaluation, tool registry, approval workflow, twin rehearsal, "break the agent" (injection + redaction), and the production-readiness review — plus self-assessment rubrics and **complete worked answer keys**. |
| **Tutorial series** (Parts 0–8) | Builds `sentinel-ops`, a runnable agentic SOC triage service (Python 3.12 + FastAPI + scikit-learn + Docker): normalized telemetry, rules + ML detection, ReAct agent with typed tool registry, approval-gated playbooks with a hash-chained audit log, MCP tool surface, guardrails with adversarial fixtures, a digital twin with graded scenarios, and an evaluation harness that gates every change. |
| **Website** | Reads the full book, workbook, and tutorials online (syntax-highlighted code), offers both PDFs as direct downloads, hosts **Packet Defense** — a React Three Fiber game that trains the attack→mitigation routing matrix — and provides a library/uploader (IndexedDB) with JSON manifest export/import. |

## Quick start (website)

```bash
cd website
npm ci && npm run dev        # http://localhost:5173
```

Production build with GitHub Pages parity:

```bash
VITE_BASE=/sentinel-agents/ npm run build
npx serve dist -s
# open http://localhost:3000/sentinel-agents/
```

See `website/README.md` for details.

## Deploy to GitHub Pages

1. Push this repository (or copy **only** the `website/` folder into a new repository —
   the workflow auto-detects both layouts).
2. In GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. The site goes live at `https://<user>.github.io/<repo-name>/`.

The workflow injects `VITE_BASE=/<repo-name>/`, builds with `npm ci`, and copies
`dist/index.html` to `dist/404.html` so deep links resolve — no blank-page pitfalls.

## Naming used consistently across everything

- **Series / repo:** Sentinel Agents · `sentinel-agents`
- **Reference project (tutorials):** `sentinel-ops`
- **Fictional company (all sample data):** Meridian Logistics
- **Agents:** Triage · Intel · Hardener · Red
- **Core loop:** Observe → Triage → Decide → Act → Learn (the Sentinel Loop)
- **Safety model:** Ladder L0 Read-only → L1 Advisory → L2 Sandboxed → L3 Approved action → L4 Autonomous
- **Key artifacts:** evidence packs, approval gates, playbook registry, golden corpus harness

## License & use

Educational material, provided as a draft edition for review. The code and fixtures
are defensive by design and run entirely against sample data and an isolated digital
twin — never against systems you do not own or lack written authorization to test.
