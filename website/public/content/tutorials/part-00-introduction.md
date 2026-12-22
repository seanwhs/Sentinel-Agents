# Part 0 — Introduction: The Sentinel-Ops Tutorial Series

> **Status:** Completed [] | **Active:** [Part 0] | **Next:** [Part 1]
>
> **Series:** Sentinel Agents · Engineering Tutorials — building `sentinel-ops`, a working agentic SOC triage service in Python 3.12 + FastAPI.
> **Companions:** Main Book (Chapters 1–10) · Companion Workbook (Labs 1–10) · Interactive website (books, workbook, 3D game, library).

Welcome to the build log of an entire agentic security operation. Over nine parts you will construct **`sentinel-ops`** — a small but honest system that ingests security telemetry, detects attacks with rules *and* machine learning, investigates alerts with an LLM agent at a measured pace, executes responses through approval-gated playbooks, and rehearses everything inside a digital twin before it ever touches a decision that matters. Every file is shown in full, every command has an expected output, and every part ends with the system running.

This part has no code to write. It has five jobs: define what you are building and why, decide who this series is for, draw the whole architecture up front, lay out the roadmap with milestones, and prepare your workspace so Part 1 starts typing, not configuring.

---

## 0.1 Product & Learning Outcomes

### What you are building

`sentinel-ops` is a service that a mid-size company's SOC could actually trial. By the final part it will:

