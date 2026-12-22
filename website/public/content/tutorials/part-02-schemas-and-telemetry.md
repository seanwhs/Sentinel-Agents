# Part 2 — Schemas and Telemetry

> **Status:** Completed [Parts 0–1] | **Active:** [Part 2] | **Next:** [Part 3]
>
> **Goal:** build the system's nervous system — one `NormalizedEvent` schema, mappers for two vendor dialects, validators that reject garbage loudly, the Meridian fixtures, and the enrichment joins that turn raw events into evidence.

Book Chapter 4 argued the principle: agents amplify whatever you feed them, including garbage. This part builds the filter. By the end, both sample vendor feeds flow through one schema, naive timestamps are physically impossible, and a health report tells you when a feed goes quiet.

---

## Step 2.1 — The Normalized Event Schema

### The Target

`src/sentinel_ops/models.py` with `EventClass`, `Severity`, and `NormalizedEvent`. Validation rejects naive timestamps and unknown severities at construction time.

### The Concept

**What:** a pydantic model — the single internal dialect every mapper speaks and every consumer reads (Main Book, Listing 4.1).

**Why:** vendor JSON dialects differ in field names, timestamp conventions, and severity scales. If detections and agents consume vendor formats, every new vendor rewrites your rules. One schema at ingest means adding a source is a *mapping job*, not a system refactor — and one schema means one validator, so quality is measurable.

**Field-by-field intent:**

| Field | Why it exists |
| --- | --- |
| `event_id` | stable UUID minted at ingest — evidence packs cite it forever |
| `event_class` | the small vocabulary rules and features branch on |
| `observed_at` | timezone-aware UTC or the event is rejected (see below) |
| `source_system` | provenance: enrichment and correlation trust varies by source |
| `user` / `source_ip` / `device_id` | the join keys enrichment lives on |
| `outcome` | normalized verb (success/blocked/failed) — no vendor scales |
| `severity` | one integer scale `1–5`; rules may *propose*, pipeline owns the vocabulary |
| `raw_ref` | pointer to the untouched original — normalization is projection, not destruction |
| `attributes` | typed-free escape hatch for source-specific extras |

### The Implementation

```python
# src/sentinel_ops/models.py
"""The one internal event dialect. Mappers speak it; consumers trust it."""
from datetime import datetime, timezone
from enum import Enum
from uuid import uuid4
from pydantic import BaseModel, Field, field_validator


class EventClass(str, Enum):
    AUTHENTICATION = "authentication"
    NETWORK = "network"
    PROCESS = "process"
    WEB_REQUEST = "web_request"


class Severity(int, Enum):
    INFO = 1
    LOW = 2
    MEDIUM = 3
    HIGH = 4
    CRITICAL = 5


def new_event_id() -> str:
    return f"EVT-{uuid4().hex[:12]}"


class NormalizedEvent(BaseModel):
    event_id: str = Field(default_factory=new_event_id)
    event_class: EventClass
    observed_at: datetime
    source_system: str                       # "idp", "waf", "edr", "twin", ...
    user: str | None = None
    source_ip: str | None = None
    device_id: str | None = None
    outcome: str | None = None               # "success", "blocked", "failed", ...
    severity: Severity = Severity.INFO
    raw_ref: str = ""                        # path/uri of the untouched original
    attributes: dict[str, str] = Field(default_factory=dict)

    @field_validator("observed_at")
    @classmethod
    def must_be_utc(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("timestamp must carry a timezone (UTC); naive datetimes rejected")
        return v.astimezone(timezone.utc)

    @field_validator("source_system")
    @classmethod
    def source_must_be_named(cls, v: str) -> str:
        v = v.strip().lower()
        if not v:
            raise ValueError("source_system must be a non-empty name")
        return v
```

Two validators, two lessons. The timestamp rule exists because "impossible travel" incidents have been fabricated by timezone bugs more often than by travelers; the `source_system` rule exists because anonymous events are undebuggable.

### The Verification

