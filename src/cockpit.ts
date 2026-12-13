import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { paintInstruments } from "./instruments";
import { type Flight } from "./sim";

// The cabin uses its own near field. This keeps the panel sharp without
// sacrificing the depth precision of the terrain several kilometres away.
const V = T.Vector3;
const trim = 0x4c6173,
  carbon = 0x101822,
  edge = 0x263442,
  dark = 0x060c13,
  steel = 0x758795;
const ice = 0x6af5ff,
  amber = 0xff9b32;
const box = new T.BoxGeometry(),
  cylinder = new T.CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2);
type XYZ = [number, number, number];
class Parts {
  private solid: T.BufferGeometry[] = [];
  private lit: T.BufferGeometry[] = [];
  private add(
    primitive: T.BufferGeometry,
    scale: XYZ,
    pos: XYZ,
    color: number,
    rot: T.Quaternion,
    glow = false,
  ) {
    const geo = primitive.clone();
    geo.applyMatrix4(
      new T.Matrix4().compose(new V(...pos), rot, new V(...scale)),
    );
    const rgb = new T.Color(color),
      count = geo.attributes.position.count,
      colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) rgb.toArray(colors, i * 3);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    (glow ? this.lit : this.solid).push(geo);
  }
  plate(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    glow = false,
  ) {
    this.add(box, [w, h, d], [x, y, z], color, new T.Quaternion(), glow);
  }
  dial(
    x: number,
    y: number,
    z: number,
    r: number,
    depth: number,
    color: number,
  ) {
    this.add(cylinder, [r, r, depth], [x, y, z], color, new T.Quaternion());
  }
  rail(
    a: XYZ,
    b: XYZ,
    width: number,
    depth: number,
    color: number,
    glow = false,
  ) {
    const start = new V(...a),
      v = new V(...b).sub(start);
    const q = new T.Quaternion().setFromUnitVectors(
      new V(0, 1, 0),
      v.clone().normalize(),
    );
    this.add(
      box,
      [width, v.length() + 1, depth],
      start.addScaledVector(v, 0.5).toArray(),
      color,
      q,
      glow,
    );
  }
  wall(
    x: number,
    z: number,
    endX: number,
    endZ: number,
    y: number,
    height: number,
    depth: number,
    color: number,
    glow = false,
  ) {
    this.add(
      box,
      [Math.hypot(endZ - z, endX - x), height, depth],
      [(x + endX) / 2, y, (z + endZ) / 2],
      color,
      new T.Quaternion().setFromAxisAngle(
        new V(0, 1, 0),
        Math.atan2(z - endZ, endX - x),
      ),
      glow,
    );
  }
  join(group: T.Group) {
    for (const batch of [this.solid, this.lit]) {
      if (!batch.length) continue;
      const mesh = new T.Mesh(
        mergeGeometries(batch),
        batch === this.lit
          ? new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
          : new T.MeshStandardMaterial({
              vertexColors: true,
              metalness: 0.34,
              roughness: 0.54,
            }),
      );
      group.add(mesh);
      for (const g of batch) g.dispose();
    }
  }
}

