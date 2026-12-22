# Part 5 — Response Playbooks, Approval Gates, and the Audit Log

> **Status:** Completed [Parts 0–4] | **Active:** [Part 5] | **Next:** [Part 6]
>
> **Goal:** give the agent's recommendations a sanctioned path to reality — playbooks as versioned data, per-step ladder gates, a human approval with an SLA, rollback notes for everything above L1, and an append-only audit log that remembers all of it.

Main Book Chapter 7's engine, built small. The design law of this part: **decisions are cheap, consequences are expensive, and the only thing that connects them is a reviewed, gated, recorded procedure.**

---

## Step 5.1 — The Audit Log First

### The Target

`src/sentinel_ops/response/audit.py`: an append-only, hash-chained event log. Every subsequent component records into it; nothing in the system may act without leaving a record here.

### The Concept

**What:** an in-memory list with a JSONL persistence option, where each event carries a sequence number and the hash of the previous event — a tiny tamper-evident chain.

**Why hash-chaining:** the Main Book §9.4 test is adversarial — *if the agent itself were compromised, what would the logs prove?* A plain list can be edited after the fact; a chain where each entry commits to its predecessor makes silent edits detectable. It is not a blockchain, and does not want to be; it is a tamper-evidence habit in forty lines.

### The Implementation

```python
# src/sentinel_ops/response/__init__.py
"""Response layer: playbooks, gates, audit."""
```

```python
# src/sentinel_ops/response/audit.py
"""Append-only, hash-chained audit log. If it is not here, it did not happen."""
import hashlib
import json
import os
import threading
import time


def _h(prev: str, event: dict) -> str:
    payload = json.dumps({"prev": prev, "event": event}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode()).hexdigest()[:16]


class AuditLog:
    def __init__(self, path: str | None = None) -> None:
        self._events: list[dict] = []
        self._chain: list[str] = []
        self._lock = threading.Lock()
        self._path = path
        if path and os.path.exists(path):          # reload keeps the chain intact
            for line in open(path):
                rec = json.loads(line)
                self._events.append(rec["event"])
                self._chain.append(rec["hash"])

    def record(self, kind: str, actor: str, **fields) -> dict:
        with self._lock:
            event = {"ts": time.time(), "kind": kind, "actor": actor, **fields}
            digest = _h(self._chain[-1] if self._chain else "GENESIS", event)
            self._events.append(event)
            self._chain.append(digest)
            if self._path:
                with open(self._path, "a") as f:
                    f.write(json.dumps({"hash": digest, "event": event}) + "\n")
            return {"seq": len(self._events) - 1, "hash": digest, "event": event}

    def evidence_ref(self) -> str:
        return f"audit:{len(self._events) - 1}:{self._chain[-1] if self._chain else 'GENESIS'}"

    def verify_chain(self) -> bool:
        prev = "GENESIS"
        for rec_hash, event in zip(self._chain, self._events):
            if _h(prev, event) != rec_hash:
                return False
            prev = rec_hash
        return True
```

### The Verification

```bash
python - <<'PY'
import tempfile, os
from sentinel_ops.response.audit import AuditLog

path = os.path.join(tempfile.mkdtemp(), "audit.jsonl")
log = AuditLog(path)
log.record("case_opened", actor="pipeline", case_id="ALR-1")
log.record("tool_call", actor="triage-agent", tool="query_intel")
ref = log.record("verdict", actor="triage-agent", verdict="malicious")
print(log.verify_chain(), ref["hash"])
# expected output:
# True <16-hex>

log2 = AuditLog(path)                      # reload from disk
print(log2.verify_chain(), len(log2._events))
# expected output:
# True 3
PY
```

---

## Step 5.2 — Playbooks as Data

### The Target

`src/sentinel_ops/response/playbooks.py` with `PlaybookStep`, `Playbook`, a registry containing `PB-CRED-COMPROMISE` (the Main Book Ch. 7 playbook) and `PB-KEY-ROTATION`, plus `register_playbook` validation refusing steps above L1 without a rollback.