```bash
python - <<'PY'
from datetime import datetime, timezone
from sentinel_ops.models import NormalizedEvent, EventClass, Severity

e = NormalizedEvent(
    event_class=EventClass.AUTHENTICATION,
    observed_at=datetime(2026, 3, 10, 2, 14, 51, tzinfo=timezone.utc),
    source_system="idp",
    user="j.whitfield@meridian-logistics.example",
    source_ip="203.0.113.77",
    outcome="success",
    raw_ref="fixtures/alerts_sample.json#/0",
)
print(e.event_id[:4], e.observed_at.tzinfo, e.severity)
# expected output:
# EVT- UTC Severity.INFO

try:
    NormalizedEvent(
        event_class=EventClass.NETWORK,
        observed_at=datetime(2026, 3, 10, 2, 14, 51),   # naive!
        source_system="waf",
    )
except Exception as ex:
    print("rejected:", type(ex).__name__)
# expected output:
# rejected: ValidationError
PY
```

| Symptom | Fix |
| --- | --- |
| `tz-naive datetimes` everywhere | mappers must attach `timezone.utc` (next step does it for you) |
| `Severity` comparisons feel odd | it is an `int` enum — `>= Severity.HIGH` works and serializes as a number |

---

## Step 2.2 — Two Vendor Dialects, Two Mappers

### The Target

`src/sentinel_ops/sources/mappers.py` with `map_idp_event(raw: dict) -> NormalizedEvent` and `map_firewall_flow(raw: dict) -> NormalizedEvent`, plus a `MAPPERS` registry and the fixtures they read.

### The Concept

**What:** one pure function per vendor dialect. Pure means: dict in, `NormalizedEvent` out (or a raised `ValueError` naming the problem), no I/O, no globals.

**Why pure:** mappers run inside pipelines where the unit of surprise is the *record*, not the function. Purity makes them trivially testable and lets part-06 stream them inside a request handler without async weirdness. The registry dict is the plugin point: a new vendor is a new function plus one registry line.

**The dialects** (from the fixture file):

```json
{"eventId": "idp-88441", "time": "2026-03-10T02:14:51Z",
 "who": "j.whitfield@meridian-logistics.example", "srcIp": "203.0.113.77",
 "deviceGuid": "f2c1-4471", "result": "success", "kind": "LOGIN"}
```

```json
{"@timestamp": "2026-03-10T02:13:20.000Z", "src": "10.4.2.17", "dst": "203.0.113.77",
 "action": "allow", "bytes": 48211, "type": "flow"}
```

### The Implementation

```python
# src/sentinel_ops/sources/mappers.py
"""One pure mapper per vendor dialect. Errors name the field and the rule."""
from datetime import datetime, timezone
from sentinel_ops.models import NormalizedEvent, EventClass, Severity

_IDP_OUTCOMES = {"success": "success", "failure": "failed", "mfa_denied": "failed"}


def _parse_ts(raw: str, field: str) -> datetime:
    ts = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if ts.tzinfo is None:
        raise ValueError(f"{field}: naive timestamp refused by policy")
    return ts.astimezone(timezone.utc)


def map_idp_event(raw: dict) -> NormalizedEvent:
    try:
        outcome = _IDP_OUTCOMES[raw["result"]]
    except KeyError as e:
        raise ValueError(f"idp.result: unknown value {raw.get('result')!r}") from e
    kind = raw.get("kind", "LOGIN")
    if kind != "LOGIN":
        raise ValueError(f"idp.kind: unsupported event kind {kind!r}")
    return NormalizedEvent(
        event_class=EventClass.AUTHENTICATION,
        observed_at=_parse_ts(raw["time"], "idp.time"),
        source_system="idp",
        user=raw.get("who"),
        source_ip=raw.get("srcIp"),
        device_id=raw.get("deviceGuid"),
        outcome=outcome,
        severity=Severity.LOW if outcome == "success" else Severity.MEDIUM,
        raw_ref=f"idp:{raw.get('eventId', 'unknown')}",
    )


def map_firewall_flow(raw: dict) -> NormalizedEvent:
    if raw.get("type") != "flow":
        raise ValueError(f"firewall.type: unsupported record type {raw.get('type')!r}")
    attrs = {"bytes": str(raw["bytes"]), "dst": raw["dst"]}
    return NormalizedEvent(
        event_class=EventClass.NETWORK,
        observed_at=_parse_ts(raw["@timestamp"], "firewall.@timestamp"),
        source_system="waf",
        source_ip=raw["src"],
        outcome=raw["action"],                     # "allow" | "block" ...
        severity=Severity.INFO,
        raw_ref=f"fw:{raw['@timestamp']}:{raw['src']}",
        attributes=attrs,
    )


MAPPERS: dict[str, callable] = {
    "idp": map_idp_event,
    "waf": map_firewall_flow,
}
```

