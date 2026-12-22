# Part 6 — The FastAPI Service and the MCP Tool Surface

> **Status:** Completed [Parts 0–5] | **Active:** [Part 6] | **Next:** [Part 7]
>
> **Goal:** put an HTTP door on the system — `/health`, `/alerts`, `/triage`, `/decisions/{id}`, `/audit` — plus an MCP-compatible tool surface so external agent platforms can call your registry through a standard protocol. Milestone **M3**: `curl /triage` returns a decision with evidence refs.

Until now the system has been a library you drive from scripts. A SOC tool becomes real when other systems can call it — and when its answers carry the same evidence discipline over the wire as they do in the trace.

---

## Step 6.1 — The App Factory

### The Target

`src/sentinel_ops/api/app.py` exposing the four endpoints, built by a `create_app()` factory. Everything from parts 2–5 is a wired-in dependency; the demo provider keeps it offline by default.

### The Concept

**What:** an app factory (not a module-level `app`) so tests can build isolated instances with their own registries, queues, and audit logs — and so `uvicorn` gets exactly one configured instance.

**Why factory:** singletons across test runs leak state (a shared audit log lies about its chain). The factory is also where `setup_logging` lives, keeping part-01's promise that only one place configures logging.

**Request discipline:** every mutating endpoint returns structured results and every response carries an `audit_ref` — the same citation rule as the trace, applied to HTTP.

### The Implementation

```python
# src/sentinel_ops/api/__init__.py
"""HTTP surface."""
```

```python
# src/sentinel_ops/api/app.py
"""The sentinel-ops HTTP service. Offline-first; evidence everywhere."""
import logging
import time
from dataclasses import asdict

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from sentinel_ops.agent.triage_agent import DEMO_SCRIPT, Case, triage_case
from sentinel_ops.response.audit import AuditLog
from sentinel_ops.response.executor import ApprovalQueue, Executor, PlaybookEngine
from sentinel_ops.response.playbooks import default_registry
from sentinel_ops.logging_setup import setup_logging
from sentinel_ops.config import get_settings

log = logging.getLogger(__name__)


class TriageRequest(BaseModel):
    case_id: str = Field(min_length=3, max_length=64)
    summary: str = Field(min_length=3, max_length=2000)
    alert_refs: list[str] = Field(default_factory=list, max_length=50)


class DecisionRequest(BaseModel):
    approved: bool
    approver: str = Field(min_length=3, max_length=64)


def create_app() -> FastAPI:
    setup_logging(get_settings().log_level)
    app = FastAPI(title="sentinel-ops", version="1.0.0")

    state = {
        "audit": AuditLog(),
        "executor": Executor(dry_run=True),
        "engine": None,
        "approvals": None,
        "playbooks": default_registry(),
        "started": time.time(),
    }
    state["approvals"] = ApprovalQueue(state["audit"])
    state["engine"] = PlaybookEngine(state["executor"], state["approvals"], state["audit"])

    @app.get("/health")
    def health() -> dict:
        ok = state["audit"].verify_chain()
        return {"status": "ok" if ok else "audit-chain-corrupt",
                "uptime_s": round(time.time() - state["started"], 1),
                "audit_events": len(state["audit"]._events)}

    @app.get("/alerts")
    def alerts() -> dict:
        """Fixture-backed alert queue (part-03's detections would feed this in prod)."""
        return {"alerts": [
            {"case_id": "ALR-TW-000881",
             "summary": "brute force then success then forwarding rule (SCN-BRUTE-001)"},
            {"case_id": "ALR-2026-088441",
             "summary": "impossible travel: VPN then foreign-IP success 91s apart"},
        ], "note": "fixture-backed sample queue"}

    @app.post("/triage")
    def triage(req: TriageRequest) -> dict:
        if not req.case_id.upper().startswith("ALR"):
            raise HTTPException(status_code=422, detail="case_id must start with ALR")
        result = triage_case(Case(req.case_id, req.summary, req.alert_refs),
                             script=DEMO_SCRIPT)
        state["audit"].record("triage_completed", actor="triage-agent",
                              case_id=req.case_id, status=result.status,
                              verdict=(result.verdict or {}).get("verdict"))
        return {"case_id": req.case_id, "status": result.status,
                "verdict": result.verdict,
                "trace": [asdict(s) for s in result.trace],
                "audit_ref": state["audit"].evidence_ref()}

    @app.get("/playbooks")
    def playbooks() -> dict:
        return {"playbooks": [
            {"id": pb.playbook_id, "name": pb.name, "trigger": pb.trigger,
             "preconditions": pb.preconditions,
             "steps": [{"name": s.name, "ladder": s.ladder_level,
                        "rollback": s.rollback} for s in pb.steps]}
            for pb_id in state["playbooks"].ids()
            for pb in [state["playbooks"].get(pb_id)]
        ]}

    @app.post("/playbooks/{playbook_id}/execute")
    def execute_playbook(playbook_id: str, context: dict) -> dict:
        try:
            pb = state["playbooks"].get(playbook_id)
        except KeyError:
            raise HTTPException(status_code=404, detail=f"unknown playbook {playbook_id}")
        from sentinel_ops.config import get_settings as gs
        result = state["engine"].execute(pb, session_level=gs().session_ladder_level,
                                         requested_by="api-caller", context=context)
        return {**result, "audit_ref": state["audit"].evidence_ref()}

    @app.post("/decisions/{case_id}")
    def decide(case_id: str, req: DecisionRequest) -> dict:
        state["audit"].record("human_decision", actor=req.approver,
                              case_id=case_id, approved=req.approved)
        return {"recorded": True, "case_id": case_id,
                "audit_ref": state["audit"].evidence_ref()}

    @app.get("/audit")
    def audit() -> dict:
        return {"chain_ok": state["audit"].verify_chain(),
                "events": state["audit"]._events[-50:]}

    return app


app = create_app()
```

