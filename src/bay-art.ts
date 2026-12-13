import * as T from "three";
import { bayPose, type Combat } from "./combat";
import type { Flight } from "./sim";

const shadow = 0x09131f,
  carbon = 0x1c2939,
  graphite = 0x455569,
  titanium = 0x94a6b7,
  silver = 0xcad4d7,
  stripe = 0xd58035;
const sides = [-1, 1] as const;

// Faceted shoulders around a flatter center section catch the valley light
// even when the equipment is only a dozen pixels wide in the chase camera.
function shell() {
  const outline = [
    [-0.58, -1],
    [0.58, -1],
    [1, -0.58],
    [1, 0.58],
    [0.58, 1],
    [-0.58, 1],
    [-1, 0.58],
    [-1, -0.58],
  ];
  const vertices: number[] = [];
  const rim = (i: number, z: number, scale: number) => {
    const [x, y] = outline[i % 8];
    vertices.push(x * scale * 0.5, y * scale * 0.5, z);
  };
  const sections = [
    [-0.5, 0.78],
    [-0.38, 1],
    [0.42, 1],
    [0.5, 0.85],
  ];
  for (let i = 0; i < 8; ++i) {
    for (let j = 1; j < sections.length; ++j) {
      const [a, r] = sections[j - 1],
        [b, s] = sections[j];
      rim(i, a, r);
      rim(i + 1, a, r);
      rim(i, b, s);
      rim(i, b, s);
      rim(i + 1, a, r);
      rim(i + 1, b, s);
    }
    vertices.push(0, 0, -0.5);
    rim(i + 1, -0.5, 0.78);
    rim(i, -0.5, 0.78);
    vertices.push(0, 0, 0.5);
    rim(i, 0.5, 0.85);
    rim(i + 1, 0.5, 0.85);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.computeVertexNormals();
  return g;
}

// The three batches share the aircraft's local transform. No additional
// material variants or scene nodes are needed when the silhouette changes.
class Parts extends T.InstancedMesh {
  private readonly part = new T.Object3D();
  private readonly tint = new T.Color();

  constructor(
    geometry: T.BufferGeometry,
    material: T.Material,
    capacity: number,
  ) {
    super(geometry, material, capacity);
    this.frustumCulled = false;
    this.count = 0;
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.setColorAt(0, this.tint);
    this.instanceColor!.setUsage(T.DynamicDrawUsage);
  }

  put(
    color: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    roll = 0,
    yaw = 0,
    pitch = 0,
  ) {
    const p = this.part;
    p.position.set(x, y, z);
    p.rotation.set(pitch, yaw, roll);
    p.scale.set(width, height, depth);
    p.updateMatrix();
    this.setMatrixAt(this.count, p.matrix);
    this.setColorAt(this.count++, this.tint.setHex(color));
  }

  upload() {
    this.visible = this.count > 0;
    if (this.visible) {
      this.instanceMatrix.needsUpdate = true;
      this.instanceColor!.needsUpdate = true;
    }
  }
}

export class BayArt extends T.Group {
  private readonly metal = new T.MeshStandardMaterial({
    roughness: 0.35,
    metalness: 0.55,
    envMapIntensity: 1.15,
  });
  private readonly body = new Parts(shell(), this.metal, 48);
  private readonly trim = new Parts(new T.BoxGeometry(), this.metal, 64);
  private readonly light = new Parts(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ toneMapped: false }),
    24,
  );

  constructor() {
    super();
    this.name = "Vesper • retractable fairings";
    this.add(this.body, this.trim, this.light);
    this.visible = false;
  }

  update(c: Combat, f: Flight) {
    this.visible = c.deploy > 0 && !f.phase;
    if (!this.visible) return;
    this.body.count = this.trim.count = this.light.count = 0;
    const { span, y, z, slide, spread } = bayPose(c);
    const pulse = c.flash * c.flash;
    if (c.family === "Laser") {
      this.prism(y, z, spread, pulse);
    } else {
      const pod = c.family === "Missiles";
      for (const s of sides) {
        const x = s * span;
        if (span > 1.17) {
          // A dark folding shoulder, with a silver reveal on the trailing edge.
          const run = span - 1.04;
          const sweep = 0.21 + 0.21 * f.boost;
          const mid = (span + 1.04) / 2;
          const angle = Math.atan2(y + 0.3, run);
          const length = Math.hypot(run, y + 0.3) + 0.36;
          this.body.put(
            carbon,
            s * mid,
            (y - 0.12) / 2,
            0.28,
            length,
            0.24,
            1.23,
            s * angle,
            -s * sweep,
          );
          this.trim.put(
            titanium,
            s * mid,
            (y - 0.24) / 2,
            0.87,
            length - 0.14,
            0.075,
            0.16,
            s * angle,
            -s * sweep,
          );
          this.body.put(
            graphite,
            s * (span - 0.34),
            y + 0.22,
            0.37,
            0.65,
            0.45,
            1.55,
            s * 0.09,
            -s * 0.1,
          );
        }
        // Mirror the game's suspension animation in the moving rear panels.
        const live = !pod || c.current.count > 1 || c.lastSide === s;
        const light = live ? pulse : 0;
        const travel = live ? c.kick * 0.44 : 0;
        this.fairing(x, y, s, pod, slide, light, f.boost, travel);
        if (pod) this.capsule(x, y, z, light);
        else this.blade(x, y, c.active === 0, z, pulse);
      }
    }
    this.body.upload();
    this.trim.upload();
    this.light.upload();
  }

  private fairing(
    x: number,
    y: number,
    s: number,
    pod: boolean,
    open: number,
    pulse: number,
    boost: number,
    travel: number,
  ) {
    const w = pod ? 1.36 : 1.15;
    const h = pod ? 1.07 : 0.84;
    const rear = (pod ? 1.62 : 1.39) + travel;
    const z = rear - 1.14;
    // Split shell with a dark seam and two sliding, asymmetric lips.
    this.body.put(carbon, x, y, z, w, h, 2.28);
    this.body.put(
      graphite,
      x,
      y + 0.25 * h,
      z - open * 0.13,
      w + 0.055,
      0.58 * h,
      2.17,
      -s * 0.06,
    );
    this.body.put(
      graphite,
      x,
      y - 0.32 * h,
      z + open * 0.07,
      w * 0.86,
      0.43 * h,
      2.06,
    );
    const lip = x + s * (w / 2 - 0.05);
    this.trim.put(titanium, lip, y + 0.05, z, 0.12, 0.08, 1.78);
    this.trim.put(stripe, lip + s * 0.06, y + 0.05, z + 0.37, 0.02, 0.09, 0.32);
    this.trim.put(carbon, x, y + h * 0.53, z - 0.15, w * 0.49, 0.06, 1.22);
    for (let j = 0; j < 5; ++j)
      this.trim.put(
        titanium,
        x,
        y + 0.54 * h,
        z + 0.26 - j * 0.19,
        w * 0.42,
        0.058,
        0.055,
        0,
        s * 0.18,
        -0.33,
      );

    // Large stepped rear face with a recessed status line, visible from chase.
    this.body.put(titanium, x, y, rear, w * 0.89, h * 0.87, 0.13);
    this.body.put(shadow, x, y, rear + 0.048, w * 0.77, h * 0.76, 0.11);
    for (const sign of sides)
      this.trim.put(
        graphite,
        x,
        y + sign * h * 0.15,
        rear + 0.109,
        w * 0.46,
        0.049,
        0.04,
      );
    this.light.put(
      pulse > 0.34 ? 0xffdfaa : pod ? 0xff9942 : 0x87d7e4,
      x,
      y,
      rear + 0.115,
      w * (0.26 + pulse * 0.16),
      0.045 + pulse * 0.046,
      0.038,
    );
    for (const sign of sides)
      this.trim.put(
        silver,
        x + sign * w * 0.31,
        y,
        rear + 0.11,
        0.049,
        0.078,
        0.026,
      );
    // Raked outer chine folds down as the swept wings come back.
    const tilt = -s * (0.41 + boost * 0.55 + (1 - open) * 0.42);
    this.body.put(
      graphite,
      lip,
      y + 0.19,
      z + 0.35,
      0.13,
      0.58,
      1.35,
      tilt,
      -s * 0.14,
      0.35,
    );
    this.trim.put(
      stripe,
      lip + s * 0.105,
      y + 0.39,
      z + 0.6,
      0.14,
      0.068,
      0.6,
      tilt,
      -s * 0.14,
      0.04,
    );
  }

  private blade(
    x: number,
    y: number,
    paired: boolean,
    end: number,
    pulse: number,
  ) {
    const width = paired ? 0.31 : 0.55;
    const flex = pulse * (paired ? 0.06 : 0.14);
    for (let j = 0; j < (paired ? 2 : 1); ++j) {
      const u = x + (paired ? (j - 0.5) * 0.51 : 0);
      const len = -end - 0.22;
      this.body.put(carbon, u, y, end + len / 2, width, width, len);
      this.body.put(
        titanium,
        u,
        y,
        end + 0.32 + flex,
        width * 1.2,
        width * 1.2,
        0.23,
      );
      this.body.put(
        graphite,
        u,
        y,
        end + 0.13,
        width * 1.09,
        width * 1.09,
        0.25,
      );
      this.body.put(shadow, u, y, end, width * 0.78, width * 0.78, 0.035);
      this.light.put(
        pulse > 0.18 ? 0xffecbe : 0x82472b,
        u,
        y,
        end - 0.02,
        width * 0.4,
        width * 0.15,
        0.012,
      );
      this.body.put(
        graphite,
        u,
        y,
        -0.57 + flex,
        width * 1.34,
        width * 1.34,
        0.75,
      );
    }
  }

  private capsule(x: number, y: number, z: number, pulse: number) {
    this.body.put(titanium, x, y, z + 0.58, 1.17, 0.92, 1.22);
    this.body.put(graphite, x, y, z + 0.21, 1.19, 0.97, 0.48);
    this.body.put(shadow, x, y, z, 1.1, 0.89, 0.14);
    for (const j of sides) {
      this.body.put(carbon, x + j * 0.24, y, z - 0.046, 0.39, 0.59, 0.09);
      this.light.put(
        pulse > 0.25 ? 0xffedb7 : 0xb87737,
        x + j * 0.24,
        y,
        z - 0.096,
        0.16,
        0.046,
        0.02,
      );
    }
    this.trim.put(stripe, x, y + 0.46, z + 0.55, 0.66, 0.028, 0.11);
  }

  private prism(y: number, z: number, spread: number, pulse: number) {
    this.body.put(carbon, 0, y, z + 0.74, 0.75, 0.67, 1.72);
    this.body.put(titanium, 0, y, z + 0.15, 0.68, 0.62, 0.41);
    this.body.put(shadow, 0, y, z, 0.6, 0.54, 0.21);
    this.light.put(
      pulse > 0.1 ? 0xffedec : 0xd83439,
      0,
      y,
      z - 0.109,
      0.27,
      0.16,
      0.036,
    );
    for (const s of sides) {
      this.body.put(
        graphite,
        s * (0.23 + spread * 0.18),
        y,
        z + 0.49,
        0.2,
        0.65,
        1.39,
        -s * 0.18,
        s * 0.1,
      );
      this.trim.put(silver, s * 0.5, y, z + 0.47, 0.05, 0.06, 0.64);
    }
  }
}
