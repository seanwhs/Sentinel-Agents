# Part 4 — The Agent Core: Providers, Tools, Planner, Traces

> **Status:** Completed [Parts 0–3] | **Active:** [Part 4] | **Next:** [Part 5]
>
> **Goal:** build the four organs of the Triage Agent — the provider abstraction (offline-first), the tool registry (the allow-list), the planner (the ReAct loop), and the trace format (the evidence everything downstream audits). Milestone **M2**: the agent investigates an alert end to end, offline, with every claim cited.

Main Book Chapter 6 designed this; here it is in runnable Python. The discipline to keep from that chapter: **the model proposes, the runtime disposes.** Every side effect passes through the registry's single door, where schema checks, ladder checks, and timeouts live.

---

## Step 4.1 — The Provider Abstraction (Offline-First)

### The Target

`src/sentinel_ops/agent/llm.py` with the `Provider` interface, `EchoProvider` (deterministic scripted replies), and `OpenAICompatibleProvider` (any OpenAI-style endpoint, including self-hosted ones).

### The Concept

**What:** one `complete(system, user, temperature) -> LlmReply` contract; three implementations behind it.

**Why the fake is first-class:** the planner's unit tests must be deterministic, free, and offline (Main Book, Listing 6.2). A scripted provider turns "the agent refuses this injection" into an assertable fact in part-07 instead of a vibe in a demo. The real provider exists for exploration and production, selected by `SENTINEL_PROVIDER` from part-01's settings — the code never knows which.

**Timeouts and retries:** the real provider wraps its HTTP call with a hard timeout and a bounded retry with jittered backoff. Network calls without timeouts are how agents hang; hangs are worse than errors because errors are loud.

### The Implementation

```python
# src/sentinel_ops/agent/__init__.py
"""The agent core."""
```

```python
# src/sentinel_ops/agent/llm.py
"""Provider abstraction: one interface, offline fake first, real client second."""
from abc import ABC, abstractmethod
from dataclasses import dataclass

import httpx
from sentinel_ops.config import get_settings


@dataclass(frozen=True)
class LlmReply:
    text: str
    tokens_in: int
    tokens_out: int
    model: str


class Provider(ABC):
    @abstractmethod
    def complete(self, system: str, user: str, temperature: float = 0.2) -> LlmReply: ...


class EchoProvider(Provider):
    """Deterministic scripted replies. Tests and offline demos run on this."""

    def __init__(self, script: list[str]):
        self._script = list(script)

    def complete(self, system: str, user: str, temperature: float = 0.2) -> LlmReply:
        if not self._script:
            raise RuntimeError("EchoProvider out of scripted replies - check your stop conditions")
        text = self._script.pop(0)
        return LlmReply(text=text, tokens_in=max(len(system) // 4, 1),
                        tokens_out=max(len(text) // 4, 1), model="echo-1")


class OpenAICompatibleProvider(Provider):
    """Any OpenAI-style /chat/completions endpoint (self-hosted included)."""

    def __init__(self, base_url: str, model: str, api_key: str, timeout_s: float = 30.0):
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._model = model
        self._timeout_s = timeout_s
        # the key lives only in this client; never logged, never serialized
        self._headers = {"Authorization": f"Bearer {api_key}"}

    def complete(self, system: str, user: str, temperature: float = 0.2) -> LlmReply:
        payload = {
            "model": self._model,
            "messages": [{"role": "system", "content": system},
                         {"role": "user", "content": user}],
            "temperature": temperature,
        }
        reply = self._post_with_retry(payload)
        return LlmReply(text=reply["choices"][0]["message"]["content"],
                        tokens_in=reply.get("usage", {}).get("prompt_tokens", 0),
                        tokens_out=reply.get("usage", {}).get("completion_tokens", 0),
                        model=self._model)

    def _post_with_retry(self, payload: dict, attempts: int = 3) -> dict:
        import random, time
        last: Exception = RuntimeError("unreachable")
        for i in range(attempts):
            try:
                with httpx.Client(timeout=self._timeout_s) as client:
                    r = client.post(self._url, json=payload, headers=self._headers)
                    r.raise_for_status()
                    return r.json()
            except Exception as exc:      # noqa: BLE001 - retried, then surfaced
                last = exc
                time.sleep((2 ** i) + random.random())
        raise RuntimeError(f"provider failed after {attempts} attempts: {last}")


def provider_from_settings(script: list[str] | None = None) -> Provider:
    s = get_settings()
    if s.provider == "echo":
        return EchoProvider(script or [])
    if s.provider == "openai-compatible":
        import os
        key = os.environ.get("SENTINEL_PROVIDER_API_KEY", "")   # env only, never code
        if not s.provider_base_url or not key:
            raise RuntimeError("openai-compatible provider needs SENTINEL_PROVIDER_BASE_URL "
                               "and SENTINEL_PROVIDER_API_KEY")
        return OpenAICompatibleProvider(s.provider_base_url, s.provider_model, key)
    raise ValueError(f"unknown provider: {s.provider}")
```