### The Verification

```bash
uvicorn sentinel_ops.api.app:app --port 8000 > /tmp/uvicorn.log 2>&1 &
sleep 2
curl -s localhost:8000/health
# expected output:
# {"status":"ok","uptime_s":2.1,"audit_events":0}
curl -s -X POST localhost:8000/triage -H 'content-type: application/json' \
  -d '{"case_id":"ALR-2026-088441","summary":"impossible travel 91s apart"}' \
  | python -c "import json,sys; d=json.load(sys.stdin); \
print(d['status'], d['verdict']['verdict'], d['audit_ref'][:11])"
# expected output:
# done malicious audit:N
curl -s -X POST localhost:8000/decisions/ALR-2026-088441 \
  -H 'content-type: application/json' -d '{"approved": true, "approver": "on-call-1"}'
# expected output:
# {"recorded":true,"case_id":"ALR-2026-088441","audit_ref":"audit:N:..."}
kill %1   # stop the server
```

| Symptom | Fix |
| --- | --- |
| `422 case_id must start with ALR` | input validation working as designed; adjust the request |
| duplicated log lines under uvicorn | you configured logging at import time — the factory is the only place |
| `/triage` hangs | it cannot — the echo script finishes; a real provider hangs means the *provider* timeout is misconfigured |

---

## Step 6.2 — The MCP-Compatible Tool Surface

### The Target

`src/sentinel_ops/api/mcp_surface.py`: an MCP server that exposes the registry's read-only tools to any MCP client (Claude Desktop, agent platforms, HexStrike-style fleets).

### The Concept

**What:** the Model Context Protocol is the emerging standard for exposing tools to LLM agents — an MCP *server* advertises named tools with JSON schemas, and clients discover and call them. Your `ToolRegistry` already contains everything an MCP server needs: names, descriptions, typed parameters.

**Why it matters:** the ecosystem evidence from Main Book §2.4 — HexStrike AI fronts 150+ security tools over MCP, PentestAgent ships MCP components — means an MCP surface is the difference between "our agent can use our tools" and "any agent can use our tools." The surface intentionally exposes **L0 tools only**: the protocol layer never widens the blast radius, it reuses exactly the registry's enforced one.

**How:** the `mcp` package's low-level server API; tool handlers delegate to `ToolRegistry.run` so ladder checks and structured errors apply to MCP callers identically.

### The Implementation

```python
# src/sentinel_ops/api/mcp_surface.py
"""MCP server exposing the registry's L0 tools. The protocol layer adds no powers."""
import asyncio
import json

from mcp.server import Server
from mcp.types import Tool, TextContent

from sentinel_ops.agent.tools import build_triage_registry
from sentinel_ops.logging_setup import setup_logging


def build_mcp_server() -> Server:
    setup_logging("INFO")
    registry = build_triage_registry()
    server = Server("sentinel-ops-tools")

    @server.list_tools()
    async def list_tools() -> list[Tool]:
        out = []
        for name, tool in registry._tools.items():
            if tool.ladder_level != 0:
                continue                     # L0 only, by policy
            out.append(Tool(
                name=tool.name,
                description=tool.description,
                inputSchema={"type": "object",
                             "properties": {k: {"type": "string" if v is str else "integer"}
                                            for k, v in tool.params_schema.items()},
                             "required": list(tool.params_schema)},
            ))
        return out

    @server.call_tool()
    async def call_tool(name: str, arguments: dict) -> list[TextContent]:
        outcome = registry.run(name, arguments, session_level=0)
        return [TextContent(type="text", text=json.dumps(outcome))]

    return server


if __name__ == "__main__":
    srv = build_mcp_server()
    asyncio.run(srv.run())     # stdio transport; see mcp docs for SSE/HTTP
```