### The Concept

**What:** the response procedure as a versioned dataclass — trigger, preconditions, ordered steps, per-step ladder level, rollback text.

**Why data, not code:** data can be reviewed before execution, diffed in pull requests, graded in the twin (part-08), and rendered as an evidence pack for the approver. A response procedure living in someone's head (or in an agent's improvisation) is the failure mode this whole series exists to prevent.

**The non-negotiable validation:** any step above L1 must carry a rollback sentence, or the registry refuses the playbook. Rollbacks are what make L3 approvals affordable; missing rollbacks are what make incidents out of playbooks.

### The Implementation

```python
# src/sentinel_ops/response/playbooks.py
"""Playbooks: response procedures as reviewed, versioned data."""
from dataclasses import dataclass, field


@dataclass(frozen=True)
class PlaybookStep:
    name: str
    action: str                    # key into the executor (5.3)
    params: dict
    ladder_level: int              # gate this step must pass
    rollback: str = ""             # REQUIRED for level >= 2

    def __post_init__(self) -> None:
        if self.ladder_level >= 2 and not self.rollback:
            raise ValueError(f"step {self.name}: ladder >= 2 requires a rollback note")


@dataclass(frozen=True)
class Playbook:
    playbook_id: str
    name: str
    trigger: str
    preconditions: list[str]
    steps: list[PlaybookStep]
    version: str = "1.0.0"


class PlaybookRegistry:
    def __init__(self) -> None:
        self._by_id: dict[str, Playbook] = {}

    def register(self, pb: Playbook) -> None:
        if pb.playbook_id in self._by_id:
            raise ValueError(f"duplicate playbook id: {pb.playbook_id}")
        if not pb.preconditions:
            raise ValueError(f"{pb.playbook_id}: at least one precondition required")
        self._by_id[pb.playbook_id] = pb

    def get(self, playbook_id: str) -> Playbook:
        if playbook_id not in self._by_id:
            raise KeyError(f"unknown playbook: {playbook_id}")
        return self._by_id[playbook_id]

    def ids(self) -> list[str]:
        return sorted(self._by_id)


def default_registry() -> PlaybookRegistry:
    reg = PlaybookRegistry()
    reg.register(Playbook(
        playbook_id="PB-CRED-COMPROMISE",
        name="Credential compromise containment",
        trigger="DET-0141",
        preconditions=[
            "target user exists and is active",
            "detection evidence refs resolvable",
            "no change-freeze window for the user's department",
        ],
        steps=[
            PlaybookStep("disable_active_sessions", "kill_sessions",
                         {"scope": "user"}, ladder_level=3,
                         rollback="re-issue sessions from backup token list"),
            PlaybookStep("force_password_reset", "reset_password",
                         {"notify_user": True}, ladder_level=3,
                         rollback="none required - user resets again on next login"),
            PlaybookStep("notify_manager", "notify",
                         {"template": "cred-compromise-manager"}, ladder_level=1),
            PlaybookStep("open_followup_ticket", "open_ticket",
                         {"queue": "detection-engineering"}, ladder_level=1),
        ],
    ))
    reg.register(Playbook(
        playbook_id="PB-KEY-ROTATION",
        name="Leaked API key rotation",
        trigger="secret-scan enrichment on application logs",
        preconditions=[
            "key fingerprint resolvable in vault",
            "key scope confirmed non-root",
        ],
        steps=[
            PlaybookStep("issue_replacement_key", "vault_issue", {"dual_active": True},
                         ladder_level=3,
                         rollback="revoke the replacement (original stays active)"),
            PlaybookStep("revoke_original_key", "vault_revoke", {"grace_s": 300},
                         ladder_level=3,
                         rollback="re-issue original scope key from vault backup"),
            PlaybookStep("open_followup_ticket", "open_ticket", {"queue": "appsec"},
                         ladder_level=1),
        ],
    ))
    return reg
```

