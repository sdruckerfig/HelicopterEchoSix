import * as T from "three";
import { socket, type Combat } from "./combat";
import { Vapor } from "./vapor";
import { Wake } from "./wake";
import type { Flight } from "./sim";

// Instances are reused across waves. The cap only limits decorative particles.
class Batch extends T.InstancedMesh {
  constructor(geometry: T.BufferGeometry, material: T.Material, cap: number) {
    super(geometry, material, cap);
    this.frustumCulled = false;
    this.count = 0;
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.setColorAt(0, new T.Color());
    this.instanceColor!.setUsage(T.DynamicDrawUsage);
  }
  put(transform: T.Object3D, color: T.Color, parent?: T.Matrix4) {
    if (this.count === this.instanceMatrix.count) return;
    transform.updateMatrix();
    if (parent) transform.matrix.premultiply(parent);
    this.setMatrixAt(this.count, transform.matrix);
    this.setColorAt(this.count++, color);
  }
  upload() {
    this.visible = this.count > 0;
    if (!this.visible) return;
    for (const attr of [this.instanceMatrix, this.instanceColor!]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}

function haloTexture() {
  const n = 64,
    bytes = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; ++i) {
    const r = Math.hypot((i % n) - 31.5, Math.floor(i / n) - 31.5) / 32;
    bytes.set(
      [255, 255, 255, Math.round(255 * Math.pow(Math.max(0, 1 - r), 2.6))],
      i * 4,
    );
  }
  const texture = new T.DataTexture(bytes, n, n);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const additive = {
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  toneMapped: false,
  fog: false,
};
const forward = new T.Vector3(0, 0, 1);

const identity = new T.Quaternion();
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const sides = [-1, 1];

export class EnergyView {
  private readonly root = new T.Group();
  private readonly armor = new Batch(
    new T.OctahedronGeometry(1),
    new T.MeshStandardMaterial({
      metalness: 0.65,
      roughness: 0.34,
      flatShading: true,
    }),
    96,
  );
  private readonly lights = new Batch(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ toneMapped: false, fog: false }),
    96,
  );
  private readonly panels = new Batch(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.72,
      roughness: 0.35,
    }),
    192,
  );
  private readonly vapor = new Vapor(608);
  private readonly wake = new Wake();
  private previous?: Combat;
  private lastVolley = 0;
  private readonly capsules = new Batch(
    new T.OctahedronGeometry(1, 1),
    new T.MeshStandardMaterial({
      metalness: 0.43,
      roughness: 0.46,
      flatShading: true,
    }),
    32,
  );
  private readonly lines = new Batch(
    new T.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2),
    new T.MeshBasicMaterial({ toneMapped: false, fog: false }),
    160,
  );
  private readonly aura = new Batch(
    new T.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2),
    new T.MeshBasicMaterial({ ...additive, opacity: 0.29 }),
    160,
  );
  private readonly glow = new Batch(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ ...additive, map: haloTexture() }),
    320,
  );
  private readonly rings = new Batch(
    new T.RingGeometry(0.94, 1, 36),
    new T.MeshBasicMaterial({ ...additive, opacity: 0.75 }),
    32,
  );
  private readonly sparks = new Batch(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial(additive),
    512,
  );
  private readonly batches = [
    this.armor,
    this.lights,
    this.panels,
    this.capsules,
    this.lines,
    this.aura,
    this.glow,
    this.rings,
    this.sparks,
  ];
  private readonly part = new T.Object3D();
  private readonly frame = new T.Object3D();
  private readonly tint = new T.Color();
  private readonly face = new T.Quaternion();
  private readonly dir = new T.Vector3();

  constructor(scene: T.Scene) {
    this.root.name = "Energy effects";
    this.root.add(...this.batches, this.vapor);
    // Draw alpha smoke before additive light, keeping bright embers visible.
    this.vapor.renderOrder = -1;
    scene.add(this.root);
  }

  hide() {
    this.root.visible = false;
  }

  private halo(
    x: number,
    y: number,
    z: number,
    color: number,
    size: number,
    brightness = 1,
    aspect = 1,
  ) {
    const o = this.part;
    o.position.set(x, y, z);
    o.quaternion.copy(this.face);
    o.scale.set(size, size * aspect, 1);
    this.glow.put(
      o,
      this.tint.setHex(color).multiplyScalar(brightness * brightness),
    );
  }

  private drone(d: Combat["drones"][number], t: number, f: Flight) {
    if (d.hp <= 0) return;
    const frame = this.frame,
      o = this.part;
    const wave = Math.sin(t * 3.2 + d.phase);
    frame.position.set(d.x, d.y, -d.d);
    frame.rotation.set(
      d.low ? -0.12 : 0.08 * wave,
      Math.atan2(f.x - d.x, d.d - f.d),
      d.low ? 0 : wave * 0.24,
      "YXZ",
    );
    frame.updateMatrix();
    const accent = d.hp < d.maxHp ? 0xff9d2c : d.low ? 0xff276f : 0xff1950;
    if (d.low) {
      // The low sentinels float above a pair of luminous concentric collars.
      o.position.set(0, -1.14, 0);
      o.quaternion.copy(identity);
      o.scale.set(2.35, 0.79, 2.35);
      this.armor.put(o, this.tint.setHex(0x26374a), frame.matrix);
      o.rotation.set(-Math.PI / 2, 0, 0);
      for (let i = 0; i < 2; i++) {
        o.position.set(0, -2.1 - i * 0.7, 0);
        o.scale.setScalar(2.37 + i * 0.61 + 0.16 * wave);
        this.rings.put(o, this.tint.setHex(accent), frame.matrix);
      }
      this.halo(d.x, d.y - 1.9, -d.d, accent, 6, 1, 0.44);
    }
    o.position.set(0, 0, 0);
    o.quaternion.copy(identity);
    o.scale.set(1.55, 1.07, 1.58);
    this.armor.put(o, this.tint.setHex(0x435675), frame.matrix);
    if (d.hp < d.maxHp * 0.6) {
      const u = (t * 2.6 + d.phase) % 1;
      for (let i = 0; i < 3; i++) {
        const v = (u + i / 3) % 1;
        this.vapor.put(
          d.x + 1.2 * v,
          d.y + v * 3,
          -d.d,
          2 + v * 3,
          0x484341,
          (1 - v) * 0.57,
          d.phase + v,
        );
      }
    }
    // Split, articulated fins flank the glowing central eye.
    for (const side of sides) {
      o.position.set(1.53 * side, 0.16, -0.07);
      o.rotation.set(0.07, side * 0.25, side * (0.39 + wave * 0.15));
      o.scale.set(1.55, 0.49, 1.05);
      this.armor.put(o, this.tint.setHex(0x73819b), frame.matrix);
      o.position.z = 0.54;
      o.scale.set(1.65, 0.16, 0.2);
      this.lights.put(o, this.tint.setHex(accent), frame.matrix);
      o.position.set(2.48 * side, 0.47, -0.16);
      o.rotation.set(0.15, 0, side * (-0.25 + 0.12 * wave));
      o.scale.set(0.39, 1.17, 0.8);
      this.armor.put(o, this.tint.setHex(0x26354d), frame.matrix);
      o.position.set(2.44 * side, 0.48, 0.45);
      o.scale.set(0.13, 1.11, 0.18);
      this.lights.put(o, this.tint.setHex(accent), frame.matrix);
      o.position.set(side * 1.76, 0.2, -1.7);
      o.scale.set(0.1, 0.1, 2.1 + 0.37 * wave);
      this.sparks.put(o, this.tint.setHex(accent), frame.matrix);
    }
    o.position.set(0, 0, 1.36);
    o.quaternion.copy(identity);
    o.scale.set(1.89, 0.53, 0.36);
    this.lights.put(o, this.tint.setHex(accent), frame.matrix);
    o.position.z = 1.58;
    o.scale.set(0.72, 0.23, 0.16);
    this.lights.put(o, this.tint.setHex(0xffe2b7), frame.matrix);
    o.position.applyMatrix4(frame.matrix);
    const { x, y, z } = o.position;
    this.halo(x, y, z, accent, 7 + wave);
    this.halo(x, y, z, accent, 10, 0.88, 0.16);
  }

  private shot(s: Combat["shots"][number]) {
    const o = this.part;
    const { x, y, d, px, py, pd, color, kind, age } = s;
    if (kind === 1) {
      const fade = Math.max(0, 1 - age / 1.7),
        spread = 1.2 + age * 7;
      const flare = color === 0xff982c;
      if (flare) {
        this.halo(x, y, -d, 0xff6411, 10 * fade);
        this.halo(x, y, -d, 0xffffb0, 3.25 * fade);
        this.halo(x, y, -d, 0xff982c, 13 * fade, 1, 0.08);
      }
      for (let j = 0; j < 19; j++) {
        const a = j * goldenAngle;
        const r = spread * Math.sqrt(j / 19);
        const flicker = 0.73 + 0.27 * Math.sin(45 * age + j * 8);
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r * 0.72 - age * age * (j % 5) * 0.75;
        const pz = -d + Math.sin(5 * a) * r;
        o.position.set(px, py, pz);
        o.rotation.set(age * 4, a, age * 7 + a);
        o.scale.set(0.088 * fade, 0.46 * flicker * fade, 0.15 * fade);
        if (flare) {
          o.scale.multiplyScalar(0.48);
          this.sparks.put(o, this.tint.setHex(j % 3 ? 0xffb84f : 0xfff0cf));
          this.halo(px, py, pz, 0xff8111, 1.65 * flicker * fade);
        } else {
          this.panels.put(o, this.tint.setHex(0xc6d2d8));
          if (flicker > 0.84)
            this.halo(px, py, pz, 0xf8ffff, 1.45 * flicker * fade);
        }
      }
      return;
    }
    if (kind !== 0 && kind !== 2 && kind !== 3) return;
    const dir = this.dir.set(x - px, y - py, pd - d);
    const distance = dir.length();
    if (distance < 0.0001) return;
    dir.multiplyScalar(1 / distance);
    const beam = kind === 3,
      comet = kind === 2;
    o.quaternion.setFromUnitVectors(forward, dir);
    if (comet) {
      // A dark metallic silhouette is still legible against a bright sky.
      // The glowing exhaust and the older, wind-blown smoke are independent.
      const size = s.profile === 10 ? 0.77 : 1;
      o.position.set(x, y, -d);
      o.scale.set(0.28 * size, 0.28 * size, 1.68 * size);
      this.capsules.put(o, this.tint.setHex(0x9ba6ac));
      o.position.addScaledVector(dir, -size);
      o.scale.set(0.39 * size, 0.39 * size, 0.39 * size);
      this.panels.put(o, this.tint.setHex(0x273340));
      o.position.addScaledVector(dir, -0.44 * size);
      const plume = size * (0.85 + 0.15 * Math.sin(age * 125 + s.id));
      this.halo(o.position.x, o.position.y, o.position.z, 0xff6018, 6 * plume);
      this.halo(
        o.position.x,
        o.position.y,
        o.position.z,
        0xffffdc,
        2.65 * plume,
      );
      o.position.addScaledVector(dir, -2 * plume);
      o.scale.set(plume * 0.23, plume * 0.23, plume * 2.8);
      this.sparks.put(o, this.tint.setHex(0xffb74a));
      o.scale.multiplyScalar(1.55);
      this.aura.put(o, this.tint.setHex(0xff7624));
      return;
    }
    if (beam) {
      o.position.set(x, y, -d).addScaledVector(dir, -distance * 0.5);
      o.scale.set(0.055, 0.055, distance);
      this.lines.put(o, this.tint.setHex(0xffe4dc));
      o.scale.set(0.16, 0.16, distance);
      this.aura.put(o, this.tint.setHex(0xff0a16).multiplyScalar(6));
      o.scale.set(0.4, 0.4, distance);
      this.aura.put(o, this.tint.setHex(0xe0020a));
      if (s.bot) {
        this.halo(x, y, -d, 0xff1809, 10);
        this.halo(x, y, -d, 0xffecd0, 4);
      }
      return;
    }
    const heavy = s.profile === 1;
    const length = Math.min(
      distance * (heavy ? 1.28 : 0.76),
      Math.hypot(x - s.from.x, y - s.from.y, d - s.from.d),
    );
    const width = heavy ? 0.105 : 0.055;
    const hot = heavy ? 0xff792a : 0xffb14f;
    o.position.set(x, y, -d).addScaledVector(dir, -0.5 * length);
    o.scale.set(width, width, length);
    this.lines.put(o, this.tint.setHex(0xfff7cd));
    o.scale.set(width * 2.6, width * 2.6, length);
    this.aura.put(o, this.tint.setHex(hot));
    this.halo(x, y, -d, hot, heavy ? 4.3 : 2.35, 0.9);
    this.halo(x, y, -d, 0xfffadd, heavy ? 1.85 : 1.1);
  }

  private flash(f: Flight, c: Combat, cockpit: boolean) {
    const beam = c.family === "Laser",
      pod = c.family === "Missiles",
      heavy = c.active === 1;
    const fresh = this.previous !== c || this.lastVolley !== c.volley;
    this.previous = c;
    this.lastVolley = c.volley;
    if (!c.flash || f.phase) return;
    const strength = beam ? 0.68 : c.flash ** 2;
    const color = beam ? 0xff121d : 0xff8c34;
    const size = beam ? 1.8 : heavy ? 5.6 : pod ? 3.3 : 3.15;
    const count = c.active === 0 ? 4 : beam ? 1 : 2;
    for (let i = 0; i < count; i++) {
      const side = (i % 2 === 0 ? -1 : 1) * (i < 2 ? 1 : 0.7);
      if (pod && c.current.count === 1 && side !== c.lastSide) continue;
      const p = socket(f, side);
      const z = -p.d;
      if (!beam && fresh) {
        this.wake.puff(
          p.x,
          p.y,
          z,
          size * 0.64,
          0.4,
          0x98918a,
          heavy ? 0.65 : 0.36,
        );
        this.wake.puff(
          p.x,
          p.y + 0.2,
          z + 0.6,
          size * 0.5,
          0.3,
          0xc0bab4,
          0.32,
        );
      }
      if (cockpit) continue;
      this.halo(p.x, p.y, z, color, size * 2.1, strength);
      this.halo(p.x, p.y, z, 0xfff4ca, size * 0.85, Math.sqrt(strength));
      if (!beam && !pod && c.flash > 0.4) {
        const o = this.part;
        const a = Math.sin(f.world * 94 + i) * 0.5;
        for (let j = 0; j < 5; j++) {
          const angle = a + j * goldenAngle;
          this.dir
            .set(0.66 * Math.cos(angle), 0.65 * Math.sin(angle), -1)
            .applyQuaternion(this.frame.quaternion)
            .normalize();
          o.position
            .set(p.x, p.y, z)
            .addScaledVector(this.dir, 0.23 * size * strength);
          o.quaternion.setFromUnitVectors(forward, this.dir);
          o.scale.set(
            0.12 * size * strength,
            0.08 * size * strength,
            0.45 * size * strength,
          );
          this.sparks.put(o, this.tint.setHex(j % 2 ? 0xff821d : 0xffdf80));
        }
      }
    }
  }

  private groundHit(h: Combat["hits"][number], u: number, light: boolean) {
    const water = h.reaction === "spray",
      snow = h.reaction === "snow";
    const { x, y, d, radius: r, color } = h;
    const o = this.part;
    const fade = (1 - u) ** 1.5;
    if (water) {
      for (let j = 0; j < 2; j++) {
        o.position.set(x, y + 0.18, -d);
        o.rotation.set(-Math.PI / 2, 0, 0);
        o.scale.setScalar(r * (0.1 + u * (1.75 - j * 0.4)));
        this.rings.put(
          o,
          this.tint.setHex(0xdcf6ff).multiplyScalar(fade * 0.48),
        );
      }
    }
    if (!water)
      this.halo(x, y + 0.65, -d, 0xff9731, r * 2.7, Math.max(0, 1 - 6 * u));
    const n = light ? 6 : 11;
    for (let i = 0; i < n; i++) {
      const a = i * goldenAngle + d;
      const side = r * (0.67 + 0.3 * Math.sin(i * 1.6)) * Math.sqrt(u);
      const height = r * (0.35 + Math.sin(a * 4.3) * 0.19) * (water ? 1.5 : 1);
      const px = x + side * Math.cos(a),
        pz = -d + side * Math.sin(a);
      const py =
        y + 0.1 + height * (water ? Math.sin(u * Math.PI) : Math.sqrt(u));
      this.vapor.put(
        px,
        py,
        pz,
        r * (0.42 + u * 0.83),
        color,
        fade * (water ? 0.58 : 0.44),
        a * 0.12 + u * 0.3,
        water ? 1.8 : 1,
      );
      if (u > 0.67) continue;
      o.position.set(px, py + height * 0.36, pz);
      o.rotation.set(0.4 * Math.sin(a), 0, 0.44 * Math.cos(a));
      o.scale.set(0.04 * r * fade, 0.2 * r * fade, 0.034 * r * fade);
      if (water || snow)
        this.sparks.put(o, this.tint.setHex(0xd9eeff).multiplyScalar(fade));
      else this.panels.put(o, this.tint.setHex(0x554c43));
    }
  }

  private burst(h: Combat["hits"][number], light: boolean) {
    const u = Math.min(1, h.age / h.life);
    if (
      h.reaction === "spray" ||
      h.reaction === "dust" ||
      h.reaction === "snow"
    ) {
      this.groundHit(h, u, light);
      return;
    }
    const wreck = h.reaction === "wreck",
      pulse = h.reaction === "pulse";
    const { x, y, d, radius: r } = h;
    const color = pulse ? h.color : 0xff7620;
    const o = this.part;
    const hot = Math.max(0, 1 - u * (wreck ? 3.7 : 2.7));
    const fade = (1 - u) ** 2;
    if (pulse) {
      o.position.set(x, y, -d);
      o.quaternion.copy(this.face);
      o.scale.setScalar(r * Math.sqrt(u + 0.004));
      this.rings.put(o, this.tint.setHex(color).multiplyScalar(fade));
    }
    if (wreck) {
      const size = r * (0.32 + Math.sqrt(u));
      for (let i = 0; i < (light ? 8 : 15); i++) {
        const a = i * goldenAngle + d,
          distance = size * (0.33 + 0.22 * Math.sin(i * 7));
        const px = x + Math.cos(a) * distance + u * 1.6,
          py = y + Math.sin(a) * distance + u * r * 0.88;
        const pz = -d + Math.sin(a * 3.6) * distance;
        const w = size * (0.85 + 0.38 * Math.cos(i * 3.6));
        this.vapor.put(
          px,
          py,
          pz,
          w * 1.34,
          i % 3 ? 0x383738 : 0x615f5a,
          (1 - u) * 0.89,
          a + u,
        );
        const fire = Math.max(0, 1 - u * (2.6 + 0.8 * Math.cos(i)));
        if (fire > 0) {
          this.vapor.put(
            px,
            py,
            pz,
            w,
            i % 2 ? 0xff6726 : 0xffad3d,
            fire,
            a + u * 2,
          );
          this.halo(px, py, pz, 0xff5818, w * 1.5, fire);
        }
      }
    } else if (!pulse) {
      this.vapor.put(
        x,
        y + u * r * 0.39,
        -d,
        r * (1 + u),
        0x8f8479,
        fade * 0.55,
        x + u,
      );
    }
    if (hot > 0) {
      this.halo(x, y, -d, color, r * 2.55, hot);
      this.halo(x, y, -d, 0xfff1cf, r * 1.25, hot);
      this.halo(x, y, -d, 0xffb451, r * 3.45, hot * 0.54, 0.095);
    }
    const n = wreck ? (light ? 20 : 38) : light ? 6 : 11;
    for (let i = 0; i < n; i++) {
      const a = i * goldenAngle + x,
        z = (i * 2) / n - 1,
        v = Math.sqrt(1 - z * z);
      this.dir.set(Math.cos(a) * v, Math.sin(a) * v, z);
      const speed = 0.55 + 0.52 * Math.sin(i * 3.2 + d);
      const k = Math.min(1, u * (wreck ? 2 : 1));
      const span = r * (0.14 + (1 - (1 - k) ** 3) * speed * 1.48);
      o.position
        .set(x, y - r * u * u * (wreck ? 2.6 : 0.57), -d)
        .addScaledVector(this.dir, span);
      if (wreck && i % 4 === 0) {
        o.rotation.set(a * 3 + u * 6, a * 2 + u * 9, a + u * 4);
        const chip = 0.42 * (1 - u);
        o.scale.set(chip, chip * 0.48, chip * 2.6);
        this.panels.put(o, this.tint.setHex(i % 3 ? 0x22292f : 0x606368));
      } else if (k < 1) {
        this.dir.y -= u * 0.8;
        o.quaternion.setFromUnitVectors(forward, this.dir.normalize());
        const w = (wreck ? 0.16 : 0.084) * (1 - k);
        o.scale.set(w, w, w * (5 + 6 * speed));
        this.sparks.put(o, this.tint.setHex(i % 3 ? color : 0xffefb4));
        if (i % 3 === 0)
          this.halo(
            o.position.x,
            o.position.y,
            o.position.z,
            color,
            w * 13,
            0.86,
          );
      }
    }
  }

  update(
    f: Flight,
    combat: Combat,
    camera: T.Camera,
    cockpit: boolean,
    light = false,
  ) {
    this.root.visible = true;
    this.face.copy(camera.quaternion);
    this.vapor.begin(camera);
    this.wake.begin(combat, f.world);
    for (const batch of this.batches) batch.count = 0;
    for (const d of combat.drones) this.drone(d, f.world, f);
    this.frame.rotation.set(f.pitch, -f.yaw, f.bank, "YXZ");
    this.flash(f, combat, cockpit);
    for (const s of combat.shots) {
      if (s.kind === 2 || (s.kind === 1 && s.color === 0xff982c))
        this.wake.trail(s, light);
      this.shot(s);
    }
    for (const h of combat.hits) this.burst(h, light);
    this.wake.draw(this.vapor);
    this.vapor.upload();
    for (const batch of this.batches) batch.upload();
  }
}
