# Part 1 — Project Scaffolding and Tooling

> **Status:** Completed [Part 0] | **Active:** [Part 1] | **Next:** [Part 2]
>
> **Goal:** turn the empty `sentinel-ops/` directory into a typed, logged, tested Python package whose skeleton already enforces the series' discipline: configuration never hard-codes secrets, every log line is attributable, and `pytest` is green before there is anything to test.

Part 0 promised a service; services are built on scaffolds. This part creates the package, its configuration, its logging, and its test loop — the four things every later part silently assumes. Nothing here is security-specific yet; all of it is load-bearing.

---

## Step 1.1 — The Package Skeleton

### The Target

```text
sentinel-ops/
├── pyproject.toml
├── Makefile
├── README.md
└── src/sentinel_ops/__init__.py
```

`pip install -e .` succeeds, `import sentinel_ops` works from anywhere, `make test` runs.

### The Concept

**What:** a `src/`-layout package declared by `pyproject.toml` (the modern Python packaging standard) with an editable install and a `Makefile` as the muscle-memory interface.

**Why the `src/` layout:** without it, Python imports the *working directory* copy of your code, so tests pass against files that a user's `pip install` would never see — the classic "works in my repo, broken in the wheel" bug. With `src/`, the only importable copy is the installed one, so what you test is what ships.

**Analogy:** `pyproject.toml` is the building permit; `src/` is the promise that inspectors visit the actual building, not the architect's maquette.

### The Implementation

`pyproject.toml` — exact contents:

```toml
# pyproject.toml -- the single source of build truth.
[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "sentinel-ops"
version = "1.0.0"
description = "Agentic SOC triage service: telemetry, detection, agents, guardrails"
requires-python = ">=3.12"
dependencies = [
    "pydantic>=2.7",
    "pydantic-settings>=2.3",
]

[project.optional-dependencies]
api = ["fastapi>=0.111", "uvicorn[standard]>=0.30", "httpx>=0.27", "mcp>=1.2"]
ml = ["scikit-learn>=1.5", "joblib>=1.4"]
dev = ["pytest>=8.2"]

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-q --strict-markers"
```

`src/sentinel_ops/__init__.py` — the package's business card:

```python
# src/sentinel_ops/__init__.py
"""sentinel-ops: an agentic SOC triage service, built part by part."""

__version__ = "1.0.0"
```

`Makefile` — the interface you will actually type:

```make
# Makefile -- every part adds targets here; the verbs stay stable.
.PHONY: install test lint demo-detect demo-agent eval run

install:
	pip install -e ".[dev,api,ml]"

test:
	python -m pytest

lint:
	python -m compileall -q src tests

demo-detect:   ## milestone M1 (part-03)
	python -m sentinel_ops.detection.rules --demo

demo-agent:    ## milestone M2 (part-04)
	python -m sentinel_ops.agent.triage_agent --demo

eval:          ## milestone M4 (part-08)
	python -m sentinel_ops.eval.harness

run:           ## milestone M3 (part-06)
	uvicorn sentinel_ops.api.app:app --reload --port 8000
```

`README.md` — two sentences now, growth later:

```markdown
# sentinel-ops

Agentic SOC triage service built step by step in the Sentinel Agents tutorial
series. See `tutorials/part-00-introduction.md` for the map.
```

### The Verification

```bash
cd sentinel-ops
make install
python -c "import sentinel_ops; print(sentinel_ops.__version__)"
# expected output:
# 1.0.0
cd /tmp && python -c "import sentinel_ops; print('import ok from', __package__ or 'outside')"
# expected output:
# import ok from outside
```

| Symptom | Cause | Fix |
| --- | --- | --- |
| `ModuleNotFoundError: sentinel_ops` outside the repo | editable install not linked | re-run `make install` inside the venv |
| `pip` installs into system Python | venv inactive | `source .venv/bin/activate`; check `which pip` |
| `make: command not found` | minimal image | `apt-get install -y make` (or run the commands by hand) |

---

## Step 1.2 — Configuration Without Secrets

### The Target

`src/sentinel_ops/config.py` defining a `Settings` object; a `.env` file that is git-ignored; `Settings()` loading with zero environment variables set and **no secret ever in code**.

### The Concept

**What:** `pydantic-settings` turns environment variables (optionally from a `.env` file) into a typed, validated object at startup.