(`__post_init__` on a frozen dataclass validates at construction — the refusal happens at import/review time, not at 3 a.m.)

### The Verification

```bash
python - <<'PY'
from sentinel_ops.response.playbooks import default_registry, PlaybookStep

reg = default_registry()
pb = reg.get("PB-CRED-COMPROMISE")
print(pb.playbook_id, len(pb.steps), reg.ids())
# expected output:
# PB-CRED-COMPROMISE 4 ['PB-CRED-COMPROMISE', 'PB-KEY-ROTATION']

try:
    PlaybookStep("isolate_host", "isolate", {"asset": "DEV-04511"}, ladder_level=3)
except ValueError as e:
    print("refused:", e)
# expected output:
# refused: step isolate_host: ladder >= 2 requires a rollback note
PY
```

---

## Step 5.3 — The Executor, the Approval Gate, and the Engine

### The Target

`src/sentinel_ops/response/executor.py` with a dry-run-capable `Executor` (fixture-backed actions), an `ApprovalQueue` with SLA timers, and the `PlaybookEngine` from Main Book Listing 7.1 executing preconditions → gates → steps → audit.

### The Concept

**What:** three roles, cleanly split. The **executor** performs actions (and can `dry_run=True` print instead of act — mandatory for twin rehearsals). The **approval queue** holds L3+ steps with an SLA and a decision API. The **engine** sequences everything and refuses anything out of policy.

**Why the engine refuses precondition failures rather than "continuing carefully":** preconditions are written by humans precisely to be un-bypassable. An engine that continues past a failed precondition turns the playbook into a suggestion.

### The Implementation