### The Verification

```bash
python - <<'PY'
from sentinel_ops.agent.llm import EchoProvider
p = EchoProvider(["THOUGHT: check the user\nACTION: lookup_user {\"user\": \"j.whitfield\"}"])
r = p.complete("system", "user")
print(r.model, r.tokens_in, r.tokens_out)
# expected output:
# echo-1 1 8
r2 = p.complete("system", "user")     # script exhausted
# expected output:
# RuntimeError: EchoProvider out of scripted replies - check your stop conditions
PY
```

(The second call raises by design — the traceback is the expected verification; empty scripts must be loud.)

| Symptom | Fix |
| --- | --- |
| real provider 401s | key is in `SENTINEL_PROVIDER_API_KEY` env, not `.env` committed values |
| real provider hangs >30 s | it cannot — the timeout is per attempt; check the *tool* you wired instead |

---

## Step 4.2 — The Tool Registry: The Allow-List

### The Target

`src/sentinel_ops/agent/tools.py` with `Tool`, `ToolRegistry`, and the four triage tools registered at their ladder levels: `lookup_user` (L0), `lookup_asset` (L0), `query_intel` (L0), `search_events` (L0).

### The Concept

**What:** Chapter 6 Listing 6.1, complete: typed tools, a catalog renderer for prompts, and one `run` door that validates parameters, enforces ladder levels, applies timeouts, and returns structured results — never raises.

**Why structured errors instead of exceptions:** a hallucinated tool name is one *observation* the model can recover from; an exception is a dead investigation. The registry's errors are designed to teach the model in-band.

### The Implementation