**Why:** configuration is where projects quietly decide to embed credentials. The rule for this series is physical: a secret may only exist in the process environment (or a secret manager), never in source, never in the repository, and never in a log line (part-07 adds the redaction net). Typed settings also fail **fast and loudly** — a bad config kills the process at boot with a named field, not at 3 a.m. in a stack trace.

**Analogy:** `Settings` is the front desk of the building: everyone (every module) gets what they need from one desk, and the desk checks IDs at the door.

### The Implementation

```python
# src/sentinel_ops/config.py
"""Typed settings. Secrets arrive via environment / .env, never in code."""
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SENTINEL_", env_file=".env", extra="ignore")

    # -- service ----------------------------------------------------------
    service_name: str = "sentinel-ops"
    log_level: str = "INFO"                 # DEBUG|INFO|WARNING|ERROR
    api_port: int = 8000

    # -- agent ------------------------------------------------------------
    provider: str = "echo"                  # "echo" (offline) | "openai-compatible"
    provider_base_url: str | None = None    # e.g. http://localhost:11434/v1
    provider_model: str = "echo-1"
    max_steps: int = 8                      # hard planner budget (part-04)
    token_budget: int = 50_000              # per-case token ceiling (part-04)

    # -- guardrails -------------------------------------------------------
    session_ladder_level: int = 0           # L0 default; part-07 formalizes
    redact_secrets: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()
```

`.env.example` — committed, documenting every variable; `.env` — git-ignored, holding real values:

```bash
# .env.example -- copy to .env and edit; NEVER commit .env
SENTINEL_LOG_LEVEL=INFO
SENTINEL_PROVIDER=echo
# SENTINEL_PROVIDER_BASE_URL=http://localhost:11434/v1
SENTINEL_SESSION_LADDER_LEVEL=0
```

`.gitignore` — create it before any secret exists, not after:

```gitignore
.venv/
.env
__pycache__/
*.pyc
.pytest_cache/
models/*.joblib
data/*.sqlite3
```

### The Verification

```bash
python - <<'PY'
from sentinel_ops.config import get_settings
s = get_settings()
print(s.service_name, s.provider, s.max_steps, s.session_ladder_level)
# expected output:
# sentinel-ops echo 8 0
PY
python - <<'PY'
# fail-fast check: a wrong type must refuse to boot
import os
os.environ["SENTINEL_MAX_STEPS"] = "eight"
try:
    from sentinel_ops.config import Settings
    Settings()
    print("BAD: invalid config accepted")
except Exception as e:
    print("rejected as expected:", type(e).__name__)
# expected output:
# rejected as expected: ValidationError
PY
```

| Symptom | Cause | Fix |
| --- | --- | --- |
| Settings edits have no effect | `@lru_cache` returns the old object | restart the process (cache is per-process by design) |
| `.env` values ignored | wrong prefix | every variable needs the `SENTINEL_` prefix |
| secret printed in a traceback | pydantic includes values in errors | keep secrets out of Settings entirely; pass credentials directly to the provider client at call time (part-04) |

---

## Step 1.3 — Logging That Can Answer Questions Later

### The Target

`src/sentinel_ops/logging_setup.py`; every future module logs through `logging.getLogger(__name__)`; log lines carry time, level, logger name, and — from part-05 — a case id.

### The Concept

**What:** stdlib logging with a structured-ish format; no third-party dependency, no global side effects at import time.

**Why:** in a SOC tool, logs are evidence. The audit trail (part-05) is the *legal* record; logs are the *operational* record — the thing you grep at 3 a.m. to answer "did the agent even try the tool call?" The format is chosen so a single line answers who/what/when without a parser.

**Analogy:** print statements are shouting into a crowd; `logging` is writing dated entries into the precinct's blotter.

### The Implementation

```python
# src/sentinel_ops/logging_setup.py
"""One place configures logging; everywhere else just getLogger(__name__)."""
import logging
import sys

FORMAT = "%(asctime)s %(levelname)-8s %(name)s %(message)s"


def setup_logging(level: str = "INFO") -> None:
    """Idempotent: safe to call from every entrypoint."""
    root = logging.getLogger("sentinel_ops")
    if root.handlers:                       # already configured
        root.setLevel(level)
        return
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(logging.Formatter(FORMAT, datefmt="%H:%M:%S"))
    root.addHandler(handler)
    root.setLevel(level)
    # third-party noise down a notch
    for noisy in ("urllib3", "httpx", "httpcore"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
```

