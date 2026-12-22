import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Stars, Html } from "@react-three/drei";
import * as THREE from "three";
import { Gamepad2, Play, RotateCcw, Zap, Heart, Trophy, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ data */

interface AttackKind {
  id: string;
  label: string;
  short: string;
  color: string;
  mitIndex: number; // correct mitigation (0-based)
  technique: string;
  chapter: string;
}

const ATTACKS: AttackKind[] = [
  { id: "phish", label: "Phishing campaign", short: "PHISH", color: "#d4875a", mitIndex: 0, technique: "T1566", chapter: "Ch. 4 · email telemetry" },
  { id: "sqli", label: "SQL injection burst", short: "SQLI", color: "#b04a42", mitIndex: 1, technique: "T1190", chapter: "Ch. 5 · web-attack ML" },
  { id: "brute", label: "Brute-force spray", short: "BRUTE", color: "#c9a84c", mitIndex: 2, technique: "T1110", chapter: "Ch. 3 · DET-0117" },
  { id: "c2", label: "Malware C2 beacon", short: "C2", color: "#7a4dd0", mitIndex: 3, technique: "T1071", chapter: "Ch. 7 · containment playbook" },
  { id: "valid", label: "Stolen session (valid accounts)", short: "ACCT", color: "#2f9e77", mitIndex: 4, technique: "T1078", chapter: "Ch. 7 · PB-CRED-COMPROMISE" },
];

const MITIGATIONS = [
  { key: "1", name: "Email gateway: block sender, purge inbox", hint: "mail flow controls stop delivery first" },
  { key: "2", name: "WAF rule + parameterized queries", hint: "patch the injection surface at the edge and in code" },
  { key: "3", name: "Rate-limit source + enforce MFA lockout", hint: "make the spray expensive and account takeover hard" },
  { key: "4", name: "Isolate the host + block C2 egress", hint: "cut command-and-control before it acts" },
  { key: "5", name: "Revoke sessions + force credential reset", hint: "playbook PB-CRED-COMPROMISE, approval-gated" },
];

interface OrbData {
  id: number;
  kind: AttackKind;
  angle: number;      // radians, spawn direction
  spawnAt: number;    // ms timestamp
  lifetime: number;   // seconds to reach the core
  radius: number;     // spawn distance
}

interface Feedback {
  id: number;
  ok: boolean;
  title: string;
  detail: string;
  chapter: string;
}

const SPAWN_BASE_MS = 2600;
const SPAWN_MIN_MS = 1100;
const LIFETIME_START = 9.5;
const LIFETIME_MIN = 5.2;
const SPAWN_RADIUS = 11;

/* ------------------------------------------------------------ 3D pieces */

function Core({ hp }: { hp: number }) {
  const mesh = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const pulse = 1 + Math.sin(t * 2.2) * 0.06 + (hp < 40 ? Math.sin(t * 12) * 0.04 : 0);
    mesh.current.scale.setScalar(pulse);
    mesh.current.rotation.y = t * 0.4;
    ring.current.rotation.z = -t * 0.25;
    (mesh.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(t * 3) * 0.3 + (hp < 40 ? 0.8 : 0);
  });
  return (
    <group>
      <mesh ref={mesh}>
        <octahedronGeometry args={[1.15, 0]} />
        <meshStandardMaterial
          color="#1b6b7a"
          emissive="#37dcf2"
          emissiveIntensity={1.3}
          metalness={0.6}
          roughness={0.2}
        />
      </mesh>
      <mesh ref={ring} rotation={[Math.PI / 2.2, 0, 0]}>
        <torusGeometry args={[2.1, 0.05, 8, 64]} />
        <meshStandardMaterial color="#17a2b8" emissive="#17a2b8" emissiveIntensity={0.7} transparent opacity={0.7} />
      </mesh>
      <Html center distanceFactor={14} position={[0, -2.6, 0]} wrapperClass="pointer-events-none">
        <div className="whitespace-nowrap rounded-lg border border-cyan-glow/40 bg-ink-950/85 px-3 py-1 text-center font-mono text-[11px] text-cyan-glow">
          THE CORE · crown-jewel asset
        </div>
      </Html>
    </group>
  );
}

