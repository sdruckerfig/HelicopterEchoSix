import {
  challenge,
  initialClock,
  level,
  recordKey,
  type Difficulty,
} from "./challenge";
import { Dynamics } from "./dynamics";
import { Combat } from "./combat";
export const step = 1 / 60;
export const clamp = (a: number, l = 0, h = 1) => Math.min(h, Math.max(l, a));
export const mix = (a: number, b: number, r: number) => a + (b - a) * r;
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const powers = [
  "Sonic pulse",
  "Ghost mode",
  "Tempest",
  "Gravity break",
  "Chrono shift",
];
export const areas = [
  "Storm fjord",
  "Solstice keys",
  "Glacier pass",
  "Meridian city",
];
export const flights = [
  {
    name: "Black Rain",
    area: 0,
    brief:
      "Launch through the falls. Rescue the evacuation train and escape the Curator.",
  },
  {
    name: "Glass Tide",
    area: 1,
    brief:
      "Cross the islands, phase through tidal gates and evacuate three crews.",
  },
  {
    name: "White Current",
    area: 2,
    brief: "Harvest lightning in the ice fields. Break the drone blockade.",
  },
  {
    name: "Night Circuit",
    area: 3,
    brief:
      "Beat the city clock. Use Gravity Break to corner and Chrono Shift to slip through.",
  },
  {
    name: "Free Flight",
    area: 0,
    brief: "Explore the frontier. Find amber flight recorders.",
  },
  {
    name: "Arcade",
    area: 3,
    brief: "Endless pursuit. Each gate adds time. Disperse swarms for points.",
  },
  {
    name: "Daily Challenge",
    area: 1,
    brief: "One route every UTC day. Race the storm before the clock runs out.",
  },
];
export const day = () => Math.floor(Date.now() / 86400000);
export type Pose = {
  x: number;
  y: number;
  d: number;
  yaw: number;
  bank: number;
  pitch: number;
};
export type Input = {
  thrust: number;
  turn: number;
  lift: number;
  burn: boolean;
  fire?: boolean;
};
export type RecordData = {
  score: number;
  time: number;
  rank: string;
  path: number[][];
};
export function defaults() {
  return {
    credits: 0,
    xp: 0,
    finish: 0,
    profile: 0,
    completed: [] as number[],
    upgrades: [0, 0, 0],
    records: {} as Record<string, RecordData>,
    secrets: [] as string[],
    quality: 0,
    sensitivity: 1,
    left: false,
    size: 1,
    opacity: 0.88,
    altitude: false,
    volume: 0.78,
    music: 0.58,
    voice: true,
    radioVolume: 1,
    subs: true,
    haptic: true,
    touch: false,
    assist: true,
    difficulty: 1,
    camera: 0,
    ghost: true,
    muted: false,
  };
}
export type Save = ReturnType<typeof defaults>;
export function read(): Save {
  try {
    return {
      ...defaults(),
      ...JSON.parse(localStorage.getItem("x6-v1") || "{}"),
    };
  } catch {
    return defaults();
  }
}
export function save(s: Save) {
  try {
    localStorage.setItem("x6-v1", JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
export function spine(d: number, area: number) {
  const k = [1, 1.22, 0.86, 1.35][area];
  return (
    (Math.sin(d / 395) * 103 + Math.sin(d / 156) * 30) *
    clamp((d - 150) / 900) *
    k
  );
}
export function ground(x: number, d: number, a: number) {
  const offset = Math.abs(x - spine(d, a));
  const bank = Math.max(0, offset - 74 - 17 * Math.cos(d * 0.011));
  const h =
    bank *
    (0.93 +
      0.29 * Math.sin(d * 0.023 + x * 0.018) +
      0.22 * Math.cos(d * 0.043 - x * 0.041) +
      0.09 * Math.sin(d * 0.22 + x * 0.26));
  if (a === 1)
    return Math.max(
      0,
      Math.min(
        bank * 0.55,
        42 +
          34 * Math.sin(x * 0.025 + d * 0.013) +
          33 * Math.sin(d * 0.026) -
          17,
      ),
    );
  if (a === 3) return Math.min(4, h);
  return Math.min(h, 230 + 55 * Math.sin(x * 0.035 + d * 0.008));
}
export type Gate = {
  x: number;
  y: number;
  d: number;
  kind: string;
  title: string;
};
export function route(mode: number, a: number, seed: number) {
  const gates: Gate[] = [];
  function add(
    d: number,
    kind = "gate",
    title = "Follow the canyon",
    dx = 0,
    y = 22,
  ) {
    gates.push({ x: spine(d, a) + dx, d, y, kind, title });
  }
  if (mode === 0) {
    add(370, "falls", "Fly through the waterfall", 0, 19);
    for (let i = 0; i < 9; i++)
      add(
        855 + i * 510,
        "gate",
        i < 2 ? "Race the canyon" : "Intercept the evacuation train",
        Math.sin(i) * 18,
        20 + Math.cos(i) * 7,
      );
    add(5610, "rescue", "Reach the evacuation train", 0, 15);
    add(6200, "A", "Cross the blue ring to record it", -23);
    add(6350, "B", "Synchronize the amber ring", 23);
    add(6960, "machine", "Approach the signal");
    for (let i = 0; i < 9; i++)
      add(
        7400 + 465 * i,
        i === 8 ? "end" : "escape",
        "Escape the collapsing pass",
        15 * Math.sin(i),
        18,
      );
  } else if (mode !== 4) {
    const count = mode === 5 ? 25 : 24;
    for (let i = 0; i < count; i++) {
      let kind = "gate",
        title = "Race the markers";
      if (mode === 1 && i % 6 === 2) {
        kind = "barrier";
        title = "Phase through the energy barrier";
      }
      if (mode === 1 && [5, 12, 21].includes(i)) {
        kind = "rescue";
        title = "Collect the stranded crew";
      }
      if (mode === 2 && i % 4 === 1) {
        kind = "storm";
        title = "Charge Tempest inside the lightning";
      }
      if ((mode === 2 || mode === 5) && i % 4 === 3) {
        kind = "swarm";
        title = "Clear the drone swarm";
      }
      if (mode === 3 && i % 4 === 2) {
        kind = "turn";
        title = "Use Gravity Break to bank";
      }
      if (mode === 3 && i % 4 === 3) {
        kind = "slow";
        title = "Chrono Shift through traffic";
      }
      if (i === count - 1 && mode !== 5) {
        kind = "end";
        title = "Cross the finish";
      }
      add(
        390 + i * 472,
        kind,
        title,
        Math.sin(i * 2.3 + seed) * 34,
        20 + 12 * Math.sin(i + seed),
      );
    }
  }
  return gates;
}
export function pose(p: Pose): Pose {
  return { x: p.x, y: p.y, d: p.d, yaw: p.yaw, bank: p.bank, pitch: p.pitch };
}
export function sample(path: number[][], time: number) {
  const idx = clamp(Math.floor(time * 5), 0, path.length - 1),
    a = path[idx],
    b = path[idx + 1] || a;
  if (!a) return;
  const [x, y, d, yaw, bank, pitch] = a.map((v, i) =>
    mix(v, b[i], clamp(time * 5 - idx)),
  );
  return { x, y, d, yaw, bank, pitch };
}
export class Flight implements Pose {
  load = 1;
  dynamics = new Dynamics();
  combat: Combat;
  x = 0;
  y = 2.1;
  d = 0;
  yaw = 0;
  bank = 0;
  pitch = 0;
  speed = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  alt = 21;
  rpm = 0;
  time = 0;
  world = 0;
  tick = 0;
  score = 0;
  combo = 1;
  energy = 100;
  health = 100;
  boost = 0;
  index = 0;
  clock = 0;
  ended = "";
  key = "";
  rank = "";
  reward = 0;
  pb = false;
  mode: number;
  area: number;
  gates: Gate[];
  history: Pose[] = [];
  echo: Pose[] = [];
  echoIndex = 0;
  path: number[][] = [];
  cool = 0;
  echoCool = 0;
  phase = 0;
  slow = 0;
  gravity = 0;
  tempest = 0;
  pulse = 0;
  pulseCool = 0;
  special = 0;
  lock = 0;
  hit = 0;
  ringTick = -1;
  synced = false;
  second = false;
  shot = false;
  launched = false;
  collected = new Set<number>();
  near = false;
  showMachine = false;
  retired = 0;
  shower = 0;
  manual = 0;
  best?: RecordData;
  readonly difficulty: Difficulty;
  private seed = 0;
  slalom: -1 | 0 | 1 = 0;
  speedGate = 0;
  private swarm = false;
  trim = 0;
  clean = 0;
  misses = 0;
  strikes = 0;
  retries = 0;
  echoRetries = 0;
  missedTurns = 0;
  missedSpeed = 0;
  terrainHits = 0;
  failure = "";
  get apertureX() {
    return (this.target?.x ?? 0) + 32 * this.slalom;
  }
  get apertureRadius() {
    return this.difficulty === 2 ? 14 : 18;
  }
  get onSpeed() {
    return Math.round(this.speed * 3.6) >= this.speedGate;
  }
  get hasSwarm() {
    // Some callers move the aircraft to a gate for practice before select().
    return (
      this.swarm ||
      this.target?.kind === "swarm" ||
      (this.mode === 0 && [15, 18, 21].includes(this.index))
    );
  }
  constructor(
    public data: Save,
    m: number,
    a: number,
    public event: (key: string) => void,
    seed = day(),
  ) {
    this.mode = m;
    this.difficulty = m === 4 ? 0 : level(data.difficulty);
    this.seed = m === 6 ? seed : 0;
    this.combat = new Combat(this);
    this.area = m === 6 ? seed % 4 : a;
    this.key = recordKey(m, this.difficulty, seed);
    this.best = data.records[this.key];
    this.gates = route(m, this.area, m === 6 ? seed : 0);
    this.clock = initialClock(m, this.difficulty);
    if (m !== 0) {
      this.y = 21;
      this.d = 70;
      this.rpm = 1;
      this.launched = true;
    }
    this.select();
  }
  get target() {
    return this.gates[this.index] as Gate | undefined;
  }
  get burnReady() {
    return this.mode !== 0 || this.index > 0;
  }
  get echoReady() {
    return this.mode !== 0 || this.index >= 11;
  }
  get ghost() {
    return this.echo[this.echoIndex];
  }
  get distance() {
    const g = this.target;
    return g ? Math.hypot(this.apertureX - this.x, g.d - this.d) : 0;
  }
  get storm() {
    return (
      this.mode === 2 ||
      (this.mode === 0 && this.d > 6700) ||
      (this.area === 0 && Math.sin(this.world * 0.096) > -0.35)
    );
  }
  get canCycle() {
    return this.mode >= 4;
  }
  get available() {
    return this.mode === 4
      ? [
          0,
          ...(this.data.completed.includes(0) ? [1] : []),
          ...(this.data.completed.includes(1) ? [2] : []),
          ...(this.data.completed.includes(2) ? [3, 4] : []),
        ]
      : [0, 1, 2, 3, 4];
  }
  select() {
    const g = this.target;
    const task = challenge(
      this.mode,
      this.difficulty,
      this.index + this.retired,
      g?.kind ?? "",
      this.seed,
    );
    this.trim = 0;
    this.slalom = task.bank;
    if (
      this.slalom &&
      g &&
      Math.abs(this.apertureX - spine(g.d, this.area)) > 54
    )
      this.slalom = this.slalom === 1 ? -1 : 1;
    this.speedGate = task.speed;
    this.swarm = task.swarm;
    this.special =
      ({ barrier: 1, storm: 2, turn: 3, slow: 4 } as Record<string, number>)[
        this.target?.kind || ""
      ] || 0;
  }
  cycle() {
    if (this.canCycle)
      this.special =
        this.available[
          (this.available.indexOf(this.special) + 1) % this.available.length
        ];
  }
  secret(n: number) {
    const d = n * 1100 + 700;
    return { x: spine(d, this.area) + (n % 2 ? 56 : -56), d, y: 31 };
  }
  action(key: string) {
    if (this.ended) return;
    if (key === "fire") return this.combat.trigger();
    if (key === "chaff" || key === "flares")
      return this.combat.defend(key === "chaff" ? 0 : 1);
    if (
      key === "echo" &&
      this.echoReady &&
      this.echoCool <= 0 &&
      this.history.length
    ) {
      this.echo = this.history.map(pose);
      this.echoIndex = 0;
      this.echoCool =
        this.target?.kind === "B" ? 6 : 11 - this.data.upgrades[1];
      this.event("echo");
    } else if (key === "pulse" && this.pulseCool <= 0) {
      this.pulse = 0.9;
      this.pulseCool = 2;
      this.event("pulse");
    } else if (key === "special" && this.cool <= 0) {
      if (this.special === 0) {
        this.action("pulse");
        return;
      }
      this.cool = 5;
      if (this.special === 1) this.phase = 4;
      if (this.special === 2) {
        if (this.storm || this.target?.kind === "storm") {
          this.tempest = 9;
          this.energy = 100;
          this.echoCool = 0;
        } else {
          this.cool = 0;
          this.event("noStorm");
          return;
        }
      }
      if (this.special === 3) this.gravity = 3;
      if (this.special === 4) this.slow = 4;
      this.event("special");
    }
  }
  damage(cause = "Terrain impact") {
    if (this.phase || this.hit > 0) return;
    this.strikes++;
    if (cause === "Terrain impact") this.terrainHits++;
    this.health -= [16, 23, 34][this.difficulty] - this.data.upgrades[2] * 2;
    if (this.health <= 0) this.failure = cause;
    this.combo = 1;
    this.hit = 1.65;
    this.event("hit");
    if (this.health <= 0) this.finish(false);
  }
  private check(success: boolean, reason: string, perfect = false) {
    if (success) {
      this.clean++;
      this.score += Math.round(this.combo * (perfect ? 700 : 400));
      this.energy = clamp(this.energy + 10, 0, 100);
      this.event(perfect ? "bullseye" : "precision");
    } else {
      this.misses++;
      if (reason === "Missed the opening") this.missedTurns++;
      if (reason === "Too slow at the speed gate") this.missedSpeed++;
      this.combo = 1;
      this.damage(reason);
      if (!this.ended)
        this.event(
          reason === "Missed the opening"
            ? "wallHit"
            : reason === "Too slow at the speed gate"
              ? "tooSlow"
              : "swarmHit",
        );
    }
  }
  finish(success: boolean) {
    if (this.ended) return;
    this.ended = success ? "complete" : "lost";
    this.rank = success
      ? this.time < 182 && this.health >= 80
        ? "Platinum"
        : this.time < 224
          ? "Gold"
          : this.time < 280
            ? "Silver"
            : "Bronze"
      : "Bronze";
    if (success && this.difficulty) {
      const faults = this.strikes + this.retries;
      const par = this.mode === 0 ? 190 : 193;
      this.rank =
        this.time < par && !faults && !this.misses
          ? "Platinum"
          : this.time < par + 30 && faults <= 1 && this.misses <= 1
            ? "Gold"
            : faults <= 3 && this.time < par + 65
              ? "Silver"
              : "Bronze";
      this.score += this.clean * (this.difficulty === 2 ? 600 : 250);
    }
    this.score = Math.floor(
      this.score +
        (success ? this.health * 25 + Math.max(0, 315 - this.time) * 55 : 0),
    );
    this.reward = Math.floor(this.score / 100) + (success ? 300 : 0);
    this.data.credits += this.reward;
    this.data.xp += this.score;
    if (success && this.mode < 4 && !this.data.completed.includes(this.mode))
      this.data.completed.push(this.mode);
    if ((success || this.mode === 5) && this.score > (this.best?.score || 0)) {
      this.pb = true;
      this.data.records[this.key] = {
        time: this.time,
        score: this.score,
        rank: this.rank,
        path: this.path,
      };
    }
    for (const key in this.data.records)
      if (
        key.startsWith("day-") &&
        key.split("-")[1] !== String(this.seed) &&
        this.mode === 6
      )
        delete this.data.records[key];
    this.event(success ? "win" : "lost");
  }
  retry() {
    const g = this.target;
    if (!g) return;
    this.retries++;
    if (this.difficulty) this.combo = 1;
    if (g.kind === "B") {
      this.echoRetries++;
      this.index--;
      this.ringTick = -1;
      this.echoCool = 0;
      this.echo = [];
      this.synced = this.second = false;
    }
    const t = this.target!;
    this.d = t.d - 204;
    this.x = spine(this.d, this.area);
    this.y = this.alt = t.y;
    this.yaw = Math.atan2(t.x - this.x, 204);
    this.speed = 24;
    this.vx = Math.sin(this.yaw) * this.speed;
    this.vz = Math.cos(this.yaw) * this.speed;
    this.dynamics = new Dynamics();
    this.bank = this.pitch = this.vy = 0;
    this.shot = false;
    this.cool = 0;
    this.combat.resetWave();
    this.event("retry");
    this.select();
  }
  pass() {
    const t = this.target!;
    if (this.difficulty && this.hasSwarm) {
      this.check(this.shot, "Drone swarm");
      if (this.ended) return;
    }
    if (this.speedGate) {
      this.check(this.onSpeed, "Too slow at the speed gate", this.speed >= 84);
      if (this.ended) return;
    }
    if (this.slalom) {
      const err = Math.abs(this.x - this.apertureX),
        height = Math.abs(this.y - t.y);
      this.check(
        err <= this.apertureRadius && height <= 23,
        "Missed the opening",
        err < 6 && height < 8,
      );
      if (this.ended) return;
      // Carry the actual crossing into the next segment, including wide misses.
      t.x = this.x;
    }
    this.score += 250 * this.combo;
    this.combo = clamp(this.combo + 0.3, 1, 6);
    this.event("gate");
    if (t.kind === "falls") {
      this.shower = 1.9;
      if (this.difficulty) this.clock = this.difficulty === 2 ? 96 : 112;
      this.event("burn");
    }
    if (this.mode === 0 && this.index === 3) this.event("distress");
    if (t.kind === "rescue") {
      if (!this.mode) this.clock = 0;
      this.health = Math.min(100, this.health + [100, 24, 12][this.difficulty]);
      this.event(this.mode === 0 ? "train" : "rescued");
    }
    if (t.kind === "A") {
      this.ringTick = this.tick;
      this.echoCool = 0;
      this.echo = [];
      this.event("recorded");
    }
    if (t.kind === "B") {
      this.event("sync");
      this.showMachine = true;
    }
    if (t.kind === "machine") {
      this.event("escape");
      this.clock = [112, 78, 66][this.difficulty];
    }
    if (this.mode === 5) {
      const stage = Math.min(5, Math.floor((this.index + this.retired) / 10));
      this.clock += this.difficulty
        ? (this.difficulty === 2 ? 8.3 : 9.1) - stage * 0.32
        : 9;
      if (this.difficulty) this.clock = Math.min(30, this.clock);
      this.health = Math.min(this.health + (this.difficulty ? 1 : 3), 100);
      const d = this.gates.at(-1)!.d + 472;
      this.gates.push({
        ...t,
        d,
        x: spine(d, this.area) + Math.sin(this.index) * 30,
      });
    }
    this.index++;
    this.shot = false;
    this.select();
    if (this.mode === 5 && this.index > 80) {
      this.gates.splice(0, 40);
      this.index -= 40;
      this.retired += 40;
    }
    if (this.index === this.gates.length) this.finish(true);
  }
  update(u: Input) {
    if (this.ended) return;
    const h = step,
      dt = this.slow ? h * 0.43 : h;
    this.tick++;
    this.time = this.tick * h;
    this.world += dt;
    const g = this.target,
      kind = g?.kind;
    if (this.tick === 1) this.event(this.mode === 0 ? "welcome" : "clear");
    if (this.mode === 0 && this.tick === 245) this.event("clear");
    if (this.mode === 0 && this.tick === 685) this.event("jax");
    if (this.clock && this.launched) {
      this.clock -= dt;
      if (this.clock <= 0) {
        this.failure =
          this.mode === 0
            ? this.index < 11
              ? "The train left the valley"
              : "The pass collapsed"
            : "Time expired";
        this.finish(false);
        return;
      }
    }
    if (u.thrust > 0 || u.lift > 0) this.launched = true;
    for (const k of [
      "phase",
      "slow",
      "gravity",
      "tempest",
      "pulse",
      "cool",
      "echoCool",
      "hit",
      "pulseCool",
      "shower",
      "manual",
    ] as const)
      this[k] = Math.max(0, this[k] - h);
    const burn =
      u.burn &&
      this.burnReady &&
      this.energy > 0 &&
      this.launched &&
      this.lock <= 0;
    if (burn && this.boost === 0) this.event("ignite");
    this.boost = clamp(this.boost + (burn ? 1 : -1) * h * 2.7);
    this.energy = clamp(
      this.energy +
        h * (this.tempest ? 18 : burn ? -10 + this.data.upgrades[0] : 5.2),
      0,
      100,
    );
    if (this.energy === 0) this.lock = 2.7;
    this.lock -= h;
    const { floor, clearance } = this.dynamics.update(this, u, dt);
    const near = clearance < 10 && Math.abs(this.speed) > 34;
    if (near && !this.near) {
      this.score += 100 * this.combo;
      this.event("near");
    }
    this.near = near;
    this.score += Math.abs(this.speed) * dt * (near ? 2 : 0.26) * this.combo;
    if (clearance < 2 && floor > 4) this.damage();
    if (this.ended) return;
    if (g && (g.kind === "escape" || (this.mode === 0 && g.kind === "end"))) {
      const along = this.d - g.d - 19;
      const side = Math.abs(this.x - this.apertureX);
      if (along >= -3 && along < 3 && (side > 37 || this.y > 54)) this.damage();
      else if (
        along >= 0 &&
        along < Math.max(0.1, this.vz * dt) &&
        side > 25 &&
        this.speed > 35
      ) {
        this.score += Math.round(150 * this.combo);
        this.event("skim");
      }
    }
    const n = Math.round((this.d - 700) / 1100);
    if (!this.collected.has(n)) {
      const s = this.secret(n);
      if (Math.hypot(this.x - s.x, this.y - s.y, this.d - s.d) < 12) {
        this.collected.add(n);
        this.score += 1200;
        const id = this.area + "-" + n;
        if (!this.data.secrets.includes(id)) {
          this.data.secrets.push(id);
          this.data.credits += 100;
        }
        this.event("secret");
      }
    }
    const p = pose(this);
    this.history.push(p);
    if (this.history.length > 360) this.history.shift();
    if ((this.tick - 1) % 12 === 0) {
      this.path.push(
        [p.x, p.y, p.d, p.yaw, p.bank, p.pitch].map((v) => +v.toFixed(3)),
      );
      if (this.mode >= 4 && this.path.length > 3600) this.path.shift();
    }
    if (this.ghost) {
      const a = this.gates[11],
        e = this.ghost;
      if (kind === "B" && a && Math.hypot(e.x - a.x, e.d - a.d, e.y - a.y) < 32)
        this.synced = true;
      this.echoIndex++;
    }
    this.combat.update(dt, !!u.fire);
    if (!g) return;
    const range = this.distance;
    if (
      this.hasSwarm &&
      range < 170 &&
      !this.shot &&
      (this.pulse > 0 || this.ghost)
    ) {
      this.shot = true;
      this.score += 800;
      this.combat.disperse();
      this.event("disperse");
    }
    if (kind === "B" && this.second && this.synced) {
      this.second = false;
      this.pass();
      return;
    }
    if (
      kind === "B" &&
      !this.synced &&
      ((this.tick - this.ringTick > 363 && !this.ghost) ||
        this.tick - this.ringTick > 747)
    ) {
      this.retry();
      return;
    }
    // Evaluate the position at the plane of the grid, never at the front
    // edge of the normal spherical trigger. An off-center impact is costly.
    if (this.slalom) {
      if (this.d >= g.d) this.pass();
      return;
    }
    if (range < 25 && Math.abs(this.y - g.y) < 27) {
      if (kind === "A" && range > 11 && this.d < g.d + 9) return;
      if (kind === "B") {
        this.second = true;
        return;
      }
      if (
        (kind === "barrier" && !this.phase) ||
        (kind === "storm" && !this.tempest)
      ) {
        this.retry();
        return;
      }
      if (!this.difficulty && this.hasSwarm && !this.shot)
        this.damage("Drone swarm");
      if (!this.ended) this.pass();
    } else if (
      ((this.d > g.d + 70 && !this.second) || (this.second && range > 90)) &&
      kind !== "A"
    )
      this.retry();
    else if (kind === "A" && this.d > g.d + 20) this.retry();
  }
}
