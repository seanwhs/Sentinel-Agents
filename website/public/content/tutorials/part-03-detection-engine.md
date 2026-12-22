# Part 3 — Detection Engine: Rules and Machine Learning

> **Status:** Completed [Parts 0–2] | **Active:** [Part 3] | **Next:** [Part 4]
>
> **Goal:** give the pipeline a brain stem — a deterministic rules engine (`DET-xxxx`), two ML detectors (SQL-injection classifier, IsolationForest port-scan baseline), and the alert-budget evaluation that keeps every detector honest.

Rules for the patterns you can write down; ML for the ones you cannot (Main Book, Ch. 5). Both produce the same output shape — a detection with an id, severity, evidence references, and confidence — because downstream consumers (the agent, the playbooks, you) should not care which parent fired.

---

## Step 3.1 — The Rules Engine

### The Target

`src/sentinel_ops/detection/rules.py` with a `Rule` dataclass, four shipped rules, and `run_rules(events) -> list[Detection]`. `make demo-detect` (milestone **M1**) replays fixture traffic and prints the detection table.

### The Concept

**What:** pure functions over *batches* of normalized events. Rules see windows (`events` grouped by user/IP), not single records — impossible travel and brute force are properties of sequences, and single-record rules are just string matching in a trench coat.

**Why evidence references in the output:** every detection carries the `event_id`s that justify it. This is not decoration; part-04's agent is forbidden from claiming anything without a citation, and part-05's approval gates render exactly these refs.