- **Ingest** events from two deliberately different vendor dialects (an identity provider and a firewall) and map them onto one normalized, validated schema (`NormalizedEvent`, tutorial part-02 — the same schema the Main Book's Chapter 4 designs).
- **Detect** attacks two ways: a deterministic rules engine (impossible travel, brute force, mailbox-rule persistence, web-injection bursts) and two ML detectors (a character n-gram SQL-injection classifier and an IsolationForest port-scan baseline — Chapter 5's models, trained on the shipped sample corpus).
- **Investigate** each alert with a **Triage Agent**: a ReAct loop over a typed tool registry (user lookup, asset lookup, intel queries, event search), running at a declared safety-ladder level, producing a cited evidence pack (Chapter 6).
- **Respond** through a playbook engine with preconditions, per-step ladder gates, human approval, rollback notes, and a complete audit trail (Chapter 7).
- **Rehearse** attacks and agent behavior inside a **digital twin**: scripted scenarios (`SCN-BRUTE-001`, `SCN-PHISH-002`) with expected-detection grading (Chapter 8).
- **Defend itself**: prompt-injection scoring, output-schema validation, secret redaction, egress allow-listing, and the five-level safety ladder (`L0–L4`), all enforced in code rather than in prompts (Chapter 9).
- **Prove itself**: an evaluation harness that scores verdict, grounding, and budget on a golden corpus, run on every change (Chapter 10).

### What you will learn, in order

| After part | You can… | Book chapter it mirrors |
| --- | --- | --- |
| Part 1 | Scaffold a typed, tested, logged Python service from an empty directory | Ch. 3 (contracts) |
| Part 2 | Normalize hostile, inconsistent telemetry into one schema with validators | Ch. 4 |
| Part 3 | Ship a rules engine and two ML detectors, evaluated at an alert budget | Ch. 5 |
| Part 4 | Build the agent loop: providers, tool registry, planner, traces | Ch. 6 |
| Part 5 | Execute responses through playbooks, gates, and audit records | Ch. 7 |
| Part 6 | Expose the whole thing as a FastAPI service with an MCP-compatible tool surface | Ch. 3, 6 |
| Part 7 | Attack the agent (injection, tool abuse, exfiltration) and harden it | Ch. 9 |
| Part 8 | Containerize, twin-rehearse, and evaluate like a production team | Ch. 8, 10 |

### The ground rules of the series

1. **Runnable beats impressive.** Every listing compiles and runs; every command prints what this tutorial says it prints.
2. **Sample data is labeled.** Fixtures ship in `fixtures/` and describe the fictional Meridian Logistics environment (Main Book, Chapter 1). No real telemetry, no real secrets, ever.
3. **The book explains; the tutorial builds.** When a concept needs the "why," the tutorial points at the book chapter and moves on. We build.
4. **Safety features are never "later."** The ladder, the budgets, and the audit log appear in the same part as the capability they constrain.

---

## 0.2 Target Audience & Prerequisites

### Who this is for

- **SOC analysts and detection engineers** who can read Python and want to build the automation they are on waiting lists for.
- **Backend/platform engineers** moving into security, who know FastAPI-shaped services but not the SOC's vocabulary.
- **Technical leaders and trainers** who need a complete, honest reference implementation to evaluate vendors against — the same skeleton the agentic-pentest ecosystem uses (ReAct loops, tool registries, MCP surfaces, permission ladders), built small enough to hold in your head.

The tone assumes you are smart and curious but not a mind reader: jargon is defined on first use, every architectural choice is justified, and every part states its failure modes.

### Prerequisites (checked in Part 1's verification)

| Prerequisite | Minimum | Check |
| --- | --- | --- |
| Python | 3.12.x on your PATH | `python3 --version` |
| pip / venv | any modern | `python3 -m venv --help` |
| Git | 2.30+ | `git --version` |
| Docker (Part 8 only) | 24+ with compose | `docker --version` |
| curl or httpie | any | `curl --version` |
| An LLM provider key (optional!) | any OpenAI-compatible endpoint | **Not required** — the default `EchoProvider` runs the entire series offline |

**No GPU, no cloud account, no security superpowers required.** The whole series runs on a laptop. Parts 0–7 use ~200 MB of disk; Part 8's Docker image adds ~800 MB.

### How to read each part

Every implementation step in every part follows the same four beats:

1. **The Target** — what exists when the step is done (files, behavior).
2. **The Concept** — what/why/how, with an analogy; the book chapter for depth.
3. **The Implementation** — the complete code at its exact path, with "why" comments where the choice is not obvious.
4. **The Verification** — the commands, the **expected output**, and the troubleshooting table for when your machine disagrees.

Skim a part's Verification section *first* if you like destination-first reading; the commands tell you exactly where the part lands.

---

## 0.3 End-to-End System Architecture

### The picture (Mermaid)

```mermaid
flowchart TB
    subgraph L0["Layer 0 · Sources"]
        IDP[Identity provider events]
        WAF[Firewall / WAF flows]
        INT[Threat intel fixtures]
    end
    subgraph L1["Layer 1 · Data platform"]
        MAP[Mappers] --> VAL[Validators]
        VAL --> ENR[Enrichment: assets · intel]
        ENR --> STORE[(SQLite hot store<br/>+ fixture corpora)]
    end
    subgraph L2["Layer 2 · Detection & analytics"]
        RULES[Rules engine<br/>DET-xxxx]
        ML[ML detectors<br/>SQLi classifier · IsolationForest]
    end
    subgraph L4["Layer 4 · Agent core"]
        PLAN[Planner: ReAct loop]
        TOOLS[Tool registry]
        PROV[Provider: Echo / OpenAI-compatible]
    end
    subgraph L3["Layer 3 · Decision & response"]
        PB[Playbook engine]
        GATE[Approval gate]
        AUD[(Audit log)]
    end
    subgraph L5["Layer 5 · Guardrails"]
        LADDER[Safety ladder L0–L4]
        INJ[Prompt-injection scoring]
        RED[Secret redaction]
    end
    subgraph TWIN["Digital twin (isolated)"]
        SCN[Scenarios<br/>SCN-BRUTE-001 · SCN-PHISH-002]
        GRADE[Grader: detections · verdict · grounding]
    end
    API[FastAPI service<br/>/health /alerts /triage /decisions]
    EVAL[Evaluation harness<br/>golden corpus]

    L0 --> MAP
    STORE --> RULES --> L4
    STORE --> ML --> L4
    PLAN <--> TOOLS
    PLAN --> PROV
    LADDER -.->|enforces| TOOLS
    INJ -.-> VAL
    RED -.-> TOOLS
    L4 --> PB --> GATE --> AUD
    SCN --> L0
    GRADE --> EVAL
    API --> L4
    EVAL -.->|gates every change| L4
```

### The same picture in ASCII (for terminals and print)

```text
                       +-----------------------------+
                       |  Layer 6 · People           |
                       |  analysts · approvers       |
                       +---------------^-------------+
                                       | approvals + verdicts
  Layer 0        Layer 1            Layer 2          Layer 4           Layer 3
 +-------+    +------------+    +-------------+   +-----------+    +-----------+
 | IdP   |    | map ->     |    | rules engine|   | Triage    |    | playbook  |
 | WAF   |--->| validate ->|--->| ML baseline |--->| agent    |--->| engine -> |-> audit log
 | intel |    | enrich     |    | classifiers |   | (ReAct)   |    | approval  |
 +-------+    +------------+    +-------------+   +-----------+    +-----------+
                    ^      ^             |             |   ^              |
                    |      |             +-------------+   |              |
              +-----+      +-------------------------------+              |
              |  Layer 5 · guardrails: ladder L0-L4, injection          |
              |  scoring, redaction, egress allow-list (enforced here)  |
              +---------------------------------------------------------+

  Digital twin (isolated replica)  =>  feeds Layer 0 with scenario events,
  grades detections + agent verdicts, never routes to production.

  FastAPI service (part-06) exposes: /health /alerts /triage /decisions
  Evaluation harness (part-08) gates every change to Layer 2/4.
```

### One sentence per arrow

Requests climb the layers with contracts (normalized schema, cited detections, evidence packs); verdicts and rehearsal results descend the same stack as feedback. If you can trace a single alert both ways, you understand the system; every part's Verification section traces one.

---

## 0.4 Series Roadmap & Milestones

### The nine parts

| Part | File | Ships | Milestone (what is demonstrably true after it) |
| --- | --- | --- | --- |
| 0 | `part-00-introduction.md` | This document | Workspace ready; architecture understood |
| 1 | `part-01-project-scaffolding-and-tooling.md` | Package skeleton, config, logging, tests | `pytest` passes on a clean clone |
| 2 | `part-02-schemas-and-telemetry.md` | `NormalizedEvent`, mappers, validators, fixtures | Two vendor dialects normalize; garbage is rejected loudly |
| 3 | `part-03-detection-engine.md` | Rules engine + ML detectors + budget evaluation | `SCN-BRUTE-001` fires 3/3 expected detections |
| 4 | `part-04-agent-core.md` | Providers, tool registry, planner, traces | Agent investigates an alert offline, fully cited |
| 5 | `part-05-response-playbooks.md` | Playbooks, gates, audit log | `PB-CRED-COMPROMISE` executes with an approval and a rollback note |
| 6 | `part-06-fastapi-service.md` | HTTP API + MCP-compatible tool surface | `curl /triage` returns a decision with evidence refs |
| 7 | `part-07-guardrails-and-safety.md` | Ladder enforcement, injection scoring, redaction | Adversarial corpus passes; ladder violations impossible |
| 8 | `part-08-docker-and-capstone.md` | Docker, twin runner, eval harness | `docker compose up` serves the full system; harness gates a change |

### Milestone demos (show these to your team)

- **M1 (after Part 3):** `make demo-detect` — replay a day of fixture traffic, print the detection table with evidence refs.
- **M2 (after Part 4):** `make demo-agent` — investigate one alert end to end, offline, and print the full cited trace.
- **M3 (after Part 6):** `curl localhost:8000/triage` — the service answers with a decision and evidence refs.
- **M4 (after Part 8):** `docker compose up` + `make eval` — the containerized system passes its golden corpus and the twin grades a scenario.

### Time budget (honest numbers)

| Part | First pass | With exploration |
| --- | --- | --- |
| Parts 1–2 | 2–3 h each | half a day each |
| Parts 3–4 | 3–4 h each | a day each |
| Parts 5–6 | 2–3 h each | half a day each |
| Parts 7–8 | 3–4 h each | a day each |

---

## 0.5 Workspace Directory Tree & Setup

### The tree we are growing (shown at completion, so you can navigate early)

```text
sentinel-ops/
├── pyproject.toml
├── README.md
├── Makefile
├── Dockerfile                      # part-08
├── docker-compose.yml              # part-08
├── fixtures/                       # sample data (Meridian, clearly labeled)
│   ├── alerts_sample.json
│   ├── assets.json
│   ├── intel.json
│   ├── web_requests.csv
│   └── adversarial/
│       ├── ADV-DIR-0001.json       # direct injection (part-07)
│       └── ADV-INJ-0001.json       # indirect injection (part-07)
├── src/
│   └── sentinel_ops/
│       ├── __init__.py
│       ├── config.py               # part-01 (settings, never secrets in code)
│       ├── logging_setup.py        # part-01
│       ├── models.py               # part-02 (NormalizedEvent, Severity, …)
│       ├── sources/
│       │   └── mappers.py          # part-02 (idp/firewall dialects)
│       ├── detection/
│       │   ├── rules.py            # part-03
│       │   └── ml_baseline.py      # part-03
│       ├── agent/
│       │   ├── llm.py              # part-04 (Provider, EchoProvider)
│       │   ├── tools.py            # part-04 (Tool, ToolRegistry)
│       │   ├── planner.py          # part-04 (react_loop, traces)
│       │   └── triage_agent.py     # part-04
│       ├── response/
│       │   ├── playbooks.py        # part-05
│       │   ├── executor.py         # part-05
│       │   └── audit.py            # part-05
│       ├── guardrails/
│       │   ├── safety_ladder.py    # part-07
│       │   ├── prompt_guards.py    # part-07
│       │   └── secret_hygiene.py   # part-07
│       ├── twin/
│       │   ├── scenarios.py        # part-08 (SCN-BRUTE-001, SCN-PHISH-002)
│       │   └── runner.py           # part-08
│       ├── eval/
│       │   └── harness.py          # part-08
│       └── api/
│           ├── app.py              # part-06
│           └── mcp_surface.py      # part-06
└── tests/
    ├── test_mappers.py             # part-02
    ├── test_rules.py               # part-03
    ├── test_planner.py             # part-04
    ├── test_playbooks.py           # part-05
    ├── test_guardrails.py          # part-07
    └── test_api.py                 # part-06
```

> Why `src/` layout: it makes the installed package — not the working directory — the import target, which is the difference between "works on my laptop" and "works in CI." (Deep dive in part-01.)

### Setup (do this now)

**Step 1 — make the workspace.** Pick a directory *outside* this tutorial folder:

```bash
mkdir -p ~/workspace && cd ~/workspace
mkdir sentinel-ops && cd sentinel-ops
git init -q
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
```

**Step 2 — install the toolchain.** These are the only dependencies the series needs before Part 8; each is justified in its own part:

```bash
pip install --upgrade pip
pip install "pydantic>=2.7" "pydantic-settings>=2.3" \
            "fastapi>=0.111" "uvicorn[standard]>=0.30" \
            "scikit-learn>=1.5" "joblib>=1.4" \
            "pytest>=8.2" "httpx>=0.27"
pip install "mcp>=1.2"            # part-06 only, but harmless now
```

**Step 3 — freeze what you installed** (deterministic clones for your future self):

```bash
pip freeze > requirements-lock.txt
```

### Verification

```bash
python3 --version       # expected: Python 3.12.x
python3 -c "import pydantic, fastapi, sklearn, pytest, httpx; print('toolchain ok')"
# expected output:
# toolchain ok
git -C . rev-parse --is-inside-work-tree
# expected output:
# true
```

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `python3: command not found` | only `python` exists (Windows or some distros) | use `python -m venv .venv` and `python` everywhere you see `python3` |
| `ImportError: pydantic` after install | venv not activated | re-run the `source .venv/bin/activate` line; check `which python3` points into `.venv` |
| `pip install` fails on `scikit-learn` | ancient pip or musl-based alpine | `pip install --upgrade pip` first; on alpine install `g++` build base |
| `git init` refuses | not a directory / existing repo | confirm with `pwd`; joining an existing repo is fine — commit early |

### Deep Dive & Reference

**Why not a notebook?** Research lives in notebooks; services live in packages. Everything from part-02 onward is import-and-tested, because detection code that cannot be imported cannot be evaluated, and unevaluated detectors are opinions (Main Book, Ch. 5).

**Why Python 3.12?** Modern type-parameter syntax (`list[str]`, `X | None`) used throughout, mature FastAPI/scikit-learn stacks, and no experimental edges. The patterns port to 3.11 with two syntax tweaks; they port to any language with more.

**Why SQLite instead of a real SIEM?** Because the *contracts* are the architecture (Main Book, Ch. 3) and SQLite honors them on a laptop: typed schema, zero setup, one file to inspect. Part 8's compose file shows exactly where PostgreSQL would slot in without touching detections or agents.

**Why an offline-first provider?** Two reasons, one practical and one pedagogical: tests that call a network are flaky and expensive, and a scripted provider makes the planner's behavior *deterministic* — which is what lets part-07 assert "the agent refuses this injection" as a unit test rather than a vibe (Main Book, Ch. 6, Listing 6.2).

**Reference table — ecosystem positioning.** The skeleton you are building is the same one running under bigger flags in the wild; knowing the mapping helps you evaluate them:

| Project you may have heard of | What it shares with sentinel-ops | What it adds |
| --- | --- | --- |
| Watchtower (LangGraph pentest CLI) | LLM decides next tool; runs an agentic loop | Graph-orchestrated loops, live-site tooling |
| PentestAgent | LiteLLM-style provider abstraction, MCP components | Browser automation, report generation |
| HexStrike AI (MCP platform) | Tool registry over MCP, many agents | 150+ security tools, multi-agent fleet |
| DRX-Operator | Agent-first design, multi-level safety gating | Long-session context compaction at scale |
| Cairn | State-space framing of investigation | Blackboard architecture, fact-intent graphs |
| CyberX-AI-Digital-Twin | Twin phases, ML attack-detection modules | Flask platform, richer virtualization |

> **Safety note, non-negotiable:** `sentinel-ops` is defensive and runs against fixtures and a hermetically sealed twin. Tools in this series never touch systems you do not own or lack written authorization to test. The twin's isolation is verified monthly (part-08) — expected result: failure to route.

**Next:** [Part 1 — Project Scaffolding and Tooling](part-01-project-scaffolding-and-tooling.md) turns this empty directory into a typed, logged, tested service skeleton.
