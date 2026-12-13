import { ground, type Flight } from "./sim";

type Family = "Guns" | "Missiles" | "Laser";
type Loadout = {
  name: string;
  detail: string;
  family: Family;
  color: number;
  interval: number;
  count: number;
  power: number;
  pace: number;
};
function option(
  name: string,
  detail: string,
  family: Family,
  color: number,
  interval: number,
  count: number,
  power: number,
  pace = 360,
): Loadout {
  return { name, detail, family, color, interval, count, power, pace };
}
// Gameplay values are tuned only for the fictional gate courses and bot health.
export const loadout = [
  option("Chain guns", "Quad rapid fire", "Guns", 0x31f5ff, 0.115, 4, 1, 515),
  option(
    "Twin cannons",
    "Heavy twin bursts",
    "Guns",
    0xffb448,
    0.38,
    2,
    6,
    396,
  ),
  option("Comet", "Single chasing missile", "Missiles", 0xff7d21, 0.57, 1, 16),
  option("Gemini", "Twin split volley", "Missiles", 0xffd35c, 0.78, 2, 13, 330),
  option("Halo", "Ring blast", "Missiles", 0x80f3ff, 0.86, 1, 17, 315),
  option(
    "Blizzard",
    "Freeze drone motion",
    "Missiles",
    0x339aff,
    0.72,
    1,
    10,
    325,
  ),
  option(
    "Prism",
    "Bounce between bots",
    "Missiles",
    0x964cff,
    0.82,
    1,
    14,
    416,
  ),
  option(
    "Wisp",
    "Fast repeating volley",
    "Missiles",
    0x39ffa1,
    0.26,
    1,
    6,
    468,
  ),
  option(
    "Eclipse",
    "Disrupt drone locks",
    "Missiles",
    0xe073ff,
    0.75,
    1,
    11,
    350,
  ),
  option(
    "Starfall",
    "Sweep low sentries",
    "Missiles",
    0xff5689,
    0.92,
    3,
    12,
    340,
  ),
  option("Rocket pod", "Five-shot fan", "Missiles", 0xff8412, 1.18, 5, 8, 420),
  option("Laser", "One continuous beam", "Laser", 0xff1848, 0.09, 1, 3),
];
export const laserIndex = loadout.length - 1;
export const defenses = [
  { name: "Chaff", detail: "Cancel the drone lock" },
  { name: "Flares", detail: "Draw the swarm away" },
];
type Point = { x: number; y: number; d: number };
type Drone = Point & {
  hp: number;
  maxHp: number;
  phase: number;
  home: Point;
  low: boolean;
};
type Shot = Point & {
  px: number;
  py: number;
  pd: number;
  kind: number;
  color: number;
  age: number;
  life: number;
  from: Point;
  to: Point;
  bot?: Drone;
  profile: number;
  side: number;
  chain: number;
  id: number;
  yaw: number;
};
type Reaction = "spark" | "wreck" | "pulse" | "spray" | "dust" | "snow";
type Hit = Point & {
  age: number;
  color: number;
  radius: number;
  reaction: Reaction;
  life: number;
};
function point({ x, y, d }: Point): Point {
  return { x, y, d };
}
function forward(f: Flight, range: number, side = 0, height = 0) {
  const sin = Math.sin(f.yaw),
    cos = Math.cos(f.yaw);
  return {
    x: f.x + range * sin + side * cos,
    y: f.y + height,
    d: f.d + range * cos - side * sin,
  };
}
// Share the animated pose between the model, flashes and trail origins.
function smooth(value: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
export function bayPose(c: Combat) {
  const drop = smooth(c.deploy, 0, 0.57);
  const spread = smooth(c.deploy, 0.09, 0.9);
  const slide = smooth(c.deploy, 0.28, 1);
  const beam = c.family === "Laser",
    pod = c.family === "Missiles",
    paired = c.active === 0;
  const outer = pod ? 2.55 : paired ? 3.595 : 3.6;
  return {
    slide,
    spread,
    span: beam ? 0 : 0.68 + (outer - 0.68) * spread,
    y: beam ? -0.22 - 0.43 * drop : -0.1 - (pod ? 0.8 : 0.46) * drop,
    z: beam
      ? -3.93 - 1.05 * slide
      : pod
        ? -0.48 - 0.93 * slide
        : -0.65 - slide * (paired ? 1.55 : 1.9),
  };
}

// Match the YXZ rotation of the airframe. Distance increases along world -Z.
export function socket(f: Flight, side: number) {
  const c = f.combat;
  const { span, y, z } = bayPose(c);
  const offset = c.active === 0 ? (Math.abs(side) < 1 ? -0.255 : 0.255) : 0;
  const x = Math.sign(side) * (span + offset);
  const nose = -z + (c.family === "Guns" ? 0.02 : 0.1);
  const localY = x * Math.sin(f.bank) + y * Math.cos(f.bank);
  return forward(
    f,
    nose * Math.cos(f.pitch) - localY * Math.sin(f.pitch),
    x * Math.cos(f.bank) - y * Math.sin(f.bank),
    localY * Math.cos(f.pitch) + nose * Math.sin(f.pitch),
  );
}

// All travelling effects use the same terrain surface as flight. The long
// continuous beam spans many terrain cells in a single game tick.
function surfaceCrossing(from: Point, to: Point, area: number) {
  const n = Math.max(1, Math.ceil(distance(from, to) / 6));
  for (let i = 1; i <= n; ++i) {
    const t = i / n;
    const x = from.x + (to.x - from.x) * t;
    const d = from.d + (to.d - from.d) * t;
    const y = ground(x, d, area);
    if (from.y + (to.y - from.y) * t > y) continue;
    let lo = (i - 1) / n,
      hi = t;
    for (let j = 0; j < 5; j++) {
      const mid = (lo + hi) / 2;
      if (
        from.y + (to.y - from.y) * mid >
        ground(
          from.x + (to.x - from.x) * mid,
          from.d + (to.d - from.d) * mid,
          area,
        )
      )
        lo = mid;
      else hi = mid;
    }
    const hitX = from.x + (to.x - from.x) * hi;
    const hitD = from.d + (to.d - from.d) * hi;
    return { x: hitX, d: hitD, y: ground(hitX, hitD, area) };
  }
}

const distance = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.d - b.d);
const cooldownSeconds = 3;
export class Combat {
  shots: Shot[] = [];
  drones: Drone[] = [];
  hits: Hit[] = [];
  flash = 0;
  kick = 0;
  private bounce = 0;
  private serial = 0;
  volley = 0;
  lastSide = 1;
  deploy = 0;
  cool = 0;
  heat = 0;
  overheat = 0;
  defense = [0, 0];
  jam = 0;
  lure = 0;
  freeze = 0;
  kills = 0;
  warning = false;
  target?: Drone;
  active = 0;
  holding = false;
  private triggered = false;
  private wave = -1;
  private stow = 0;
  private practice = 0;
  private locked = false;
  private lastLaser = -1;
  constructor(private f: Flight) {
    this.active = loadout[f.data.profile] ? f.data.profile : 0;
  }
  get current() {
    return loadout[this.active];
  }
  get color() {
    return this.current.color;
  }
  get family() {
    return this.current.family;
  }
  get ready() {
    return this.f.mode !== 0 || this.f.d > 45;
  }
  choose(i: number) {
    if (!loadout[i]) return;
    if (this.active !== i) this.flash = 0;
    this.active = this.f.data.profile = i;
    this.stow = 0.7;
    this.cool = Math.min(0.14, this.cool);
  }
  trigger() {
    this.triggered = true;
  }
  private spark(
    b: Point,
    color: number,
    radius: number,
    reaction: Reaction = "pulse",
  ) {
    const life =
      reaction === "wreck"
        ? 1.4
        : reaction === "spark"
          ? 0.32
          : reaction === "pulse"
            ? 0.48
            : 0.72;
    this.hits.push({ ...point(b), age: 0, color, radius, reaction, life });
  }
  private scenery(at: Point, profile: number) {
    const water = at.y <= 0.2;
    const ice = this.f.area === 2;
    // Nearby simultaneous flashes share one splash or dust cloud.
    if (this.hits.some((h) => h.age < 0.045 && distance(at, h) < 1.8)) return;
    this.spark(
      at,
      water ? 0xcbe8f1 : ice ? 0xf1faff : 0xb29576,
      profile === 0 || profile === laserIndex ? 2.3 : profile === 1 ? 4 : 7,
      water ? "spray" : ice ? "snow" : "dust",
    );
    this.f.event(water ? "splash" : "chip");
  }
  private damage(b: Drone, power: number, color: number) {
    if (b.hp <= 0) return;
    const f = this.f;
    b.hp = Math.max(0, b.hp - power);
    this.spark(
      b,
      b.hp ? color : 0xff872d,
      b.hp ? 2.3 : 9,
      b.hp ? "spark" : "wreck",
    );
    if (b.hp) {
      f.event("botHit");
      return;
    }
    this.kills++;
    f.score += Math.round(120 * f.combo);
    f.event("botDown");
    if (this.drones.every((o) => !o.hp)) {
      if (f.hasSwarm) f.shot = true;
      this.warning = false;
      f.combo = Math.min(6, f.combo + 0.25);
      f.score += 500;
      f.event("clearSky");
    }
  }
  private clearWave() {
    // Detached bots must never receive an impact after a relay or a pulse.
    for (const shot of this.shots) shot.bot = undefined;
    this.drones = [];
    this.target = undefined;
    this.warning = this.locked = false;
    this.freeze = 0;
  }
  private spawn() {
    const f = this.f,
      idx = f.index + f.retired,
      g = f.target;
    if (f.mode === 4) {
      if (!this.triggered && !this.holding) return;
      if (
        this.practice > 0 &&
        this.drones.some(
          (b) =>
            b.hp &&
            distance(f, b) < 400 &&
            (b.d - f.d) * Math.cos(f.yaw) + (b.x - f.x) * Math.sin(f.yaw) > 0,
        )
      )
        return;
      if (this.practice > 3) return;
      this.practice = 8;
    } else {
      if (this.wave === idx || !g) return;
      this.wave = idx;
      this.clearWave();
      if (f.slalom || f.speedGate) return;
      // In Black Rain the first pair teaches firing immediately after takeoff.
      if (
        !f.hasSwarm &&
        !(f.mode === 0
          ? [0, 1, 3, 5, 7, 9, 14, 16, 20].includes(idx)
          : f.mode === 5 || (g.kind === "gate" && idx % 2 === 0))
      )
        return;
    }
    const count = f.hasSwarm ? 5 : f.mode === 0 && idx === 0 ? 2 : 3;
    if (f.mode === 4) this.clearWave();
    this.drones = Array.from({ length: count }, (_, i) => {
      const side = (i - (count - 1) / 2) * 13,
        phase = i * 2 + idx;
      const low = i === 0 && idx % 2 === 1;
      const home = g
        ? {
            x: g.x + side,
            y: low ? 5 : g.y + 5 + Math.cos(phase) * 6,
            d: g.d - 22 - (i % 2) * 24,
          }
        : forward(f, 150 + i * 13, side, i * 4);
      if (g && f.mode === 0 && idx === 0) home.d -= 105;
      const hp = f.hasSwarm ? 14 : 10;
      return { ...home, home, phase, hp, maxHp: hp, low };
    });
  }
  private animate() {
    const f = this.f;
    this.target = undefined;
    let best = Infinity;
    for (const b of this.drones) {
      if (!b.hp) continue;
      if (this.freeze <= 0) {
        const a = b.phase + f.world * 1.38;
        b.x =
          b.home.x +
          Math.sin(a) * 6 +
          Math.sign(Math.cos(b.phase)) * this.lure * 9;
        b.y = b.home.y + Math.cos(a * 1.3) * (b.low ? 1.4 : 4);
        b.d = b.home.d + Math.sin(a * 0.6) * 8;
        b.y = Math.max(b.y, ground(b.x, b.d, f.area) + 3);
      }
      const dx = b.x - f.x,
        dd = b.d - f.d;
      const ahead = dx * Math.sin(f.yaw) + dd * Math.cos(f.yaw);
      const range = distance(f, b);
      if (ahead < range * 0.58 || range > 375) continue;
      const score =
        range +
        Math.abs(dx * Math.cos(f.yaw) - dd * Math.sin(f.yaw)) -
        (this.active === 9 && b.low ? 175 : 0);
      if (score < best) {
        best = score;
        this.target = b;
      }
    }
    if (f.hasSwarm && !f.shot && f.distance < 252 && !this.locked) {
      this.locked = true;
      if (this.jam > 0 || this.lure > 0) {
        this.breakLock();
        return;
      }
      this.warning = true;
      f.event("lock");
    }
  }
  private breakLock() {
    if (!this.f.hasSwarm || this.f.shot) return;
    this.warning = false;
    this.f.shot = true;
    this.f.score += 320;
    this.f.event("evade");
  }
  defend(i: number) {
    if (!this.ready || this.defense[i] !== 0) return;
    const f = this.f;
    this.defense[i] = i ? 9 : 6;
    if (i) this.lure = 3.6;
    else this.jam = 2.5;
    if (f.distance < 285) this.breakLock();
    f.event(i ? "flares" : "chaff");
    for (const side of [-2, -1, 1, 2]) {
      this.add(
        forward(f, -1, side),
        forward(f, -20, side * 14, i ? 6 : -7),
        1,
        side,
        undefined,
        1.7,
        i ? 0xff982c : 0xa2edff,
      );
    }
  }
  private add(
    from: Point,
    to: Point,
    kind: number,
    side: number,
    bot?: Drone,
    life = 0,
    color = this.color,
  ) {
    this.shots.push({
      ...from,
      from,
      to,
      px: from.x,
      py: from.y,
      pd: from.d,
      age: 0,
      kind,
      side,
      bot,
      color,
      life: life || Math.max(0.06, distance(from, to) / this.current.pace),
      profile: this.active,
      chain: 0,
      id: ++this.serial,
      yaw: this.f.yaw,
    });
  }
  private shoot() {
    const f = this.f,
      p = this.current;
    this.deploy = Math.max(0.57, this.deploy);
    this.flash = 1;
    this.cool = p.interval;
    this.stow = 1.25;
    this.volley++;
    this.lastSide = this.volley % 2 ? -1 : 1;
    const end = forward(f, 420, 0, 0);
    if (p.family === "Laser") {
      if (f.time - this.lastLaser >= 0.17) {
        f.event("laser");
        this.lastLaser = f.time;
      }
      return;
    }
    f.event(
      p.family === "Missiles"
        ? "rocket"
        : this.active === 0
          ? "guns"
          : "cannon",
    );
    this.bounce += this.active === 1 ? 28 : this.active === 0 ? 7 : 15;
    const choices = this.drones.filter(
      (b) =>
        b.hp > 0 && b !== this.target && distance(b, this.target ?? end) < 120,
    );
    for (let i = 0; i < p.count; i++) {
      const side =
        p.count === 1
          ? this.lastSide
          : (i % 2 === 0 ? -1 : 1) * (i < 2 ? 1 : i < 4 ? 0.72 : 0.37);
      const from = socket(f, side);
      const bot =
        i && p.family === "Missiles"
          ? choices[i - 1] || this.target
          : this.target;
      const to = bot
        ? point(bot)
        : forward(
            f,
            440,
            this.active === 10 ? (i - 2) * 42 : side * 4,
            f.pitch * 200 - 12,
          );
      if (p.family === "Guns") {
        // Small deterministic variation between bursts, independent of frame rate.
        to.x += Math.sin(this.volley * 1.73 + i * 2.4) * 0.8;
        to.y += Math.cos(this.volley * 2.71 + i * 1.7) * 0.6;
      }
      this.add(from, to, p.family === "Guns" ? 0 : 2, side, bot);
    }
  }
  private impact(s: Shot) {
    const b = s.bot;
    if (!b || !b.hp) return;
    const p = loadout[s.profile];
    this.damage(b, p.power, s.color);
    if (s.profile === 4) {
      this.spark(b, s.color, 29);
      for (const other of this.drones)
        if (other !== b && distance(b, other) < 34)
          this.damage(other, 8, s.color);
    }
    if (s.profile === 5) this.freeze = 3.6;
    if (s.profile === 8) {
      this.jam = 3;
      this.breakLock();
    }
    if (s.profile === 6 && s.chain < 2) {
      const next = this.drones.find((o) => o !== b && o.hp > 0);
      if (next) {
        s.bot = next;
        s.to = point(next);
        s.from = point(s);
        s.life = 0.21;
        s.age = 0;
        s.chain++;
      }
    }
  }
  private moveShots(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.age += dt;
      if (s.kind === 3) {
        this.shots.splice(i, 1);
        continue;
      }
      // The short flashes travel in a straight line. Only the arcade chase
      // effects follow the robot, and never jump to another when it vanishes.
      if (s.kind === 2 && s.bot?.hp) {
        s.to.x = s.bot.x;
        s.to.y = s.bot.y;
        s.to.d = s.bot.d;
      }
      const progress = Math.min(1, s.age / s.life);
      const chase = s.kind === 2;
      const t = chase
        ? progress * (0.3 + progress * (1.4 - 0.7 * progress))
        : progress;
      const curve = chase ? Math.sin(t * Math.PI) : 0;
      const fan = curve * s.side * (s.profile === 10 ? 12 : 4);
      s.px = s.x;
      s.py = s.y;
      s.pd = s.d;
      s.x = s.from.x + (s.to.x - s.from.x) * t + fan * Math.cos(s.yaw);
      s.d = s.from.d + (s.to.d - s.from.d) * t - fan * Math.sin(s.yaw);
      s.y =
        s.from.y +
        (s.to.y - s.from.y) * t +
        curve * (s.profile === 9 ? 15 : 2.6) -
        (s.kind === 1 ? 11 * t * t : 0);
      if (s.kind !== 1) {
        const contact = surfaceCrossing(
          { x: s.px, y: s.py, d: s.pd },
          s,
          this.f.area,
        );
        if (contact) {
          this.scenery(contact, s.profile);
          this.shots.splice(i, 1);
          continue;
        }
      }
      if (progress >= 1) {
        // A dodge leaves a visible streak passing the robot. It can hit the
        // scenery but cannot award points after the encounter ends.
        if (s.kind === 0 && s.bot && (!s.bot.hp || distance(s, s.bot) > 4.2)) {
          const length = distance(s.from, s.to);
          const more = 175 / Math.max(1, length);
          s.bot = undefined;
          s.to.x += (s.to.x - s.from.x) * more;
          s.to.y += (s.to.y - s.from.y) * more - 5;
          s.to.d += (s.to.d - s.from.d) * more;
          s.from = point(s);
          s.life = 0.38;
          s.age = 0;
          continue;
        }
        this.impact(s);
        if (s.age >= s.life) this.shots.splice(i, 1);
      }
    }
  }
  disperse() {
    for (const b of this.drones) if (b.hp) this.spark(b, 0x76edff, 7);
    this.clearWave();
  }
  resetWave() {
    this.wave = -1;
    this.disperse();
    this.shots = [];
  }
  // One charge budget for the whole aircraft. Count trigger time even without
  // a target so changing profiles or firing between waves cannot bypass it.
  private updateHeat(dt: number, requested: boolean) {
    if (this.f.mode === 4 || this.f.difficulty === 0) {
      this.heat = this.overheat = 0;
      return;
    }
    if (this.overheat > 0) {
      this.overheat = Math.max(0, this.overheat - dt);
      if (this.overheat < 1e-9) this.overheat = 0;
      this.heat = this.overheat / cooldownSeconds;
      return;
    }
    if (!requested) {
      this.heat = Math.max(0, this.heat - dt / cooldownSeconds);
      return;
    }
    this.heat += dt / (this.f.difficulty === 2 ? 3 : 4);
    if (this.heat >= 1 - 1e-9) {
      this.heat = 1;
      this.overheat = cooldownSeconds;
      this.flash = 0;
      this.f.event("overheat");
    }
  }
  update(dt: number, firing: boolean) {
    const f = this.f;
    this.holding = firing;
    // Camera-only suspension. The short impulse never steers the helicopter.
    this.bounce -= (500 * this.kick + 27 * this.bounce) * dt;
    this.kick += this.bounce * dt;
    for (const k of [
      "flash",
      "jam",
      "lure",
      "freeze",
      "practice",
      "stow",
      "cool",
    ] as const)
      this[k] = Math.max(0, this[k] - dt * (k === "flash" ? 7 : 1));
    for (let i = 0; i < 2; i++)
      this.defense[i] = Math.max(0, this.defense[i] - dt);
    for (let i = this.hits.length - 1; i >= 0; i--)
      if ((this.hits[i].age += dt) > this.hits[i].life) this.hits.splice(i, 1);
    this.deploy = Math.min(
      1,
      Math.max(0, this.deploy + dt * (this.stow > 0 ? 6 : -3)),
    );
    const requested = this.ready && (firing || this.triggered);
    this.updateHeat(dt, requested);
    if (this.ready) {
      this.spawn();
      this.animate();
      this.moveShots(dt);
      const fired = requested && !this.overheat && this.cool <= 0;
      if (fired) this.shoot();
      if (
        !this.overheat &&
        this.family === "Laser" &&
        (firing || this.flash > 0)
      ) {
        const from = socket(f, 0);
        const end = this.target
          ? point(this.target)
          : forward(f, 430, 0, f.pitch * 200 - 12);
        const contact = surfaceCrossing(from, end, f.area);
        const to = contact ?? end;
        if (fired) {
          if (contact) this.scenery(contact, laserIndex);
          else if (this.target)
            this.damage(this.target, this.current.power, this.color);
        }
        this.add(from, to, 3, 0, contact ? undefined : this.target);
        Object.assign(this.shots[this.shots.length - 1], to);
      }
    }
    this.triggered = false;
  }
}