export class Cabin {
  private scene = new T.Scene();
  private eye = new T.PerspectiveCamera(53.13, 1, 3, 1600);
  private canopy = new T.Group();
  private dash = new T.Group();
  private ctx = document
    .createElement("canvas")
    .getContext("2d", { alpha: false })!;
  private atlas: T.CanvasTexture;
  private key = new T.DirectionalLight(0xe5f3ff, 2.15);
  private lastFrame = -1;
  private reflection = new T.DirectionalLight(0xff9c55, 0);
  constructor() {
    const canvas = this.ctx.canvas;
    canvas.width = 1152;
    canvas.height = 288;
    this.atlas = new T.CanvasTexture(canvas);
    this.atlas.colorSpace = T.SRGBColorSpace;
    this.atlas.generateMipmaps = false;
    this.atlas.minFilter = T.LinearFilter;
    this.scene.add(
      this.canopy,
      this.dash,
      new T.HemisphereLight(0xb9dbff, 0x689fc1, 1.55),
      this.key,
    );
    this.key.position.set(-4, 7, 2);
    const fill = new T.DirectionalLight(0x7ce8ff, 1.6);
    fill.position.set(4, -2, 4);
    this.reflection.position.set(3, 2, 1);
    this.scene.add(fill, this.reflection);
    this.frame();
    this.console();
  }
  private frame() {
    const parts = new Parts();
    // Laminated windscreen supports, side windows and recessed sun visor.
    parts.plate(0, 352, -90, 1500, 142, 1250, carbon);
    parts.plate(0, -646, 0, 1500, 80, 1540, dark);
    parts.plate(0, -420, -730, 1350, 422, 120, dark);
    parts.plate(0, 282, -571, 1060, 12, 43, edge);
    parts.plate(0, 281, -556, 1060, 3, 22, trim);
    parts.plate(0, 279, -595, 980, 6, 20, dark);
    for (const sign of [-1, 1]) {
      const brace = (
        shift: number,
        width: number,
        depth: number,
        z: number,
        color: number,
      ) => {
        parts.rail(
          [sign * (300 + shift), 298, z],
          [sign * (486 + shift), -205, z + 68],
          width,
          depth,
          color,
        );
      };
      brace(0, 38, 30, -570, dark);
      brace(-2, 26, 22, -551, trim);
      brace(-2, 21, 22, -546, carbon);
      brace(-14, 3, 8, -557, steel);
      brace(11, 2, 12, -550, edge);
      for (let i = 0; i < 7; i++) {
        const r = i / 7 + 0.03;
        parts.dial(
          sign * (298 + r * 186),
          298 - r * 503,
          -532 + 68 * r,
          3.6,
          13,
          steel,
        );
        parts.dial(
          sign * (298 + r * 186),
          298 - r * 503,
          -525 + 68 * r,
          2.1,
          1.4,
          dark,
        );
      }
      parts.rail(
        [sign * 246, 286, -556],
        [sign * 366, 228, -530],
        23,
        44,
        carbon,
      );
      parts.rail([sign * 246, 278, -536], [sign * 357, 224, -510], 3, 6, trim);
      for (let j = 0; j < 4; j++)
        parts.plate(
          sign * (266 + j * 10),
          273 - j * 5,
          -507,
          5,
          3,
          4,
          j === 3 ? amber : ice,
          true,
        );
      // Continue the side sill into the door so a pilot looking down and
      // sideways sees the inside of the cabin, even at maximal head travel.
      parts.wall(sign * 394, -577, sign * 633, -187, -413, 500, 44, carbon);
      parts.wall(sign * 391, -578, sign * 628, -185, -165, 28, 58, edge);
      parts.wall(sign * 375, -568, sign * 610, -177, -151, 4, 16, trim);
      parts.wall(sign * 421, -481, sign * 574, -226, -188, 2, 20, ice, true);
      parts.plate(sign * 632, -387, 230, 60, 536, 887, carbon);
      parts.plate(sign * 629, -131, 230, 77, 26, 873, edge);
      parts.plate(sign * 603, -116, 230, 19, 5, 873, trim);
      parts.plate(sign * 592, -220, -39, 42, 53, 226, dark);
      parts.plate(sign * 565, -203, -49, 29, 16, 129, trim);
      parts.plate(sign * 632, 0, -60, 90, 610, 80, carbon);
      parts.plate(sign * 583, 69, -60, 6, 368, 62, edge);
      parts.plate(sign * 579, 77, -60, 5, 349, 44, dark);
      parts.plate(sign * 632, 265, 111, 90, 76, 789, edge);
      parts.wall(sign * 392, -555, sign * 649, -195, 260, 57, 54, edge);
    }
    parts.join(this.canopy);
  }
  private console() {
    const surround = new Parts();
    // Keep the sun hood behind the three tilted screens, including the
    // far top corners. A solid pedestal fills the space below in portrait.
    surround.plate(0, -530, -660, 1540, 640, 106, carbon);
    surround.plate(0, -519, -630, 650, 670, 100, dark);
    surround.plate(0, -138, -630, 538, 35, 92, edge);
    surround.plate(0, -126, -560, 548, 21, 16, carbon);
    surround.plate(0, -117, -556, 538, 2, 8, trim);
    surround.plate(0, -137, -566, 535, 5, 8, dark);
    surround.plate(0, -482, -517, 568, 454, 55, carbon);
    for (const s of [-1, 1]) {
      surround.plate(s * 145, -393, -479, 268, 264, 36, edge);
      for (let row = 0; row < 4; row++) {
        const y = -287 - row * 52;
        surround.plate(s * 145, y, -459, 250, 44, 10, dark);
        for (let col = 0; col < 7; col++) {
          const x = s * (44 + col * 33);
          surround.plate(x, y, -450, 24, 28, 12, trim);
          surround.plate(x, y - 2, -444, 21, 22, 4, carbon);
          if ((col + row) % 3)
            surround.plate(
              x,
              y + 5,
              -441,
              10,
              2,
              2,
              row === 2 ? 0x77553a : 0x377080,
              true,
            );
        }
      }
      surround.rail(
        [s * 261, -126, -541],
        [s * 375, -201, -482],
        24,
        70,
        carbon,
      );
      surround.rail([s * 263, -116, -540], [s * 376, -191, -486], 4, 48, trim);
      surround.plate(s * 454, -253, -498, 255, 127, 70, edge);
      surround.plate(s * 440, -190, -489, 200, 12, 84, carbon);
      // Backlit key stacks and rotary selectors outboard of each display.
      for (let j = 0; j < 3; j++) {
        const x = s * (285 + j * 32);
        surround.dial(x, -207 - j * 5, -455, 13, 24, dark);
        surround.dial(x, -207 - j * 5, -439, 10, 12, trim);
        surround.dial(x, -207 - j * 5, -432, 8, 4, carbon);
        surround.plate(x, -203 - j * 5, -429, 1.8, 6, 1, ice, true);
      }
      for (let i = 0; i < 6; i++)
        for (let j = 0; j < 2; j++) {
          const x = s * (276 + i * 18),
            y = -233 - j * 16;
          surround.plate(x, y, -450, 15, 12, 10, dark);
          surround.plate(x, y, -444, 12, 9, 3, trim);
          if ((i + 2 * j) % 4 !== 0)
            surround.plate(
              x,
              y,
              -441,
              8,
              2,
              2,
              i % 3 === 1 ? amber : ice,
              true,
            );
        }
      for (let i = 0; i < 10; i++)
        surround.plate(
          s * (118 + i * 13),
          -124,
          -549,
          9,
          3,
          2,
          i === 3 ? amber : i < 3 ? ice : trim,
          i < 4,
        );
      for (let j = 0; j < 8; j++)
        surround.plate(s * (33 + j * 8), -125, -549, 4, 7, 4, dark);
    }
    surround.join(this.dash);
    const screenMat = new T.MeshBasicMaterial({
      map: this.atlas,
      toneMapped: false,
    });
    for (let i = -1; i <= 1; i++) {
      const mount = new T.Group();
      mount.position.set(
        i * 172,
        -187 + Math.abs(i) * 5,
        -519 + Math.abs(i) * 10,
      );
      mount.rotation.set(-0.24, -i * 0.18, 0, "YXZ");
      const frame = new Parts();
      frame.plate(0, 0, -14, 174, 129, 20, dark);
      frame.plate(0, 0, -4, 166, 116, 12, trim);
      frame.plate(0, 0, -1, 161, 112, 10, carbon);
      frame.plate(0, 0, 4, 132, 102, 4, dark);
      for (const s of [-1, 1]) {
        for (let j = 0; j < 6; j++) {
          const y = -36 + j * 14;
          frame.plate(s * 73, y, 6, 10, 10, 6, dark);
          frame.plate(s * 73, y, 10, 8, 7, 4, edge);
          frame.plate(
            s * 73,
            y,
            12.5,
            4,
            1,
            1,
            j === 2 && s === 1 ? amber : ice,
            true,
          );
        }
        for (const side of [-1, 1]) {
          frame.dial(s * 74, side * 48, 5, 4, 6, steel);
          frame.dial(s * 74, side * 48, 9, 2, 2, dark);
        }
      }
      for (let j = 0; j < 8; j++)
        frame.plate(-53 + j * 15, -55, 6, 11, 5, 5, trim);
      frame.join(mount);
      const screen = new T.PlaneGeometry(126, 94.5);
      const uv = screen.attributes.uv;
      for (let j = 0; j < uv.count; j++)
        uv.setX(j, (i + 1 + 0.003 + uv.getX(j) * 0.994) / 3);
      const display = new T.Mesh(screen, screenMat);
      display.position.z = 7;
      mount.add(display);
      this.dash.add(mount);
    }
  }
  draw(
    renderer: T.WebGLRenderer,
    f: Flight,
    aspect: number,
    pan: number,
    tilt: number,
    lightning: boolean,
    mobile: boolean,
    touch: boolean,
  ) {
    if (this.eye.aspect !== aspect) {
      this.eye.aspect = aspect;
      this.eye.updateProjectionMatrix();
    }
    this.eye.rotation.set(tilt - 0.04 * f.pitch, -pan, 0.035 * f.bank, "YXZ");
    this.eye.position.set(
      f.bank * -2,
      Math.sin(f.world * 36) * 0.27 * f.rpm + f.boost * 1.5,
      0,
    );
    this.canopy.scale.x = aspect / (16 / 9);
    const portrait = aspect <= 1;
    // Leave space for the two touch zones on either side in landscape.
    // In portrait put the instrument row above the pilot's thumbs.
    const scale = Math.min(
      1.06,
      aspect * (portrait ? 0.78 : touch ? 0.51 : 0.75),
    );
    this.dash.scale.set(scale, scale, 1);
    const middle = portrait && touch ? 94 : touch && aspect < 1.65 ? 191 : 182;
    this.dash.position.y = 187 * scale - middle;
    const c = f.combat;
    this.reflection.color.setHex(c.family === "Laser" ? 0xff1830 : 0xff8836);
    this.reflection.position.x = 3 * c.lastSide;
    this.reflection.intensity =
      c.family === "Laser"
        ? c.flash
          ? 0.76
          : 0
        : c.flash ** 2 * (c.active === 1 ? 3.4 : 1.7);
    this.key.intensity = lightning
      ? 7
      : f.area === 3
        ? 1.1
        : f.storm
          ? 1.8
          : 3.1;
    if (
      f.time < this.lastFrame ||
      f.time - this.lastFrame >= (mobile ? 1 / 15 : 1 / 24)
    ) {
      paintInstruments(this.ctx, f);
      this.atlas.needsUpdate = true;
      this.lastFrame = f.time;
    }
    const previous = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.clearDepth();
      renderer.render(this.scene, this.eye);
    } finally {
      renderer.autoClear = previous;
    }
  }
}