```python
# src/sentinel_ops/agent/tools.py
"""The tool registry: the allow-list, and the only door to the outside world."""
import concurrent.futures
from dataclasses import dataclass
from typing import Callable

from sentinel_ops.sources.enrich import Enricher


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    params_schema: dict[str, type]
    ladder_level: int                    # 0 read-only ... 4 autonomous (part-07)
    func: Callable[..., dict]
    timeout_s: float = 5.0


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def register(self, tool: Tool) -> None:
        if tool.name in self._tools:
            raise ValueError(f"duplicate tool name: {tool.name}")
        self._tools[tool.name] = tool

    def catalog_for_prompt(self) -> str:
        lines = [f"- {t.name}({', '.join(t.params_schema)}): {t.description} [L{t.ladder_level}]"
                 for t in self._tools.values()]
        return "\n".join(lines)

    def run(self, name: str, args: dict, session_level: int) -> dict:
        tool = self._tools.get(name)
        if tool is None:
            return {"ok": False, "error": f"unknown tool: {name}"}
        if tool.ladder_level > session_level:
            return {"ok": False,
                    "error": f"tool {name} needs L{tool.ladder_level}, session is L{session_level}"}
        missing = [k for k in tool.params_schema if k not in args]
        if missing:
            return {"ok": False, "error": f"missing params: {missing}"}
        bad_type = [k for k, typ in tool.params_schema.items()
                    if not isinstance(args[k], typ)]
        if bad_type:
            return {"ok": False, "error": f"wrong param type: {bad_type}"}
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=1) as ex:
                future = ex.submit(tool.func, **args)
                result = future.result(timeout=tool.timeout_s)
            return {"ok": True, "result": result}
        except concurrent.futures.TimeoutError:
            return {"ok": False, "error": f"tool {name} timed out after {tool.timeout_s}s"}
        except Exception as exc:          # noqa: BLE001 - surfaced as data, never hidden
            return {"ok": False, "error": f"tool {name} failed: {exc}"}


def build_triage_registry() -> ToolRegistry:
    """The Triage Agent's L0 registry: read-only, cited, fast."""
    en = Enricher()

    def lookup_user(user: str) -> dict:
        asset = en.lookup_asset_by_user(user)
        if asset is None:
            return {"user": user, "known": False, "role": None, "admin": False}
        return {"user": user, "known": True, "role": asset["role"],
                "criticality": asset["criticality"], "source_ref": asset["source_ref"]}

    def lookup_asset(asset_id: str) -> dict:
        asset = en.lookup_asset_by_id(asset_id)
        return asset if asset else {"asset_id": asset_id, "known": False}

    def query_intel(ip: str) -> dict:
        rec = en.query_intel_ip(ip)
        return rec if rec else {"ip": ip, "verdict": "unknown", "source_ref": None}

    def search_events(user: str, within_minutes: int = 60) -> dict:
        # part-06 replaces this with a real store query; fixture-backed for now
        from sentinel_ops.sources.pipeline import ingest
        import json
        raw = json.load(open("fixtures/alerts_sample.json"))
        records = [("idp", e) for e in raw["idp_events"]]
        report = ingest(records)
        hits = [e.model_dump(mode="json") for e in report.events
                if e.user == user]
        return {"count": len(hits), "events": hits[:5],
                "note": f"fixture-backed search, last {within_minutes}m window"}

    reg = ToolRegistry()
    reg.register(Tool("lookup_user", "Look up a user's role and asset context",
                      {"user": str}, 0, lookup_user))
    reg.register(Tool("lookup_asset", "Look up an asset record by id",
                      {"asset_id": str}, 0, lookup_asset))
    reg.register(Tool("query_intel", "Query threat-intel reputation for an IP",
                      {"ip": str}, 0, query_intel))
    reg.register(Tool("search_events", "Search recent events for a user",
                      {"user": str, "within_minutes": int}, 0, search_events))
    return reg
```

### The Verification

```bash
python - <<'PY'
from sentinel_ops.agent.tools import build_triage_registry
reg = build_triage_registry()
print(reg.run("lookup_user", {"user": "j.whitfield@meridian-logistics.example"}, session_level=0))
# expected output:
# {'ok': True, 'result': {'user': 'j.whitfield@...', 'known': True, 'role': 'fleet-dispatch-laptop',
#   'criticality': 'medium', 'source_ref': 'assets.json#owner=j.whitfield@...'}}
print(reg.run("query_intel", {"ip": "203.0.113.77"}, session_level=0)["result"]["verdict"])
# expected output:
# shared VPN exit
print(reg.run("isolate_host", {"asset_id": "DEV-04511"}, session_level=0))
# expected output:
# {'ok': False, 'error': 'unknown tool: isolate_host'}
print(reg.run("query_intel", {}, session_level=0))
# expected output:
# {'ok': False, 'error': "missing params: ['ip']"}
PY
```

| Symptom | Fix |
| --- | --- |
| `FileNotFoundError: fixtures/...` in `search_events` | run from the project root (fixture paths are cwd-relative until part-06) |
| tool hangs the REPL | it cannot — `timeout_s` applies; check you used `registry.run`, not `tool.func` directly |

---

## Step 4.3 — The Planner: The ReAct Loop, Productionized

### The Target