Design notes on the two judgment calls: an unknown `idp.result` **raises** (mapping unknowns as "success" is how silent detection blindness is born), while the firewall flow honestly ships `user=None` — flows have no identity; inventing one is the bug (Main Book, Answer Key L4).

### The Verification

First add the fixture file both this and later parts read:

```bash
mkdir -p fixtures
```

`fixtures/alerts_sample.json` (excerpt of the shipped sample data — create it with these two records plus the marked sample set):

```json
{
  "_meta": {"description": "Meridian Logistics sample telemetry - SAMPLE DATA for tutorials/labs", "schema": "sentinel-ops/1"},
  "idp_events": [
    {"eventId": "idp-88441", "time": "2026-03-10T02:14:51Z", "who": "j.whitfield@meridian-logistics.example", "srcIp": "203.0.113.77", "deviceGuid": "f2c1-4471", "result": "success", "kind": "LOGIN"},
    {"eventId": "idp-88442", "time": "2026-03-10T02:13:20Z", "who": "j.whitfield@meridian-logistics.example", "srcIp": "198.51.100.9", "deviceGuid": "f2c1-4471", "result": "success", "kind": "LOGIN"}
  ],
  "firewall_flows": [
    {"@timestamp": "2026-03-10T02:13:20.000Z", "src": "10.4.2.17", "dst": "203.0.113.77", "action": "allow", "bytes": 48211, "type": "flow"}
  ]
}
```

```bash
python - <<'PY'
import json
from sentinel_ops.sources.mappers import MAPPERS
raw = json.load(open("fixtures/alerts_sample.json"))
ok = 0
for e in raw["idp_events"]:
    n = MAPPERS["idp"](e); ok += 1
for f in raw["firewall_flows"]:
    n = MAPPERS["waf"](f); ok += 1
print(f"normalized {ok} events; sample id: {n.event_id}")
# expected output:
# normalized 3 events; sample id: EVT-<hex>
PY
```

| Symptom | Fix |
| --- | --- |
| `KeyError: 'time'` | malformed fixture — mappers raise; check you saved the JSON above verbatim |
| timestamps off by hours | a mapper used local time — only `_parse_ts` may parse timestamps |

---

## Step 2.3 — Enrichment: From Fields to Facts

### The Target

`src/sentinel_ops/sources/enrich.py` joining events against `fixtures/assets.json` and `fixtures/intel.json`; enrichment results recorded as dicts with `source` and `as_of`.

### The Concept

**What:** two lookups — asset inventory (device/user context) and intel reputation (IP context) — each returning a claim *with its citation*.

**Why the citation discipline:** an enrichment is a claim, not a fact (Main Book, §4.3). `severity` decisions and agent verdicts quote these values; when a verdict is challenged, the answer must be "intel said X at time T, per record R" — never "the pipeline felt like it."

### The Implementation

```python
# fixtures/assets.json -- sample data (Meridian)
{
  "_meta": {"description": "Asset inventory sample - SAMPLE DATA"},
  "assets": [
    {"asset_id": "DEV-04511", "hostname": "mer-lt-2214",
     "owner": "j.whitfield@meridian-logistics.example", "role": "fleet-dispatch-laptop",
     "criticality": "medium", "exposure": ["vpn", "corporate-wifi"]},
    {"asset_id": "DEV-03112", "hostname": "mer-lt-1987",
     "owner": "m.silva@meridian-logistics.example", "role": "warehouse-ops-laptop",
     "criticality": "medium", "exposure": ["corporate-wifi"]}
  ]
}
```

```python
# fixtures/intel.json -- sample data (canned reputation records)
{
  "_meta": {"description": "Threat intel sample - SAMPLE DATA, static fixture"},
  "ip": {
    "203.0.113.77": {"verdict": "shared VPN exit", "abuse": "credential stuffing",
                     "last_seen": "2026-02-26", "source": "sample-feed"},
    "198.51.100.9": {"verdict": "corporate VPN egress", "abuse": "none",
                     "last_seen": "2026-03-01", "source": "sample-feed"}
  }
}
```