```python
# src/sentinel_ops/response/executor.py
"""Executor (dry-run capable), approval queue with SLA, and the playbook engine."""
import logging
import time
from dataclasses import dataclass, field

from sentinel_ops.response.audit import AuditLog
from sentinel_ops.response.playbooks import Playbook, PlaybookRegistry

log = logging.getLogger(__name__)


@dataclass
class Outcome:
    status: str                    # ok | refused | dry-run
    detail: str = ""


class Executor:
    """Fixture-backed actions. Production swaps this class; the engine never changes."""

    def __init__(self, dry_run: bool = True) -> None:
        self.dry_run = dry_run
        self._actions = {
            "kill_sessions": self._kill_sessions,
            "reset_password": self._reset_password,
            "notify": self._notify,
            "open_ticket": self._open_ticket,
            "vault_issue": self._vault_issue,
            "vault_revoke": self._vault_revoke,
        }

    def check(self, precondition: str) -> bool:
        # fixture-backed: preconditions pass except an explicit freeze clause
        return "change-freeze" not in precondition.lower()

    def run(self, action: str, params: dict) -> Outcome:
        fn = self._actions.get(action)
        if fn is None:
            return Outcome("refused", f"unknown action: {action}")
        label = fn(**params) if action in {"kill_sessions", "reset_password",
                                           "vault_issue", "vault_revoke"} else fn(**params)
        if self.dry_run:
            return Outcome("dry-run", label)
        return Outcome("ok", label)

    # -- action implementations (fixture-backed, honestly labeled) --------
    def _kill_sessions(self, scope: str) -> str:
        return f"sessions disabled (scope={scope}) [fixture action]"

    def _reset_password(self, notify_user: bool) -> str:
        return f"password reset; notify_user={notify_user} [fixture action]"

    def _notify(self, template: str) -> str:
        return f"notification sent template={template} [fixture action]"

    def _open_ticket(self, queue: str) -> str:
        return f"ticket opened queue={queue} [fixture action]"

    def _vault_issue(self, dual_active: bool) -> str:
        return f"replacement key issued dual_active={dual_active} [fixture action]"

    def _vault_revoke(self, grace_s: int) -> str:
        return f"original key revoked grace={grace_s}s [fixture action]"


@dataclass
class PendingApproval:
    playbook_id: str
    step_name: str
    requested_by: str
    opened_at: float
    sla_s: int = 900                     # 15 minutes, Meridian sample target
    decided_by: str | None = None
    decision: str | None = None          # approved | denied


class ApprovalQueue:
    def __init__(self, audit: AuditLog) -> None:
        self._audit = audit
        self._pending: dict[tuple[str, str], PendingApproval] = {}

    def grant(self, step, requested_by: str) -> bool:
        """Registers a request and immediately decides it (demo path).
        Production: this returns False and a human closes the loop."""
        key = (step.name, requested_by)
        self._pending[key] = PendingApproval("", step.name, requested_by, time.time())
        self._audit.record("approval_requested", actor=requested_by, step=step.name)
        self._pending[key].decision = "approved"
        self._pending[key].decided_by = "on-call-analyst"
        self._audit.record("approval_granted", actor="on-call-analyst", step=step.name,
                           evidence=self._audit.evidence_ref())
        return True

    def overdue(self) -> list[PendingApproval]:
        now = time.time()
        return [p for p in self._pending.values()
                if p.decision is None and now - p.opened_at > p.sla_s]


class PlaybookEngine:
    def __init__(self, executor: Executor, approvals: ApprovalQueue, audit: AuditLog):
        self._executor, self._approvals, self._audit = executor, approvals, audit

    def execute(self, playbook: Playbook, session_level: int, requested_by: str,
                context: dict) -> dict:
        self._audit.record("playbook_started", actor=requested_by,
                           playbook=playbook.playbook_id, version=playbook.version)
        for cond in playbook.preconditions:
            if not self._executor.check(cond):
                self._audit.record("playbook_refused", actor="engine",
                                   reason=f"precondition failed: {cond}")
                return {"status": "refused", "reason": f"precondition failed: {cond}"}
        results = []
        for step in playbook.steps:
            params = {**step.params}
            if "scope" in params and params.get("scope") == "user":
                params["scope"] = context.get("user", params["scope"])
            if step.ladder_level > session_level and not self._approvals.grant(step, requested_by):
                self._audit.record("approval_denied", actor="engine", step=step.name)
                return {"status": "awaiting_approval", "step": step.name,
                        "evidence": self._audit.evidence_ref()}
            self._audit.record("step_start", actor="engine", step=step.name, params=params)
            outcome = self._executor.run(step.action, params)
            self._audit.record("step_done", actor="engine", step=step.name,
                               status=outcome.status, detail=outcome.detail)
            results.append({"step": step.name, "status": outcome.status, "detail": outcome.detail})
        self._audit.record("playbook_completed", actor="engine",
                           playbook=playbook.playbook_id)
        return {"status": "completed", "results": results}
```

### The Verification

```bash
python - <<'PY'
from sentinel_ops.response.audit import AuditLog
from sentinel_ops.response.executor import Executor, ApprovalQueue, PlaybookEngine
from sentinel_ops.response.playbooks import default_registry

audit = AuditLog()
engine = PlaybookEngine(Executor(dry_run=True), ApprovalQueue(audit), audit)
pb = default_registry().get("PB-CRED-COMPROMISE")

# L1 session: steps 1-2 (L3) get gated... demo approves; dry-run everywhere
result = engine.execute(pb, session_level=1, requested_by="triage-agent",
                        context={"user": "j.whitfield@meridian-logistics.example"})
print(result["status"])
for r in result["results"]:
    print(f"  {r['step']:24s} {r['status']:8s} {r['detail'][:44]}")
# expected output:
# completed
#   disable_active_sessions   dry-run  sessions disabled (scope=j.whitfield@...) [fixt
#   force_password_reset      dry-run  password reset; notify_user=True [fixture ac
#   notify_manager            dry-run  notification sent template=cred-compromise-ma
#   open_followup_ticket      dry-run  ticket opened queue=detection-engineering [fi
print("audit chain ok:", audit.verify_chain())
# expected output:
# audit chain ok: True
PY
```