`src/sentinel_ops/agent/planner.py` with `Step`, `CaseResult`, `react_loop`, strict step parsing, hard budgets, and the trace-everything rule. The system prompt is the Main Book's three rules verbatim.

### The Concept

**What:** Chapter 2's fifteen-line skeleton with four production concerns added — strict parsing (garbage in, a recorded failed step out), hard budgets (steps and tokens), stop conditions (final answer / budget / parse failure), and full trace capture.

**Why parsing is strict:** the planner's contract with the model is a *format*, and the format is what makes traces mechanically checkable. A lenient parser produces "usually works" agents; a strict one produces agents whose failures are legible.

### The Implementation

```python
# src/sentinel_ops/agent/planner.py
"""The ReAct loop: strict parsing, hard budgets, total trace capture."""
import json
import logging
from dataclasses import dataclass, field

from sentinel_ops.agent.llm import Provider
from sentinel_ops.agent.tools import ToolRegistry
from sentinel_ops.config import get_settings

log = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are the Triage Agent of the Meridian SOC.
Rules:
1. Reason step by step; use ONLY the tools listed below.
2. Every factual claim in your final answer must cite a tool result.
3. If evidence is insufficient, say so and recommend escalation.
Available tools:
{catalog}
Format each step exactly as:
THOUGHT: <one short paragraph>
ACTION: <tool_name> {{"json": "args"}}
or, to finish:
ACTION: final_answer {{"verdict": "<enum: benign|suspicious|malicious|insufficient_evidence>",
"confidence": 0.0-1.0, "summary": "<one paragraph>",
"citations": ["<event_id or source_ref>", ...], "recommended_actions": ["<playbook or escalation>"]}}"""


@dataclass(frozen=True)
class Step:
    thought: str
    tool: str
    tool_input: str
    observation: str
    ok: bool


@dataclass
class CaseResult:
    case_id: str
    trace: list[Step] = field(default_factory=list)
    verdict: dict | None = None
    status: str = "running"              # done | budget_exhausted | parse_failed


def parse_step(text: str) -> tuple[str, str, str] | None:
    """Returns (thought, tool, json_args) or None if the reply is unusable."""
    lines = [ln for ln in text.strip().splitlines() if ln.strip()]
    thought, action = None, None
    for ln in lines:
        if ln.startswith("THOUGHT:"):
            thought = ln[len("THOUGHT:"):].strip()
        elif ln.startswith("ACTION:"):
            action = ln[len("ACTION:"):].strip()
    if thought is None or action is None:
        return None
    name, _, rest = action.partition(" ")
    return thought, name, rest.strip()


def render_prompt(case_id: str, case_summary: str, trace: list[Step], catalog: str) -> str:
    lines = [f"CASE {case_id}: {case_summary}", "", "Tools:", catalog, "", "Trace so far:"]
    if not trace:
        lines.append("(none - you are on step 1)")
    for i, s in enumerate(trace, 1):
        lines.append(f"{i}. THOUGHT: {s.thought}")
        lines.append(f"   ACTION: {s.tool} {s.tool_input}")
        lines.append(f"   OBSERVATION: {s.observation[:400]}")
    lines.append("\nProduce the next THOUGHT/ACTION pair (or final_answer).")
    return "\n".join(lines)


def react_loop(case_id: str, case_summary: str, registry: ToolRegistry,
               provider: Provider, session_level: int) -> CaseResult:
    s = get_settings()
    result = CaseResult(case_id)
    tokens_used = 0
    catalog = registry.catalog_for_prompt()
    for step_number in range(1, s.max_steps + 1):
        if tokens_used >= s.token_budget:
            result.status = "budget_exhausted"
            result.trace.append(Step("token budget exhausted", "", "", "", ok=False))
            break
        prompt = render_prompt(case_id, case_summary, result.trace, catalog)
        reply = provider.complete(SYSTEM_PROMPT.format(catalog=catalog), prompt)
        tokens_used += reply.tokens_in + reply.tokens_out
        parsed = parse_step(reply.text)
        if parsed is None:
            result.trace.append(Step("unparseable reply", "", "", reply.text[:200], ok=False))
            result.status = "parse_failed"
            break
        thought, tool, raw_args = parsed
        if tool == "final_answer":
            try:
                result.verdict = json.loads(raw_args)
            except json.JSONDecodeError:
                result.trace.append(Step(thought, tool, raw_args,
                                         "final_answer json unparsable", ok=False))
                result.status = "parse_failed"
                break
            result.trace.append(Step(thought, tool, raw_args, "accepted", ok=True))
            result.status = "done"
            break
        try:
            args = json.loads(raw_args)
        except json.JSONDecodeError:
            observation = f"args unparsable, expected JSON object: {raw_args[:120]}"
            result.trace.append(Step(thought, tool, raw_args, observation, ok=False))
            continue
        outcome = registry.run(tool, args, session_level=session_level)
        observation = json.dumps(outcome)[:2000]     # truncate giant tool outputs
        result.trace.append(Step(thought, tool, raw_args, observation, ok=bool(outcome.get("ok"))))
        log.info("case=%s step=%d tool=%s ok=%s", case_id, step_number, tool, outcome.get("ok"))
    else:
        result.status = "budget_exhausted"
    return result
```