function Orb({ data, selected, onSelect, onReach }: {
  data: OrbData;
  selected: boolean;
  onSelect: (id: number) => void;
  onReach: (orb: OrbData) => void;
}) {
  const group = useRef<THREE.Group>(null!);
  const reached = useRef(false);
  useFrame(({ clock }) => {
    if (reached.current) return;
    const elapsed = clock.getElapsedTime() - data.spawnAt / 1000;
    const progress = Math.min(elapsed / data.lifetime, 1);
    const dist = data.radius * (1 - progress);
    const x = Math.cos(data.angle) * dist;
    const z = Math.sin(data.angle) * dist;
    group.current.position.set(x, 1 + Math.sin(elapsed * 3 + data.id) * 0.18, z);
    group.current.rotation.y += 0.03;
    group.current.rotation.x += 0.015;
    if (progress >= 1) {
      reached.current = true;
      onReach(data);
    }
  });
  return (
    <group ref={group}>
      <mesh
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect(data.id);
        }}
      >
        <icosahedronGeometry args={[0.62, 1]} />
        <meshStandardMaterial
          color={data.kind.color}
          emissive={data.kind.color}
          emissiveIntensity={selected ? 1.6 : 0.85}
          roughness={0.35}
        />
      </mesh>
      {selected && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.05, 0.04, 8, 32]} />
          <meshBasicMaterial color="#37dcf2" />
        </mesh>
      )}
      <Html center distanceFactor={13} position={[0, 1.15, 0]} wrapperClass="pointer-events-none">
        <div
          className="whitespace-nowrap rounded border px-1.5 py-0.5 text-center font-mono text-[10px] font-bold"
          style={{
            color: data.kind.color,
            borderColor: `${data.kind.color}66`,
            background: "rgba(11,18,32,0.82)",
          }}
        >
          {data.kind.short} · {data.kind.technique}
        </div>
      </Html>
    </group>
  );
}

function Scene({ orbs, selectedId, hp, onSelect, onReach }: {
  orbs: OrbData[];
  selectedId: number | null;
  hp: number;
  onSelect: (id: number) => void;
  onReach: (orb: OrbData) => void;
}) {
  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 10, 6]} intensity={1.1} color="#9fd8e8" />
      <pointLight position={[0, 2, 0]} intensity={2.2} color="#37dcf2" distance={9} />
      <Stars radius={90} depth={40} count={2600} factor={4} fade speed={0.6} />
      <gridHelper args={[44, 44, "#1d2c44", "#162235"]} position={[0, -0.02, 0]} />
      <Core hp={hp} />
      {orbs.map((o) => (
        <Orb key={o.id} data={o} selected={o.id === selectedId} onSelect={onSelect} onReach={onReach} />
      ))}
      {/* camera rig: gentle parallax */}
      <Rig />
    </>
  );
}

function Rig() {
  useFrame(({ camera, pointer }) => {
    camera.position.x += (pointer.x * 1.6 - camera.position.x) * 0.03;
    camera.position.y += (7.5 + pointer.y * 1.2 - camera.position.y) * 0.03;
    camera.lookAt(0, 0.6, 0);
  });
  return null;
}

/* ------------------------------------------------------------- the page */