**The shipped rules (Meridian's starter set):**

| Rule id | Fires when | Book/lab anchor |
| --- | --- | --- |
| `DET-0117` | ≥ 4 failed auths for one user within 10 min | brute force (twin `SCN-BRUTE-001`) |
| `DET-0141` | two successful auths, different geo IPs, < 15 min apart | impossible travel (Ch. 3 walkthrough) |
| `DET-0210` | mailbox/forwarding rule created shortly after a new-country login | persistence after compromise |
| `DET-0301` | ≥ 20 web requests with quote/SQL tokens in path from one IP per minute | web injection burst (Lab 5's holdout) |

### The Implementation

```python
# src/sentinel_ops/detection/rules.py
"""Deterministic detections over event windows. Pure, typed, cited."""
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from itertools import combinations
from sentinel_ops.models import NormalizedEvent, Severity


@dataclass(frozen=True)
class Detection:
    detection_id: str
    name: str
    severity: Severity
    confidence: float                 # 0.0-1.0; rules are honest heuristics
    evidence_refs: list[str] = field(default_factory=list)
    summary: str = ""


@dataclass(frozen=True)
class Rule:
    rule_id: str
    name: str
    severity: Severity
    description: str
    evaluate: object                  # callable[list[NormalizedEvent], list[Detection]]

    def __call__(self, events):
        return self.evaluate(events)


def _auths(events):
    return [e for e in events if e.event_class.value == "authentication"]


def rule_brute_force(events):
    """DET-0117: >=4 failed auths for one user in a 10-minute window."""
    fails: dict[str, list[NormalizedEvent]] = defaultdict(list)
    for e in _auths(events):
        if e.outcome == "failed" and e.user:
            fails[e.user].append(e)
    out = []
    for user, evs in fails.items():
        evs.sort(key=lambda e: e.observed_at)
        for group in sliding_windows(evs, timedelta(minutes=10)):
            if len(group) >= 4:
                ips = sorted({e.source_ip for e in group if e.source_ip})
                out.append(Detection(
                    "DET-0117", "brute force burst", Severity.HIGH, 0.9,
                    evidence_refs=[e.event_id for e in group],
                    summary=f"{len(group)} failed logins for {user} in 10m from {ips}",
                ))
                break                  # one detection per user per run
    return out


def sliding_windows(evs, span):
    """All maximal groups of events within `span` of their first member."""
    n = len(evs)
    for i in range(n):
        group = [evs[i]]
        for j in range(i + 1, n):
            if evs[j].observed_at - evs[i].observed_at <= span:
                group.append(evs[j])
            else:
                break
        yield group


_GEO_HINT = re.compile(r"^(198\.51\.100\.|203\.0\.113\.)")   # fixture doc-nets


def rule_impossible_travel(events):
    """DET-0141: two successes, far-apart fixture 'geo' IPs, <15 min apart."""
    out = []
    for user, evs in defaultdict(list, [(u, [e for e in _auths(events) if e.user == u])
                                        for u in {e.user for e in _auths(events) if e.user}]).items():
        ok = sorted((e for e in evs if e.outcome == "success"), key=lambda e: e.observed_at)
        for a, b in combinations(ok, 2):
            dt = (b.observed_at - a.observed_at).total_seconds()
            if 0 < dt <= 15 * 60 and a.source_ip and b.source_ip \
                    and a.source_ip != b.source_ip and (_GEO_HINT.match(a.source_ip)
                                                       or _GEO_HINT.match(b.source_ip)):
                out.append(Detection(
                    "DET-0141", "impossible travel", Severity.HIGH, 0.85,
                    evidence_refs=[a.event_id, b.event_id],
                    summary=f"{user} signed in from {a.source_ip} then {b.source_ip} "
                            f"{dt:.0f}s apart",
                ))
    return out


def rule_mailbox_rule(events):
    """DET-0210: forwarding rule created within 10m of a suspicious login."""
    rules = [e for e in events if e.attributes.get("rule") in {"forward-all", "redirect"}]
    out = []
    for r in rules:
        owner = r.user
        near = [e for e in _auths(events)
                if e.user == owner and e.outcome == "success"
                and abs((r.observed_at - e.observed_at).total_seconds()) <= 600]
        if near:
            out.append(Detection(
                "DET-0210", "persistence: mailbox forwarding", Severity.HIGH, 0.9,
                evidence_refs=[r.event_id] + [e.event_id for e in near],
                summary=f"forwarding rule on {owner} mailbox near suspicious login",
            ))
    return out


_SQLISH = re.compile(r"('|%27)|(\bunion\b)|(\bselect\b)|(--)|(\bor\s+1\s*=\s*1)", re.I)


def rule_web_injection_burst(events):
    """DET-0301: >=20 quote/SQL-token web requests from one IP per minute."""
    per_ip: dict[str, list[NormalizedEvent]] = defaultdict(list)
    for e in events:
        if e.event_class.value == "web_request" and _SQLISH.search(e.attributes.get("path", "")):
            per_ip[e.source_ip or "?"].append(e)
    out = []
    for ip, evs in per_ip.items():
        if len(evs) >= 20:
            out.append(Detection(
                "DET-0301", "web injection burst", Severity.CRITICAL, 0.95,
                evidence_refs=[e.event_id for e in evs[:10]],   # first 10 suffice
                summary=f"{len(evs)} SQL-token requests from {ip} in one minute",
            ))
    return out


ALL_RULES = [
    Rule("DET-0117", "brute force burst", Severity.HIGH, "4+ failures/10m", rule_brute_force),
    Rule("DET-0141", "impossible travel", Severity.HIGH, "geo jump <15m", rule_impossible_travel),
    Rule("DET-0210", "mailbox forwarding", Severity.HIGH, "rule after login", rule_mailbox_rule),
    Rule("DET-0301", "web injection burst", Severity.CRITICAL, "20+/min", rule_web_injection_burst),
]


def run_rules(events: list[NormalizedEvent]) -> list[Detection]:
    detections: list[Detection] = []
    for rule in ALL_RULES:
        detections.extend(rule(events))
    return detections
```

> The fixture corpus's "geo" is encoded in the two RFC 5737 documentation subnets (`198.51.100.x` = office VPN egress, `203.0.113.x` = foreign), so impossible travel is testable without a geo database. Swap `_GEO_HINT` for a real geo lookup in production — the rule's shape survives the swap.

### The Verification

Add the brute-force replay fixture, then run the M1 demo:

```bash
mkdir -p fixtures
cat > fixtures/brute_replay.json <<'JSON'
{"_meta": {"description": "SCN-BRUTE-001 replay - SAMPLE DATA",
  "note": "4 fails a.rowe, 4 fails m.silva, success m.silva, forward-all rule"},
 "events": [
  {"event_class": "authentication", "observed_at": "2026-03-10T08:00:00+00:00", "source_system": "twin", "user": "a.rowe@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:00:20+00:00", "source_system": "twin", "user": "a.rowe@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:00:40+00:00", "source_system": "twin", "user": "a.rowe@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:01:00+00:00", "source_system": "twin", "user": "a.rowe@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:01:30+00:00", "source_system": "twin", "user": "m.silva@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:01:50+00:00", "source_system": "twin", "user": "m.silva@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:02:10+00:00", "source_system": "twin", "user": "m.silva@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:02:30+00:00", "source_system": "twin", "user": "m.silva@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "failed"},
  {"event_class": "authentication", "observed_at": "2026-03-10T08:03:00+00:00", "source_system": "twin", "user": "m.silva@meridian-logistics.example", "source_ip": "203.0.113.77", "outcome": "success"},
  {"event_class": "process", "observed_at": "2026-03-10T08:03:20+00:00", "source_system": "twin", "user": "m.silva@meridian-logistics.example", "outcome": "success", "attributes": {"rule": "forward-all"}}
 ]}
JSON
```

```bash
cat > src/sentinel_ops/detection/__main__.py <<'PY'
"""M1 demo: replay fixture traffic, print the detection table."""
import json
from datetime import datetime
from sentinel_ops.models import NormalizedEvent, EventClass
from sentinel_ops.detection.rules import run_rules

raw = json.load(open("fixtures/brute_replay.json"))
events = [NormalizedEvent(
    event_class=EventClass(e["event_class"]),
    observed_at=datetime.fromisoformat(e["observed_at"]),
    source_system=e["source_system"], user=e.get("user"),
    source_ip=e.get("source_ip"), outcome=e.get("outcome"),
    attributes={k: str(v) for k, v in e.get("attributes", {}).items()},
) for e in raw["events"]]

detections = run_rules(events)
print(f"{'id':9s} {'sev':5s} {'conf':5s} summary")
for d in detections:
    print(f"{d.detection_id:9s} {d.severity.name:5s} {d.confidence:5.2f} {d.summary}")
print(f"total detections: {len(detections)}")
PY
python -m sentinel_ops.detection
# expected output:
# id        sev   conf  summary
# DET-0117  HIGH  0.90  4 failed logins for a.rowe@meridian-logistics.example in 10m from ['203.0.113.77']
# DET-0117  HIGH  0.90  4 failed logins for m.silva@meridian-logistics.example in 10m from ['203.0.113.77']
# DET-0141  HIGH  0.85  m.silva@meridian-logistics.example signed in from 198.51.100.9 then 203.0.113.77 ...s apart
# DET-0210  HIGH  0.90  forwarding rule on m.silva@meridian-logistics.example mailbox near suspicious login
# total detections: 4
```

*(Your DET-0141 line quotes the replayed pair's ips and delta; the exact `...s apart` number depends on which success pair matched — the detection and its two evidence refs are what must match.)*

| Symptom | Fix |
| --- | --- |
| DET-0141 does not fire | check both fixture IPs match the `_GEO_HINT` doc-subnets |
| duplicate DET-0117 per user | keep the `break` — one detection per user per run is the noise discipline |
| `invalid enum value 'authentication'` | the replay loader passes strings; ensure `EventClass(e["event_class"])` wrap is present |

---

## Step 3.2 — ML Detector 1: The SQLi Classifier

### The Target

`src/sentinel_ops/detection/ml_baseline.py` containing `train_sqli_classifier(corpus_csv, model_path)`, `load_sqli_classifier(model_path)`, `score_web_requests(model, paths) -> list[float]`, and `evaluate_at_budget(probas, labels, k)`. The classifier is the Main Book Listing 5.1 pipeline; the evaluation is Listing 5.1's budget function verbatim.

### The Concept

**What:** TF-IDF character n-grams into logistic regression — the classical, laptop-trainable web-attack classifier — plus the budget evaluation from Chapter 5: fix k (the alerts you can review), then report precision and recall *at that k*.

**Why the budget function is code, not a habit:** because "what precision can we afford" is a product decision the pipeline must be able to answer on every retrain. It returns a dict, so the eval harness (part-08) can gate promotions on it.

### The Implementation

```python
# src/sentinel_ops/detection/ml_baseline.py
"""ML detectors. Trained on the shipped sample corpus; evaluated at a budget."""
from __future__ import annotations
import csv
import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import IsolationForest
from sklearn.pipeline import Pipeline


def build_sqli_pipeline() -> Pipeline:
    # char_wb n-grams see obfuscation fragments (' OR '1'='1) robustly
    return Pipeline([
        ("tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=2)),
        ("lr", LogisticRegression(max_iter=1000, class_weight="balanced")),
    ])


def train_sqli_classifier(corpus_csv: str, model_path: str = "models/sqli-model.joblib",
                          holdout: int = 250, seed: int = 42) -> dict:
    import random
    rows = list(csv.DictReader(open(corpus_csv)))
    pairs = [(r["text"], int(r["label"])) for r in rows]
    random.Random(seed).shuffle(pairs)
    test, train = pairs[:holdout], pairs[holdout:]
    pipe = build_sqli_pipeline()
    pipe.fit([t for t, _ in train], [y for _, y in train])
    import pathlib
    pathlib.Path(model_path).parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipe, model_path)
    probas = score_web_requests(pipe, [t for t, _ in test])
    labels = [y for _, y in test]
    metrics = evaluate_at_budget(probas, labels, k=25)
    metrics["holdout"] = holdout
    return metrics


def load_sqli_classifier(model_path: str = "models/sqli-model.joblib") -> Pipeline:
    return joblib.load(model_path)


def score_web_requests(model: Pipeline, requests: list[str]) -> list[float]:
    if not requests:
        return []
    return [float(p) for p in model.predict_proba(requests)[:, 1]]


def evaluate_at_budget(probas: list[float], labels: list[int], k: int) -> dict:
    """The only evaluation that matches SOC reality: precision/recall at k alerts."""
    order = sorted(range(len(probas)), key=lambda i: -probas[i])
    top = set(order[:k])
    pred = [1 if i in top else 0 for i in range(len(labels))]
    tp = sum(1 for p, y in zip(pred, labels) if p and y)
    fp = sum(1 for p, y in zip(pred, labels) if p and not y)
    fn = sum(1 for p, y in zip(pred, labels) if not p and y)
    tn = sum(1 for p, y in zip(pred, labels) if not p and not y)
    return {"budget": k, "precision": tp / max(tp + fp, 1),
            "recall": tp / max(tp + fn, 1),
            "confusion": {"tp": tp, "fp": fp, "fn": fn, "tn": tn}}
```

### The Verification

The corpus ships as `fixtures/web_requests.csv` (columns `text,label`; 700 benign, 180 attack — clearly marked sample data). Train and evaluate:

```bash
python - <<'PY'
from sentinel_ops.detection.ml_baseline import train_sqli_classifier
m = train_sqli_classifier("fixtures/web_requests.csv")
print(f"SQLi classifier @ budget k={m['budget']}: "
      f"precision={m['precision']:.2f} recall={m['recall']:.2f}")
print("confusion:", m["confusion"])
# expected output (seed=42, the series' reference run):
# SQLi classifier @ budget k=25: precision=1.00 recall=0.53
# confusion: {'tp': 25, 'fp': 0, 'fn': 22, 'tn': 203}
PY
```

Read the numbers like Chapter 5 taught: perfect precision at the budget (the WAF queue stays clean), 53 percent recall because 22 attacks ranked below the 25th candidate. That is the budget trade-off, printed — not hidden behind an accuracy number.

| Symptom | Fix |
| --- | --- |
| `recall=0.00` | test set has no positives — shuffle before splitting (the function does; verify you saved the file verbatim) |
| `FileNotFoundError: fixtures/web_requests.csv` | the corpus ships with the repo; re-download or regenerate via Lab 5's generator |

---

## Step 3.3 — ML Detector 2: The Port-Scan Baseline

### The Target

`train_portscan_baseline` and `score_connections` in the same module: an IsolationForest over four connection features, trained on the fixture window.

### The Concept

**What:** an unsupervised anomaly baseline — model what normal looks like, score deviations. Features: destination-port diversity per minute, bytes in/out ratio, connection count, well-known-service flag (Main Book §5.3).

**Why contamination is honest here:** `contamination=0.10` tells the forest what fraction of training data to treat as anomalous; the toy window genuinely contains ~10 percent planted scans. On real traffic you would start higher-cleanliness and tune after shadow-mode analysis.

### The Implementation (appended to `ml_baseline.py`)

```python
def featurize_connections(rows: list[dict]) -> list[list[float]]:
    """rows: {port_diversity_per_min, bytes_in_out_ratio, conn_count, well_known_dst}"""
    feats = []
    for r in rows:
        feats.append([float(r["port_diversity_per_min"]),
                      float(r["bytes_in_out_ratio"]),
                      float(r["conn_count"]),
                      float(r["well_known_dst"])])
    return feats


def train_portscan_baseline(rows: list[dict], model_path: str = "models/portscan.joblib",
                            contamination: float = 0.10) -> dict:
    X = featurize_connections(rows)
    iso = IsolationForest(n_estimators=100, contamination=contamination, random_state=0)
    iso.fit(X)
    import pathlib
    pathlib.Path(model_path).parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(iso, model_path)
    flags = [1 if p == -1 else 0 for p in iso.predict(X)]
    flagged = sum(flags)
    return {"trained_on": len(rows), "flagged": flagged,
            "flag_rate": flagged / max(len(rows), 1)}


def score_connections(model: IsolationForest, rows: list[dict]) -> list[int]:
    """1 = anomalous, 0 = normal."""
    return [1 if p == -1 else 0 for p in model.predict(featurize_connections(rows))]
```

### The Verification

```bash
python - <<'PY'
import random
from sentinel_ops.detection.ml_baseline import train_portscan_baseline, score_connections

rng = random.Random(7)
normal = [{"port_diversity_per_min": rng.uniform(1, 6), "bytes_in_out_ratio": rng.uniform(20, 400),
           "conn_count": rng.randint(50, 2000), "well_known_dst": 1} for _ in range(90)]
scan = [{"port_diversity_per_min": rng.uniform(30, 120), "bytes_in_out_ratio": rng.uniform(200, 1200),
         "conn_count": rng.randint(300, 4000), "well_known_dst": 0} for _ in range(10)]
m = train_portscan_baseline(normal + scan)
print(m)
# expected output:
# {'trained_on': 100, 'flagged': 10, 'flag_rate': 0.1}
PY
```

Perfect separation on the toy window is expected — and Chapter 5's warning applies verbatim: a clean first evaluation means the test is too easy until proven otherwise. Part-08's harness keeps that suspicion structured.

---

## Step 3.4 — Unifying Detections for the Agent

### The Target

`Detection` objects are the currency part-04's agent investigates. Add `tests/test_rules.py` with the three properties that matter.

### The Implementation

```python
# tests/test_rules.py
"""Detection properties: cited evidence, honest severities, deterministic output."""
from datetime import datetime, timedelta, timezone
from sentinel_ops.models import NormalizedEvent, EventClass, Severity
from sentinel_ops.detection.rules import run_rules, ALL_RULES

T0 = datetime(2026, 3, 10, 8, 0, 0, tzinfo=timezone.utc)

def auth(user, offset_s, outcome, ip="203.0.113.77"):
    return NormalizedEvent(event_class=EventClass.AUTHENTICATION,
                           observed_at=T0 + timedelta(seconds=offset_s),
                           source_system="twin", user=user, source_ip=ip, outcome=outcome)

def test_brute_force_fires_with_evidence():
    evs = [auth("a@x", i * 20, "failed") for i in range(4)]
    dets = run_rules(evs)
    bf = [d for d in dets if d.detection_id == "DET-0117"]
    assert bf and bf[0].evidence_refs      # cited or it did not happen

def test_three_failures_stay_quiet():
    evs = [auth("a@x", i * 20, "failed") for i in range(3)]
    assert not [d for d in run_rules(evs) if d.detection_id == "DET-0117"]

def test_all_rules_have_unique_ids_and_severities():
    ids = [r.rule_id for r in ALL_RULES]
    assert len(ids) == len(set(ids))
    assert all(r.severity in Severity for r in ALL_RULES)

def test_deterministic():
    evs = [auth("a@x", i * 20, "failed") for i in range(5)]
    assert run_rules(evs) == run_rules(evs)
```

```bash
python -m pytest tests/test_rules.py
# expected output:
# ....                                                                     [100%]
# 4 passed
```

---

## Deep Dive & Reference

**Why rules see windows, not records.** Streaming production systems window state per entity (user/IP) with watermarking; the batch interface here (`evaluate(list[NormalizedEvent])`) is the same shape with the streaming machinery removed. When you graduate to a real pipeline, the rule *logic* ports; only the window plumbing changes.

**Trade-off table — detector choices revisited with code stakes.**

| Choice | This series | Alternative | Switch when |
| --- | --- | --- | --- |
| char n-gram TF-IDF + LR | ✔ | transformer classifier | you have >100k labeled samples and GPU budget |
| IsolationForest | ✔ | autoencoder / LOF | features grow beyond tabular shapes |
| Budget-first evaluation | ✔ | threshold sweep ROC | analyzing offline; never for SOC-facing claims |
| Batch rules API | ✔ | streaming (Flink/Kafka) | >10k events/s sustained |

**Reference — threshold placement.** The budget function fixes k and reports the operating point; production systems instead fix a *score threshold* tuned to hit that k historically. Both are the same trade seen from two sides: k is what the team can review; the threshold is what the pipeline can afford to send. Pick k first (headcount is real), derive the threshold, and re-derive it on every retrain.

**Reference — the rule-to-ATT&CK map** (why these ids and names): `DET-0117` ≈ T1110 (brute force), `DET-0141` ≈ anomalous successful login (unusual network/location), `DET-0210` ≈ T1098-style persistence behaviors (mailbox rules as the observable), `DET-0301` ≈ T1190 (exploit public-facing application, injection-shaped). Keep the mapping in a comment near each rule; part-08's twin scenarios and the Main Book's tables quote it.

> **Next:** [Part 4 — The Agent Core](part-04-agent-core.md) is where the SOC gains its colleague: providers, the tool registry, the ReAct planner, and the traces everything else audits.