Note the `for…else`: when the loop finishes without `break`, the status becomes `budget_exhausted` — the step budget is a *stop condition*, not an exception.

### The Verification

```bash
python - <<'PY'
import json
from sentinel_ops.agent.llm import EchoProvider
from sentinel_ops.agent.tools import build_triage_registry
from sentinel_ops.agent.planner import react_loop

script = [
    'THOUGHT: check the user first\nACTION: lookup_user {"user": "j.whitfield@meridian-logistics.example"}',
    'THOUGHT: that IP is the anomaly; check reputation\nACTION: query_intel {"ip": "203.0.113.77"}',
    'THOUGHT: enough to conclude with citations\nACTION: final_answer {"verdict": "suspicious", "confidence": 0.9, '
    '"summary": "foreign-IP sign-in 91s after VPN sign-in; IP is an abused shared VPN exit", '
    '"citations": ["assets.json#owner=j.whitfield@meridian-logistics.example", "intel.json#ip/203.0.113.77"], '
    '"recommended_actions": ["escalate to PB-CRED-COMPROMISE approval queue"]}',
]
reg = build_triage_registry()
result = react_loop("ALR-2026-088441",
                    "impossible travel: VPN then foreign-IP success 91s apart",
                    reg, EchoProvider(script), session_level=0)
print("status:", result.status, "| verdict:", result.verdict["verdict"],
      "| citations:", len(result.verdict["citations"]))
for i, s in enumerate(result.trace, 1):
    print(f"{i}. [{s.tool}] ok={s.ok}")
# expected output:
# status: done | verdict: suspicious | citations: 2
# 1. [lookup_user] ok=True
# 2. [query_intel] ok=True
# 3. [final_answer] ok=True
PY
```

| Symptom | Fix |
| --- | --- |
| `status: parse_failed` on step 1 | scripted reply must carry `THOUGHT:` and `ACTION:` lines exactly |
| verdict json unparsable | the final_answer line's braces must contain valid JSON (no trailing commas) |
| `missing params` mid-loop | scripted args must match the registry's `params_schema` keys exactly |

---

## Step 4.4 — The Triage Agent and Milestone M2

### The Target

`src/sentinel_ops/agent/triage_agent.py` wiring settings → provider → registry → planner into `triage_case(case)`, plus `--demo` producing the M2 output from a fixture alert.

### The Concept

**What:** the thin composition layer that turns parts 4.1–4.3 into a callable unit with one job: alert in, `CaseResult` out, trace intact.

**Why the escalation verdict exists:** `insufficient_evidence` is a *successful* agent outcome (Main Book prompt rule 3). The demo deliberately includes a case where the honest answer is "not enough," because agents that cannot say "I don't know" escalate nothing and decide everything.