export default function GamePage() {
  const [phase, setPhase] = useState<"ready" | "playing" | "over">("ready");
  const [orbs, setOrbs] = useState<OrbData[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hp, setHp] = useState(100);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [wave, setWave] = useState(1);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const nextId = useRef(1);
  const spawnTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearSpawner = useCallback(() => {
    if (spawnTimer.current) {
      clearInterval(spawnTimer.current);
      spawnTimer.current = null;
    }
  }, []);

  const spawnOrb = useCallback((currentWave: number) => {
    const kind = ATTACKS[Math.floor(Math.random() * ATTACKS.length)];
    const lifetime = Math.max(LIFETIME_MIN, LIFETIME_START - (currentWave - 1) * 0.55);
    setOrbs((prev) => [
      ...prev.slice(-9),
      {
        id: nextId.current++,
        kind,
        angle: Math.random() * Math.PI * 2,
        spawnAt: performance.now(),
        lifetime,
        radius: SPAWN_RADIUS,
      },
    ]);
  }, []);

  // wave + spawn loop
  useEffect(() => {
    if (phase !== "playing") {
      clearSpawner();
      return;
    }
    const waveInterval = Math.max(SPAWN_MIN_MS, SPAWN_BASE_MS - (wave - 1) * 260);
    clearSpawner();
    spawnOrb(wave);
    spawnTimer.current = setInterval(() => spawnOrb(wave), waveInterval);
    const waveTimer = setInterval(() => setWave((w) => w + 1), 20000);
    return () => {
      clearSpawner();
      clearInterval(waveTimer);
    };
  }, [phase, wave, clearSpawner, spawnOrb]);

  const endGame = useCallback(() => {
    setPhase("over");
    setOrbs([]);
    setSelectedId(null);
  }, []);

  const onReach = useCallback(
    (orb: OrbData) => {
      setOrbs((prev) => prev.filter((o) => o.id !== orb.id));
      if (selectedId === orb.id) setSelectedId(null);
      setHp((h) => {
        const next = h - 15;
        if (next <= 0) endGame();
        return Math.max(next, 0);
      });
      setStreak(0);
      setFeedback({
        id: Date.now(),
        ok: false,
        title: `Breach: ${orb.kind.label} reached the core`,
        detail: `In the books this is the moment an alert becomes an incident. ${orb.kind.technique} should have been caught at triage — the Sentinel Loop exists so nothing reaches the core unseen.`,
        chapter: orb.kind.chapter,
      });
    },
    [selectedId, endGame],
  );

  const applyMitigation = useCallback(
    (mitIndex: number) => {
      setOrbs((prev) => {
        if (prev.length === 0) return prev;
        const target =
          (selectedId !== null ? prev.find((o) => o.id === selectedId) : undefined) ??
          prev.reduce((nearest, o) => (o.lifetime < nearest.lifetime ? o : nearest), prev[0]);
        const correct = target.kind.mitIndex === mitIndex;
        const mit = MITIGATIONS[mitIndex];
        if (correct) {
          const points = 100 * wave + streak * 25;
          setScore((s) => s + points);
          setStreak((s) => s + 1);
          setFeedback({
            id: Date.now(),
            ok: true,
            title: `Contained: ${target.kind.label}`,
            detail: `${mit.name} — ${mit.hint}. The agent proposed, the guardrail-gated playbook executed, the evidence pack recorded it.`,
            chapter: target.kind.chapter,
          });
        } else {
          const right = MITIGATIONS[target.kind.mitIndex];
          setHp((h) => {
            const next = h - 8;
            if (next <= 0) endGame();
            return Math.max(next, 0);
          });
          setStreak(0);
          setFeedback({
            id: Date.now(),
            ok: false,
            title: "Wrong playbook for this attack",
            detail: `${target.kind.label} is met by: ${right.name}. (${right.hint}.) Route actions by blast radius — that is Chapter 7's whole argument.`,
            chapter: target.kind.chapter,
          });
        }
        setSelectedId(null);
        return prev.filter((o) => o.id !== target.id);
      });
    },
    [selectedId, streak, wave, endGame],
  );

  // keyboard 1-5
  useEffect(() => {
    if (phase !== "playing") return;
    const onKey = (e: KeyboardEvent) => {
      const idx = MITIGATIONS.findIndex((m) => m.key === e.key);
      if (idx >= 0) {
        e.preventDefault();
        applyMitigation(idx);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, applyMitigation]);

  const start = () => {
    setOrbs([]);
    setHp(100);
    setScore(0);
    setStreak(0);
    setWave(1);
    setFeedback(null);
    setSelectedId(null);
    setPhase("playing");
  };

  const selectedOrb = useMemo(() => orbs.find((o) => o.id === selectedId) ?? null, [orbs, selectedId]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant="cyan" className="mb-3">
            <Gamepad2 className="mr-1.5 h-3.5 w-3.5" /> React Three Fiber · educational simulation
          </Badge>
          <h1 className="text-2xl font-bold text-white lg:text-3xl">Packet Defense — Sentinel Arena</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-300">
            Attacks fly at your crown-jewel core. Click an attack to target it, then fire the
            mitigation that the books prescribe (keys <kbd className="rounded border border-ink-500 bg-ink-700 px-1 text-cyan-glow">1</kbd>–
            <kbd className="rounded border border-ink-500 bg-ink-700 px-1 text-cyan-glow">5</kbd>).
            Right playbook: contained, points, a lesson from the chapter. Wrong playbook or a
            breach: damage, and the correct answer anyway. That is how the SOC teaches.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center lg:gap-6">
          <Stat icon={<Trophy className="h-4 w-4 text-yellow-300" />} label="SCORE" value={score} />
          <Stat icon={<Zap className="h-4 w-4 text-cyan-glow" />} label="WAVE" value={wave} />
          <Stat icon={<Heart className="h-4 w-4 text-red-300" />} label="CORE HP" value={hp} />
        </div>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-ink-600 bg-ink-950" style={{ minHeight: 420 }}>
        <div className="h-[62vh] min-h-[420px] w-full">
          <Canvas camera={{ position: [0, 7.5, 15], fov: 52, near: 0.1, far: 200 }} dpr={[1, 1.75]}>
            <Scene orbs={orbs} selectedId={selectedId} hp={hp} onSelect={setSelectedId} onReach={onReach} />
          </Canvas>
        </div>

        {phase === "ready" && (
          <Overlay>
            <ShieldCheck className="h-10 w-10 text-cyan-glow" />
            <p className="mt-3 text-xl font-bold text-white">Defend the core</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-300">
              Five attack classes, five mitigations — exactly the routing matrix the Main
              Book teaches. Target an attack, apply its mitigation before it lands.
            </p>
            <Button variant="glow" size="lg" className="mt-5" onClick={start}>
              <Play className="h-5 w-5" /> Start wave 1
            </Button>
          </Overlay>
        )}
        {phase === "over" && (
          <Overlay>
            <p className="text-3xl font-bold text-red-300">Core compromised</p>
            <p className="mt-2 text-ink-200">
              Final score <span className="font-bold text-cyan-glow">{score}</span> · reached wave{" "}
              <span className="font-bold text-white">{wave}</span>
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-300">
              Every breach is a lesson the books wrote first — rerun the arena, then reread
              Chapter 7 on routing actions by blast radius.
            </p>
            <Button variant="glow" size="lg" className="mt-5" onClick={start}>
              <RotateCcw className="h-5 w-5" /> Run it again
            </Button>
          </Overlay>
        )}
      </div>

      {/* mitigation deck */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {MITIGATIONS.map((m, i) => {
          const isCorrectNow = selectedOrb ? selectedOrb.kind.mitIndex === i : null;
          return (
            <button
              key={m.key}
              onClick={() => applyMitigation(i)}
              disabled={phase !== "playing"}
              className={cn(
                "rounded-xl border p-3 text-left transition-colors disabled:opacity-40",
                isCorrectNow === true
                  ? "border-emerald-400/60 bg-emerald-400/10"
                  : isCorrectNow === false
                    ? "border-ink-600 bg-ink-800/50 opacity-70"
                    : "border-ink-600 bg-ink-800/50 hover:border-cyan-glow/40",
              )}
            >
              <p className="flex items-center gap-2 text-xs font-bold text-cyan-glow">
                <kbd className="rounded border border-ink-500 bg-ink-700 px-1.5 py-0.5 font-mono">{m.key}</kbd>
                MITIGATION
              </p>
              <p className="mt-1.5 text-sm font-medium leading-5 text-white">{m.name}</p>
              <p className="mt-1 text-[11px] leading-4 text-ink-400">{m.hint}</p>
            </button>
          );
        })}
      </div>

      {/* feedback */}
      {feedback && (
        <div
          key={feedback.id}
          className={cn(
            "mt-4 rounded-xl border p-4",
            feedback.ok ? "border-emerald-400/50 bg-emerald-400/10" : "border-signal-orange/50 bg-signal-orange/10",
          )}
        >
          <p className={cn("text-sm font-bold", feedback.ok ? "text-emerald-300" : "text-signal-orange")}>
            {feedback.title}
          </p>
          <p className="mt-1 text-sm leading-6 text-ink-100/90">{feedback.detail}</p>
          <p className="mt-1 text-xs text-ink-400">Where this lives in the books: {feedback.chapter}</p>
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-ink-600 bg-ink-800/60 px-4 py-2.5">
      <p className="flex items-center justify-center gap-1.5 text-[10px] font-semibold tracking-wider text-ink-300">
        {icon} {label}
      </p>
      <p className="mt-0.5 text-xl font-bold text-white">{value}</p>
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-ink-950/78 p-6 text-center backdrop-blur-[2px]">
      {children}
    </div>
  );
}