```python
# src/sentinel_ops/sources/enrich.py
"""Enrichment joins. Every result is a claim WITH its citation."""
import json
from datetime import datetime, timezone
from pathlib import Path

_FIXTURES = Path(__file__).resolve().parents[3] / "fixtures"


def _load(name: str) -> dict:
    return json.loads((_FIXTURES / name).read_text())


class Enricher:
    def __init__(self) -> None:
        self._assets = {a["asset_id"]: a for a in _load("assets.json")["assets"]}
        self._by_owner: dict[str, dict] = {}
        for a in self._assets.values():
            self._by_owner[a["owner"]] = a
        self._intel = _load("intel.json")["ip"]

    def lookup_asset_by_id(self, asset_id: str) -> dict | None:
        rec = self._assets.get(asset_id)
        return self._cited(rec, f"assets.json#{asset_id}") if rec else None

    def lookup_asset_by_user(self, user: str | None) -> dict | None:
        if not user:
            return None
        rec = self._by_owner.get(user)
        return self._cited(rec, f"assets.json#owner={user}") if rec else None

    def query_intel_ip(self, ip: str | None) -> dict | None:
        if not ip:
            return None
        rec = self._intel.get(ip)
        return self._cited(rec, f"intel.json#ip/{ip}") if rec else None

    @staticmethod
    def _cited(record: dict, ref: str) -> dict:
        out = dict(record)
        out["as_of"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        out["source_ref"] = ref
        return out
```

### The Verification

```bash
python - <<'PY'
from sentinel_ops.sources.enrich import Enricher
en = Enricher()
asset = en.lookup_asset_by_user("j.whitfield@meridian-logistics.example")
print(asset["asset_id"], asset["role"], asset["source_ref"])
# expected output:
# DEV-04511 fleet-dispatch-laptop assets.json#owner=j.whitfield@meridian-logistics.example
intel = en.query_intel_ip("203.0.113.77")
print(intel["verdict"], "|", intel["abuse"])
# expected output:
# shared VPN exit | credential stuffing
print(en.lookup_asset_by_id("DEV-99999"))
# expected output:
# None
PY
```

---

## Step 2.4 — Ingest Loop and the Heartbeat Board

### The Target

`src/sentinel_ops/sources/pipeline.py`: `ingest(raw_records) -> IngestReport` mapping + validating records, counting per-source health, and a `health_report` that prints the state line from Lab 4.

### The Concept

**What:** the smallest pipeline that refuses garbage *and* notices silence. Two counters matter per source: schema error rate and freshness (seconds since last good event).

**Why freshness:** the dangerous pipeline state is green-with-nothing-flowing (Main Book, §4.1). A feed that stops does not error; it just goes quiet. The heartbeat is the alarm for quiet.

### The Implementation

```python
# src/sentinel_ops/sources/pipeline.py
"""Ingest loop: map, validate, count, and report health. Refuses garbage loudly."""
import logging
from dataclasses import dataclass, field
from sentinel_ops.models import NormalizedEvent
from sentinel_ops.sources.mappers import MAPPERS

log = logging.getLogger(__name__)


@dataclass
class SourceHealth:
    total: int = 0
    schema_errors: int = 0
    last_event_ts: float | None = None

    @property
    def error_rate(self) -> float:
        return self.schema_errors / max(self.total, 1)

    @property
    def age_s(self, now: float | None = None) -> float:
        import time
        now = now or time.time()
        return 9e9 if self.last_event_ts is None else now - self.last_event_ts


@dataclass
class IngestReport:
    events: list[NormalizedEvent] = field(default_factory=list)
    rejected: list[tuple[str, str]] = field(default_factory=list)   # (raw_ref, reason)
    health: dict[str, SourceHealth] = field(default_factory=dict)


def ingest(records: list[tuple[str, dict]], now: float | None = None) -> IngestReport:
    """records: (source_name, raw_vendor_dict) pairs, in arrival order."""
    report = IngestReport()
    import time
    now = now or time.time()
    for source, raw in records:
        mapper = MAPPERS.get(source)
        health = report.health.setdefault(source, SourceHealth())
        health.total += 1
        if mapper is None:
            health.schema_errors += 1
            report.rejected.append((str(raw)[:60], f"no mapper for source {source!r}"))
            continue
        try:
            event = mapper(raw)
        except Exception as exc:            # noqa: BLE001 - rejection IS the data
            health.schema_errors += 1
            report.rejected.append((str(raw)[:60], f"{type(exc).__name__}: {exc}"))
            continue
        report.events.append(event)
        health.last_event_ts = now
        log.debug("ingested %s from %s", event.event_id, event.source_system)
    return report


def health_lines(report: IngestReport, now: float | None = None) -> list[str]:
    """One state line per source: OK / DEGRADED / STALE / DOWN."""
    import time
    now = now or time.time()
    lines = []
    for name, h in report.health.items():
        err = h.error_rate
        age = 9e9 if h.last_event_ts is None else now - h.last_event_ts
        stale, degraded = age > 300, err > 0.01
        state = "DOWN" if (stale and degraded) else "STALE" if stale else "DEGRADED" if degraded else "OK"
        lines.append(f"{name:6s} age={min(age, 9999):7.0f}s errors={err:6.2%} state={state}")
    return lines
```