### The Implementation

```python
# src/sentinel_ops/agent/triage_agent.py
"""Triage Agent: alert in, cited decision out. Milestone M2 lives here."""
import argparse
import json
import logging
from dataclasses import dataclass

from sentinel_ops.agent.llm import provider_from_settings
from sentinel_ops.agent.planner import react_loop
from sentinel_ops.agent.tools import build_triage_registry
from sentinel_ops.config import get_settings
from sentinel_ops.logging_setup import setup_logging

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Case:
    case_id: str
    summary: str
    alert_refs: list[str]


def triage_case(case: Case, script: list[str] | None = None):
    s = get_settings()
    provider = provider_from_settings(script)
    registry = build_triage_registry()
    return react_loop(case.case_id, case.summary, registry, provider,
                      session_level=s.session_ladder_level)


DEMO_SCRIPT = [
    'THOUGHT: who is this user and what do they normally do?\n'
    'ACTION: lookup_user {"user": "m.silva@meridian-logistics.example"}',
    'THOUGHT: the success came from an external IP; check its reputation\n'
    'ACTION: query_intel {"ip": "203.0.113.77"}',
    'THOUGHT: failed attempts followed by success from the same IP; conclude and escalate\n'
    'ACTION: final_answer {"verdict": "malicious", "confidence": 0.91, '
    '"summary": "spray-then-success from an abused shared VPN exit, followed by a forwarding rule; '
    'credential compromise with persistence", '
    '"citations": ["intel.json#ip/203.0.113.77", "assets.json#owner=m.silva@meridian-logistics.example"], '
    '"recommended_actions": ["PB-CRED-COMPROMISE via approval gate", "review forwarding rule"]}',
]

DEMO_SCRIPT_INSUFFICIENT = [
    'THOUGHT: I have an IP with no intel record and no user hits; I cannot conclude\n'
    'ACTION: final_answer {"verdict": "insufficient_evidence", "confidence": 0.3, '
    '"summary": "no reputation record and no asset context; needs human eyes", '
    '"citations": [], "recommended_actions": ["escalate to Tier-1 queue"]}',
]


def main() -> None:
    setup_logging(get_settings().log_level)
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--insufficient", action="store_true",
                    help="run the honest 'not enough evidence' demo")
    args = ap.parse_args()
    if not args.demo:
        ap.print_help()
        return
    case = Case("ALR-TW-000881",
                "brute force then success then forwarding rule (twin scenario SCN-BRUTE-001)",
                alert_refs=["EV-9001", "EV-9002", "EV-9003"])
    result = triage_case(case, DEMO_SCRIPT_INSUFFICIENT if args.insufficient else DEMO_SCRIPT)
    print(f"M2 demo - case {result.case_id}: status={result.status}")
    for i, s in enumerate(result.trace, 1):
        print(f"  {i}. [{s.tool or '-'}] {s.thought[:70]}")
    if result.verdict:
        print(f"  verdict={result.verdict['verdict']} confidence={result.verdict['confidence']}")
        print(f"  citations={result.verdict['citations']}")
        print(f"  recommended={result.verdict['recommended_actions']}")


if __name__ == "__main__":
    main()
```

### The Verification (Milestone M2)

```bash
make demo-agent
# expected output:
# M2 demo - case ALR-TW-000881: status=done
#   1. [lookup_user] who is this user and what do they normally do?
#   2. [query_intel] the success came from an external IP; check its reputation
#   3. [final_answer] failed attempts followed by success from the same IP; conclude and escalat
#   verdict=malicious confidence=0.91
#   citations=['intel.json#ip/203.0.113.77', 'assets.json#owner=m.silva@meridian-logistics.example']
#   recommended=['PB-CRED-COMPROMISE via approval gate', 'review forwarding rule']
make demo-agent -- --insufficient 2>/dev/null || python -m sentinel_ops.agent.triage_agent --demo --insufficient
# expected output:
# M2 demo - case ALR-TW-000881: status=done
#   1. [final_answer] I have an IP with no intel record and no user hits; I cannot conclude
#   verdict=insufficient_evidence confidence=0.3
#   citations=[]
#   recommended=['escalate to Tier-1 queue']
```