### The Verification

```bash
python -c "
from sentinel_ops.api.mcp_surface import build_mcp_server
s = build_mcp_server()
print('mcp server constructed ok')"
# expected output:
# mcp server constructed ok
```

(A full MCP round-trip needs a client host process; the constructor check plus the registry's own tests cover the logic, and any MCP client — e.g. a Claude Desktop config pointing `command: python, args: [-m, sentinel_ops.api.mcp_surface]` — will discover exactly the four L0 tools.)

| Symptom | Fix |
| --- | --- |
| `ModuleNotFoundError: mcp` | `pip install -e ".[api]"` (the `mcp` extra) |
| client sees zero tools | all registry tools must be `ladder_level=0` to pass the policy filter |

---

## Step 6.3 — API Tests

### The Implementation

```python
# tests/test_api.py
"""HTTP contract: validation, evidence refs, audit chain over the wire."""
from fastapi.testclient import TestClient
from sentinel_ops.api.app import create_app

def client():
    return TestClient(create_app())

def test_health_and_audit_chain():
    c = client()
    r = c.get("/health").json()
    assert r["status"] == "ok" and r["audit_events"] == 0

def test_triage_rejects_bad_case_ids():
    c = client()
    r = c.post("/triage", json={"case_id": "XYZ-1", "summary": "s"})
    assert r.status_code == 422

def test_triage_returns_cited_verdict_and_audits():
    c = client()
    r = c.post("/triage", json={"case_id": "ALR-2026-088441",
                                "summary": "impossible travel 91s apart"}).json()
    assert r["status"] == "done"
    assert r["verdict"]["citations"], "verdict must carry citations"
    assert r["audit_ref"].startswith("audit:")
    assert c.get("/audit").json()["chain_ok"] is True

def test_unknown_playbook_404():
    c = client()
    r = c.post("/playbooks/PB-NOPE/execute", json={})
    assert r.status_code == 404
```

```bash
python -m pytest tests/test_api.py
# expected output:
# ....                                                                     [100%]
# 4 passed
```

---

## Deep Dive & Reference

**Why a fixture-backed alert queue instead of wiring detections to HTTP?** Part-03's `run_rules` is a library function over batches; production feeds `/alerts` from the store. The fixture endpoint keeps the *contract* honest (shape, fields) while staying deterministic for tests — swap the body, not the API.

**Trade-off table — service surface choices.**

| Choice | This series | Alternative | Switch when |
| --- | --- | --- | --- |
| FastAPI + TestClient | ✔ | Litestar / Flask | team-standard frameworks differ |
| Sync handlers | ✔ | async + background tasks | real provider latency dominates; offload to a queue |
| Stdio MCP server | ✔ | SSE/HTTP MCP transport | browser or multi-tenant clients |
| Ephemeral audit per app instance | ✔ | shared JSONL / DB audit | multiple workers — pass `AuditLog(path)` |

**Reference — auth is deliberately absent.** This service has *no* authentication layer, and that is a scope statement, not an omission: it must never be exposed unauthenticated. In production it sits behind your SSO gateway / mTLS mesh, and its own credentials (for provider calls) arrive via the environment (part-01). Exposing a SOC decision engine to the open internet is not a hardening task; it is a category error.

**Reference — the MCP lesson generalized.** The surface exposes L0 tools only because the *registry* is the authority and the *protocol* is a guest. The day you want MCP clients to trigger playbooks, you add an explicitly L3+ MCP tool that returns a *pending approval id* rather than executing — the protocol asks, the gate decides, the audit remembers. That pattern (propose-over-wire, execute-behind-gate) is portable to every future integration.

> **Next:** [Part 7 — Guardrails and Safety](part-07-guardrails-and-safety.md) attacks everything you have built: direct and indirect injection, tool abuse, exfiltration — then hardens it with the safety ladder, prompt guards, and secret hygiene, all proven by tests.