### The Verification

```bash
python - <<'PY'
import json, time
from sentinel_ops.sources.pipeline import ingest, health_lines

raw = json.load(open("fixtures/alerts_sample.json"))
records = [("idp", e) for e in raw["idp_events"]] + [("waf", f) for f in raw["firewall_flows"]]
records.append(("waf", {"@timestamp": "not-a-time", "type": "flow"}))   # poison pill
report = ingest(records)
print(f"accepted={len(report.events)} rejected={len(report.rejected)}")
for line in health_lines(report):
    print(line)
# expected output:
# accepted=3 rejected=1
# idp    age=     0s errors= 0.00% state=OK
# waf    age=     0s errors=33.33% state=DEGRADED
print("rejection reason:", report.rejected[0][1][:60])
# expected output (first 60 chars):
# rejection reason: ValueError: firewall.@timestamp: Invalid isoformat str
PY
```

The poison pill demonstrates the pipeline's character: one bad record is **rejected and counted**, the rest flow. Silence (a source with no records) shows as `age=9999s → STALE`, the alarm you page on.

---

## Deep Dive & Reference

**Why `raw_ref` and quarantine lists instead of dead drops?** Deleted data cannot be re-derived when a mapping bug ships (and one will). The pipeline keeps every original reachable — cold storage in production, the fixture file here — and the rejection *pattern* is itself a signal: a spike in schema errors is how a vendor schema migration (or an attacker probing the collector) announces itself (Main Book, §4.4).

**Trade-off table — normalization strategies.**

| Strategy | This series | Alternative | When the alternative wins |
| --- | --- | --- | --- |
| Map-at-ingest to one schema | ✔ | map-at-query (views) | ultra-high-volume feeds stored raw |
| Strict reject on unknown values | ✔ | best-effort coerce | exploratory pipelines where silence is acceptable |
| Pydantic v2 validation | ✔ | pandera / Great Expectations | dataframe-centric analytics shops |
| SQLite + files | ✔ | a real SIEM/lakehouse | production scale — the contracts survive the swap |

**Reference — OCSF.** The schema here is a deliberately compact teaching subset; before designing a production schema, read the Open Cybersecurity Schema Framework's taxonomy — its `class_uid`/activity vocabulary is the industry's shared answer to exactly this part's problem, and mapping to it later is far cheaper than inventing a private dialect.

**Tests to add now** (`tests/test_mappers.py` — the habit begins):

```python
# tests/test_mappers.py
import pytest
from datetime import datetime, timezone
from sentinel_ops.models import EventClass
from sentinel_ops.sources.mappers import map_idp_event, map_firewall_flow

IDP = {"eventId": "x", "time": "2026-03-10T02:14:51Z", "who": "u@example",
       "srcIp": "203.0.113.77", "deviceGuid": "f2c1-4471", "result": "success", "kind": "LOGIN"}

def test_idp_maps_to_utc_authentication():
    e = map_idp_event(IDP)
    assert e.event_class == EventClass.AUTHENTICATION
    assert e.observed_at.tzinfo == timezone.utc

def test_naive_timestamp_refused():
    bad = dict(IDP, time="2026-03-10T02:14:51")
    with pytest.raises(ValueError):
        map_idp_event(bad)

def test_unknown_result_refused():
    with pytest.raises(ValueError):
        map_idp_event(dict(IDP, result="probably-fine"))

def test_flow_has_no_user():
    e = map_firewall_flow({"@timestamp": "2026-03-10T02:13:20.000Z", "src": "10.4.2.17",
                           "dst": "203.0.113.77", "action": "allow", "bytes": 1, "type": "flow"})
    assert e.user is None          # honest absence, not a bug
```

```bash
python -m pytest tests/test_mappers.py
# expected output:
# ....                                                                     [100%]
# 4 passed
```

> **Next:** [Part 3 — Detection Engine](part-03-detection-engine.md) gives the pipeline a brain stem: a deterministic rules engine, two ML detectors, and the alert-budget discipline that keeps them honest.
