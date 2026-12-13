import type { Combat } from "./combat";
import type { Vapor } from "./vapor";

type Shot = Combat["shots"][number];

// A rolling pool of world-space smoke. Emit along the distance covered between
// frames so a low frame rate doesn't turn a plume into a string of dots.
export class Wake {
  private pool = Array.from({ length: 480 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    born: -100,
    spin: 0,
    size: 0,
    life: 0,
    tint: 0,
    alpha: 0,
  }));
  private index = 0;
  private time = -1;
  private prev = new WeakMap<Shot, { x: number; y: number; d: number }>();
  private owner?: Combat;

  begin(c: Combat, now: number) {
    if (this.owner !== c || now < this.time) {
      for (const p of this.pool) p.born = -100;
      this.owner = c;
    }
    this.time = now;
  }

  puff(
    x: number,
    y: number,
    z: number,
    size: number,
    life: number,
    tint: number,
    alpha: number,
  ) {
    const p = this.pool[this.index];
    p.x = x;
    p.y = y;
    p.z = z;
    p.born = this.time;
    p.spin = this.index * 2.39996;
    p.life = life;
    p.size = size;
    p.tint = tint;
    p.alpha = alpha;
    this.index = (this.index + 1) % this.pool.length;
  }

  trail(s: Shot, light: boolean) {
    const flare = s.kind === 1;
    let last = this.prev.get(s);
    if (!last) {
      last = { ...s.from };
      this.prev.set(s, last);
    }
    const dx = s.x - last.x,
      dy = s.y - last.y,
      dd = s.d - last.d;
    const length = Math.hypot(dx, dy, dd);
    const spacing = flare ? 1.2 : light ? 4.6 : 2.8;
    if (length < spacing) return;
    const steps = Math.min(24, Math.floor(length / spacing));
    for (let i = 0; i < steps; ++i) {
      const t = i / steps;
      const softness = Math.min(1, s.age * 4);
      this.puff(
        last.x + dx * t,
        last.y + dy * t,
        -last.d - dd * t,
        flare ? 2.4 : (light ? 7 : 5) + softness * 1.9,
        flare ? 0.56 : 0.84,
        flare ? 0xc2b4a0 : 0xcdc9bf,
        flare ? 0.36 : light ? 0.48 : 0.38,
      );
    }
    last.x = s.x;
    last.y = s.y;
    last.d = s.d;
  }

  draw(vapor: Vapor) {
    for (let j = 0; j < this.pool.length; j++) {
      const p = this.pool[(j + this.index) % this.pool.length];
      const age = this.time - p.born;
      if (age < 0 || age >= p.life) continue;
      const u = age / p.life;
      const a = p.spin;
      const rx = Math.cos(a),
        ry = Math.sin(a);
      const scale = p.size * (0.76 + u * 1.32 + 0.24 * rx);
      vapor.put(
        p.x + age * (1.9 + rx * 1.2),
        p.y + age * (1.15 + ry),
        p.z + age * ry,
        scale,
        p.tint,
        p.alpha * (1 - u) ** 1.5,
        a + u * rx,
        0.82 + 0.17 * ry,
      );
    }
  }
}