Usage contract (used by every later part):

```python
from sentinel_ops.logging_setup import setup_logging
from sentinel_ops.config import get_settings
import logging

setup_logging(get_settings().log_level)
log = logging.getLogger(__name__)          # e.g. sentinel_ops.agent.planner
log.info("planner starting with budget steps=%d", get_settings().max_steps)
```

### The Verification

```bash
python - <<'PY'
import logging
from sentinel_ops.logging_setup import setup_logging
setup_logging("INFO")
log = logging.getLogger("sentinel_ops.demo")
log.info("hello %s", "structured world")
log.warning("levels work too")
# expected output (times vary):
# 14:02:11 INFO     sentinel_ops.demo hello structured world
# 14:02:11 WARNING  sentinel_ops.demo levels work too
PY
```

| Symptom | Cause | Fix |
| --- | --- | --- |
| duplicate log lines | handlers added twice | keep `setup_logging` idempotent (it is) and never add handlers elsewhere |
| logs invisible under uvicorn | root logger config clobbered | call `setup_logging` in the app factory (part-06), not at import |

---

## Step 1.4 — The Test Loop

### The Target

`tests/test_smoke.py`; `make test` green; the loop that every part ends with.

### The Concept

**What:** one trivial smoke test now, plus the *rule* that every part ships with tests next to it.

**Why:** the series' security posture is testable properties — "an L0 session cannot run an L3 tool", "a verdict must parse against the schema", "this fixture must never produce verdict BENIGN". Those are `assert` statements wearing uniform (part-07 leans on them entirely). The habit starts on day one with an empty test that at least proves the import graph is alive.

**Analogy:** the smoke test is the fire drill: worthless on a good day, priceless on the one that matters.

### The Implementation

```python
# tests/test_smoke.py
"""If this fails, nothing else in the series can pass. Fix it first."""
import sentinel_ops


def test_version_importable():
    assert sentinel_ops.__version__


def test_settings_defaults():
    from sentinel_ops.config import Settings
    s = Settings()
    assert s.provider == "echo"          # offline-first, always
    assert s.max_steps >= 1              # budgets are positive
    assert 0 <= s.session_ladder_level <= 4


def test_logging_is_idempotent():
    from sentinel_ops.logging_setup import setup_logging
    setup_logging("INFO")
    n = len(logging.getLogger("sentinel_ops").handlers)
    setup_logging("INFO")
    assert len(logging.getLogger("sentinel_ops").handlers) == n
```

(`import logging` at the top of that file — add it alongside the other imports.)

### The Verification

```bash
make test
# expected output:
# ......                                                                    [100%]
# 3 passed in <0.2s
```

| Symptom | Cause | Fix |
| --- | --- | --- |
| `pytest: command not found` | dev extra not installed | `pip install -e ".[dev]"` |
| test passes locally, fails in CI | cwd-dependent imports | the `src/` layout prevents this — if you see it, an import bypassed the package |

---

## Deep Dive & Reference

**Why `@lru_cache` on `get_settings`?** Settings are process constants; caching gives a single object per process so all modules agree on, say, the ladder level. Tests that need variants instantiate `Settings()` directly — the cache is for production wiring, not for experiments.

**Dependency budget.** Parts 0–7 need six runtime packages; Part 8 adds none (Docker is infra, not code). Resist the urge to add an agent framework yet — part-04 builds the loop raw so you *own* every line, and part-06's MCP surface is where third-party protocols first earn their place.

**Trade-off table — scaffold choices.**

| Choice | This series | Alternative | When the alternative wins |
| --- | --- | --- | --- |
| Packaging | `src/` + setuptools | `uv`/`hatch` backends | huge monorepos needing lockfiles per package |
| Settings | pydantic-settings | dynaconf | many environments with layered files |
| Logging | stdlib | structlog | you want JSON logs and bound context from day one |
| Tests | pytest | unittest | stdlib-only constraint |
| Make | Makefile | just / nox | cross-language monorepos |

**Reference — the rule this part leaves behind:** *no secret in code, no config in code, no print in code.* Every later listing obeys it; when you add a module, audit it against the three.

> **Next:** [Part 2 — Schemas and Telemetry](part-02-schemas-and-telemetry.md) gives the system its nervous system: one normalized schema, two vendor dialects, and validators that refuse garbage loudly.