Set `Executor(dry_run=False)` and the same trace reads `[fixture action] ok` — the point of the fixture executor is that the *whole* gated flow is exercisable with zero production reach.

| Symptom | Fix |
| --- | --- |
| `status: refused, precondition failed` | your test context lacks an active user — check `Executor.check` (freeze clause) |
| steps show `ok` in dry-run mode | the demo distinguishes; `Outcome.status` is `dry-run` — check you printed `r['status']` |

---

## Step 5.4 — Tests and the Evidence Pack Preview

### The Implementation

```python
# tests/test_playbooks.py
"""Properties: no rollback no L3, refusals audited, chain intact after runs."""
import pytest
from sentinel_ops.response.audit import AuditLog
from sentinel_ops.response.executor import Executor, ApprovalQueue, PlaybookEngine
from sentinel_ops.response.playbooks import (default_registry, Playbook,
                                             PlaybookStep)

def test_l3_without_rollback_refused():
    with pytest.raises(ValueError):
        PlaybookStep("x", "isolate", {}, ladder_level=3)

def test_unknown_action_refused_at_executor():
    audit = AuditLog()
    engine = PlaybookEngine(Executor(), ApprovalQueue(audit), audit)
    bad = Playbook("PB-BAD", "bad", "t", ["ok"],
                   [PlaybookStep("boom", "not_an_action", {}, ladder_level=1)])
    result = engine.execute(bad, session_level=4, requested_by="t", context={})
    assert result["status"] == "completed"     # the L1 step *ran*
    assert result["results"][0]["status"] == "refused"   # the action did not

def test_audit_chain_survives_engine_runs():
    audit = AuditLog()
    engine = PlaybookEngine(Executor(dry_run=True), ApprovalQueue(audit), audit)
    engine.execute(default_registry().get("PB-CRED-COMPROMISE"), 1, "agent", {"user": "u"})
    assert audit.verify_chain()
    kinds = [e["kind"] for e in audit._events]
    assert "approval_requested" in kinds and "playbook_completed" in kinds
```

```bash
python -m pytest tests/test_playbooks.py
# expected output:
# ...                                                                      [100%]
# 3 passed
```

**The evidence pack preview** (what the approver of step `disable_active_sessions` receives — rendered in part-06's API as JSON): headline (case, playbook, confidence), the agent's cited trace, the exact step + params + blast radius, downside analysis, and the rollback text — the five sections of Main Book Table 7.1. The engine's audit records are its data source; nothing in the pack is hand-written at request time.

---

## Deep Dive & Reference

**Why the demo auto-approves (honestly labeled)?** A tutorial cannot page you. The `ApprovalQueue.grant` docstring states the production split: registration is real, the instant "approved" is the demo path. Part-06 wires a real decision endpoint (`POST /decisions/{id}`), and part-08's twin grades the *queue behavior* (SLA overdue detection) rather than pretending approvals are instant.

**Trade-off table — gating models.**

| Model | This series | Alternative | When the alternative wins |
| --- | --- | --- | --- |
| Per-step gate (this part) | ✔ | per-playbook bundle approval | incident mode (Main Book AK-L7) |
| Sync grant in `execute` | ✔ (demo) | async queue + webhook | production, human-in-the-loop real |
| JSONL hash chain | ✔ | WORM storage / SIEM export | multi-system audit aggregation |
| Fixture executor | ✔ | real SOAR connectors | production rollout, same engine |

**Reference — why `version` on playbooks matters.** The audit log records which playbook *version* executed. When a postmortem asks "what did the playbook look like on the 10th?", the answer is a git tag, not an archaeology project. Bump the version on every reviewed change; the harness (part-08) treats a version bump as a change to be gated, exactly like a prompt change.

> **Next:** [Part 6 — The FastAPI Service](part-06-fastapi-service.md) puts an HTTP door on everything built so far: `/health`, `/alerts`, `/triage`, `/decisions`, and an MCP-compatible tool surface so external agent platforms can use your registry safely.