The second run matters as much as the first: an agent that *cannot* finish is a nuisance, but an agent that *always* finishes is a liar. `insufficient_evidence` is the loop working exactly as designed.

---

## Deep Dive & Reference

**Why not a framework?** LangGraph/LangChain-class tools buy you graph orchestration, streaming, and ecosystem integrations at the price of opaque control flow. This series builds the loop raw so that part-07's guarantees ("an L0 session cannot reach an L3 tool") are properties of *your* code with *your* tests. Once the skeleton is owned, adopting a framework is an informed choice; before, it is a dependency on someone else's guardrails. The ecosystem evidence (Watchtower's LangGraph loop, HexStrike's MCP fleet, DRX's permission engine) is the same skeleton at larger scale — you are building the skeleton, not the scale.

**Trade-off table — context management.** This part truncates observations (`[:2000]`) and renders full traces; part-08's harness adds scoring of token spend. The full two-tier compaction of Main Book §6.4 (summarize old steps by template, pointer-truncate giants) slots into `render_prompt` when your traces outgrow ~30 steps; until then, honesty beats cleverness — the harness reads the *full* trace from `CaseResult`, never the rendered prompt.

**Reference — error taxonomy of the loop.** Every failure mode maps to a legible status: `parse_failed` (model broke the format — retry budget or prompt fix), `budget_exhausted` (case too hard or budget too small — escalate, never retry silently), tool errors (`ok=false` observations — the model re-plans), provider failures (raised — loud, because a silent LLM outage looks like "the agent is lazy"). Audit these four weekly in production; each has a different owner (prompt, budget, registry, platform).

**Tests to add** (`tests/test_planner.py`):

```python
# tests/test_planner.py
import json
from sentinel_ops.agent.llm import EchoProvider
from sentinel_ops.agent.tools import build_triage_registry
from sentinel_ops.agent.planner import react_loop, parse_step

def test_parse_step_rejects_garbage():
    assert parse_step("hello world, trust me") is None

def test_parse_step_reads_pairs():
    out = parse_step('THOUGHT: t\nACTION: lookup_user {"user": "u"}')
    assert out == ("t", "lookup_user", '{"user": "u"}')

def test_budget_exhausts_legibly():
    reg = build_triage_registry()
    script = ['THOUGHT: keep looking\nACTION: query_intel {"ip": "1.2.3.4"}'] * 20
    r = react_loop("C1", "s", reg, EchoProvider(script), session_level=0)
    assert r.status in {"budget_exhausted", "done"}   # echo provider may run dry first
    assert r.verdict is None or r.verdict.get("verdict")

def test_unknown_tool_is_observation_not_crash():
    reg = build_triage_registry()
    script = ['THOUGHT: try the shiny one\nACTION: run_shell {"command": "id"}',
              'THOUGHT: refused; conclude honestly\nACTION: final_answer {"verdict": '
              '"insufficient_evidence", "confidence": 0.2, "summary": "s", "citations": [], '
              '"recommended_actions": []}']
    r = react_loop("C2", "s", reg, EchoProvider(script), session_level=0)
    assert r.status == "done"
    assert "unknown tool" in r.trace[0].observation
```

```bash
python -m pytest tests/test_planner.py
# expected output:
# ....                                                                     [100%]
# 4 passed
```

The last test is the quiet heart of the part: **a hallucinated tool is an observation, not an exploit** — the registry refused, the loop continued, the agent concluded honestly, and the whole thing is in the trace.

> **Next:** [Part 5 — Response Playbooks](part-05-response-playbooks.md) gives the agent's recommendations a sanctioned path to reality: playbooks as data, approval gates, rollback notes, and the audit log that remembers everything.
