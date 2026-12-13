import { Cabin } from "./cockpit";
import { placePilot, type CameraMode } from "./perspective";
import { BayArt } from "./bay-art";
import { EnergyView } from "./energy-view";
import { SlalomView } from "./slalom-view";
import { waterfall } from "./detail";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  Landscape,
  V,
  basic,
  box,
  metal,
  haze,
  spriteMap,
  tau,
} from "./landscape";
import { Flight, Pose, clamp, ground, mix, sample, spine } from "./sim";
export const paints = [0x425169, 0xe5ebf0, 0xd54113, 0x188889, 0xbd995a];
const cyan = 0x51faff,
  orange = 0xff6524;
function apply(o: T.Object3D, p: Pose) {
  o.position.set(p.x, p.y, -p.d);
  o.rotation.set(p.pitch, -p.yaw, p.bank, "YXZ");
}
// Preintegrate the blades' swept arcs. Unlike a stack of transparent blades,
// this stays legible at 30 Hz and adds only one draw per rotor.
function sweptDisc(radius: number, blades: number) {
  const n = blades === 4 ? 256 : 64;
  const pixels = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const u = (((i % n) + 0.5) * 2) / n - 1;
    const v = ((Math.floor(i / n) + 0.5) * 2) / n - 1;
    const r = Math.hypot(u, v);
    const streak = (0.5 + 0.5 * Math.cos(Math.atan2(v, u) * blades)) ** 2;
    const edge = blades === 4 && r > 0.96;
    const density = (0.085 + streak * 0.23) * clamp(1.46 - r, 0.6, 1.2);
    pixels.set(
      edge
        ? [255, 160, 89, 255 * (0.16 + 0.34 * streak)]
        : [14, 27, 47, 255 * density],
      i * 4,
    );
  }
  const texture = new T.DataTexture(pixels, n, n);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipMapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const disc = new T.Mesh(
    new T.RingGeometry(radius * 0.1, radius, 64),
    new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  );
  disc.material.forceSinglePass = true;
  return disc;
}
// The hangar, relay markers and pass are mostly identical rigid pieces.
// Keep moving parts separate and submit each fixed set in one draw.
function batchFixed(group: T.Group, exclude: T.Mesh[] = []) {
  const sets = new Map<string, T.Mesh[]>();
  for (const o of group.children) {
    if (!(o instanceof T.Mesh) || o.children.length || exclude.includes(o))
      continue;
    const key = o.geometry.id + "/" + o.material.id;
    const batch = sets.get(key);
    if (batch) batch.push(o);
    else sets.set(key, [o]);
  }
  for (const batch of sets.values()) {
    if (batch.length < 2) continue;
    const first = batch[0];
    const mesh = new T.InstancedMesh(
      first.geometry,
      first.material,
      batch.length,
    );
    batch.forEach((part, i) => {
      part.updateMatrix();
      mesh.setMatrixAt(i, part.matrix);
      group.remove(part);
    });
    group.add(mesh);
  }
}
export class View {
  scene = new T.Scene();
  effects = new EnergyView(this.scene);
  private bay = new BayArt();
  private reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  cam = new T.PerspectiveCamera(64, 1, 0.12, 4200);
  renderer: T.WebGLRenderer;
  mist = spriteMap();
  land: Landscape;
  sun = new T.DirectionalLight(0xffddae, 3);
  flash = new T.PointLight(0xcbeaff, 0, 1400, 1);
  hemi = new T.HemisphereLight(0xc2dfff, 0x51687d, 1.86);
  craft = new T.Group();
  private rotorArc = sweptDisc(7.45, 4);
  private fanArc = sweptDisc(0.84, 14);
  private washPhase = 0;
  private wheels = 1;
  private roll = 0;
  private previousView = 0;
  copy = new T.Group();
  record = new T.Group();
  base = new T.Group();
  gate = new T.Group();
  private readonly bankGate = new SlalomView();
  second = new T.Group();
  door: T.Mesh[] = [];
  jets: T.Sprite[] = [];
  marks: T.Mesh[] = [];
  wash: T.Sprite[] = [];
  lights: T.Sprite[] = [];
  trail = new T.Line(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0x48bfff,
      transparent: true,
      opacity: 0.65,
    }),
  );
  wall = box(this.gate, basic(0x44baff), 0, 0, 0, 174, 86, 1);
  ringMat = basic(cyan);
  ring = new T.Mesh(new T.TorusGeometry(23, 0.44, 8, 80), this.ringMat);
  secret = new T.Mesh(new T.OctahedronGeometry(3), basic(0xffab25));
  wave = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.MeshBasicMaterial({
      color: cyan,
      transparent: true,
      wireframe: true,
      depthWrite: false,
    }),
  );
  boss = new T.Group();
  train = new T.Group();

  rocks = new T.Group();
  cascade = new T.Group();
  water!: T.ShaderMaterial;
  foam: T.Sprite[] = [];
  arch = new T.Group();
  rain = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      transparent: true,
      color: 0xc1d9ff,
      depthWrite: false,
    }),
  );
  bolt = new T.Line(new T.BufferGeometry(), basic(0xeaffff));
  shadow: T.Mesh;
  air = new T.Group();
  cameraMode: CameraMode = 0;
  private cabin?: Cabin;
  orbit = 0;
  tilt = 0;
  look = 0;
  readonly mobile =
    matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
  quality = this.mobile ? 1 : 2;
  private width = 0;
  private height = 0;
  scale = 1;
  frames = 0;
  period = 0;
  active = false;
  loaded = false;
  lost = false;
  lastFlash = -2;
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: !this.mobile,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.19;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.scene.fog = new T.FogExp2(0x8094a7, 0.00195);
    this.land = new Landscape(this.scene, this.mist);
    this.scene.add(
      this.air,
      this.copy,
      this.record,
      this.base,
      this.hemi,
      this.sun,
      this.sun.target,
      this.flash,
      this.gate,
      this.bankGate,
      this.second,
      this.trail,
      this.wave,
      this.secret,
      this.boss,
      this.train,

      this.rocks,
      this.rain,
      this.bolt,
    );
    this.air.add(this.craft, this.bay);
    this.rotorArc.rotation.set(-Math.PI / 2, 0, 0, "YXZ");
    this.fanArc.rotation.y = Math.PI / 2;
    this.air.add(this.rotorArc, this.fanArc);
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -32,
      right: 32,
      bottom: -32,
      top: 32,
      far: 200,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.shadow = new T.Mesh(
      new T.PlaneGeometry(14, 20),
      new T.MeshBasicMaterial({
        map: this.mist,
        color: 0x000008,
        opacity: 0.85,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);
    this.buildBase();
    this.buildEffects();
    batchFixed(this.base, this.door);
    batchFixed(this.gate, [this.wall]);
    batchFixed(this.train);
    this.resize();
    // Mobile browser bars can change the CSS viewport independently of orientation.
    if (typeof ResizeObserver !== "undefined")
      new ResizeObserver(() => this.resize()).observe(canvas);
    this.bolt.frustumCulled = false;
    this.bolt.geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(69), 3),
    );
    this.water = waterfall(this.land.rock);
    this.scene.add(this.cascade, this.arch);
    const sheet = new T.Mesh(new T.PlaneGeometry(213, 91), this.water);
    sheet.position.y = 45;
    this.cascade.add(sheet);
    const granite = new T.MeshStandardMaterial({
      map: this.land.rock,
      color: 0x536477,
      flatShading: true,
    });
    const crag = new T.DodecahedronGeometry(1, 1);
    for (const rockGroup of [this.cascade, this.arch]) {
      for (let j = -6; j <= 6; j++) {
        const b = new T.Mesh(crag, granite);
        b.position.set(j * 18, rockGroup === this.cascade ? 99 : 87, -13);
        b.scale.set(27, 21 + Math.sin(j * 39) * 6, 17);
        b.rotation.z = j * 0.12;
        rockGroup.add(b);
      }
      for (const side of [-1, 1])
        for (let j = 0; j < 4; j++) {
          const b = new T.Mesh(crag, granite);
          b.position.set(side * (82 + Math.sin(j * 9) * 10), j * 21, -10);
          b.scale.set(37, 38, 24);
          b.rotation.y = j;
          rockGroup.add(b);
        }
      batchFixed(rockGroup);
    }
    for (let i = 0; i < 21; i++)
      this.foam.push(
        haze(
          this.cascade,
          this.mist,
          0xbfefff,
          0.64,
          i * 10 - 100,
          2,
          2,
          46,
          18,
        ),
      );
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
      window.dispatchEvent(new Event("blur"));
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.lost = false;
      this.width = 0;
      this.frames = this.period = 0;
      this.resize();
    });
  }
  async load() {
    const { scene } = await new GLTFLoader().loadAsync("./models/vesper.glb");
    this.craft.add(scene);
    // Three's filtered reflections require a renderable half-float target.
    // Direct lighting remains available on WebGL 2 without that extension.
    const extensions = this.renderer.extensions;
    if (
      extensions.has("EXT_color_buffer_float") ||
      extensions.has("EXT_color_buffer_half_float")
    ) {
      const refresh = () => {
        const sky = this.land.sky;
        if (!sky.image) return;
        let env: T.Texture;
        if (this.mobile) {
          const probe = document.createElement("canvas");
          probe.width = 512;
          probe.height = 256;
          const ctx = probe.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(sky.image, 0, 0, 512, 256);
          env = new T.CanvasTexture(probe);
          env.colorSpace = T.SRGBColorSpace;
        } else env = sky.clone();
        env.mapping = T.EquirectangularReflectionMapping;
        env.needsUpdate = true;
        this.scene.environment = env;
        this.scene.environmentIntensity = 0.87;
      };
      if (this.land.sky.image) refresh();
      else this.land.maps.manager.onLoad = refresh;
    }
    const rotor = scene.getObjectByName("Rotor")!;
    const fan = scene.getObjectByName("Fan")!;
    this.rotorArc.position.copy(rotor.position);
    this.fanArc.position.copy(fan.position);
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        // Rotor opacity changes independently of shared fuselage materials.
        if (o.parent === rotor || o.parent === fan)
          o.material = o.material.clone();
        o.material.flatShading = true;
      }
    });
    for (const obj of [this.copy, this.record]) {
      const group = scene.clone(),
        mat = new T.MeshBasicMaterial({
          color: obj === this.copy ? 0x2fcaff : 0xf9bd58,
          transparent: true,
          opacity: obj === this.copy ? 0.29 : 0.13,
          depthWrite: false,
        });
      group.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.material = mat;
          o.castShadow = false;
        }
      });
      obj.add(group);
    }
    for (const s of [-1, 1]) {
      this.jets.push(
        haze(this.air, this.mist, orange, 0.98, s * 1.36, 0.55, 2.72, 2),
      );
      this.lights.push(
        haze(this.air, this.mist, cyan, 0.83, s * 1.4, 0.56, 3.3, 2),
      );
      for (let j = 0; j < 3; j++)
        this.marks.push(
          box(
            this.craft,
            basic(0x151419),
            s * (0.3 + j * 0.18),
            1.16 - j * 0.04,
            1 + j * 0.26,
            0.33,
            0.06,
            0.7,
          ),
        );
    }
    this.loaded = true;
  }
  buildBase() {
    const steel = metal(0x323e50),
      dark = metal(0x101b29),
      lamp = basic(0xff9a50),
      ice = basic(0xc8faff);
    const deck = new T.MeshStandardMaterial({
      color: 0x475264,
      metalness: 0.74,
      roughness: 0.36,
      roughnessMap: this.land.rock,
    });
    const floor = box(this.base, deck, 0, -0.3, 0, 60, 1, 110);
    floor.receiveShadow = true;
    box(this.base, dark, 0, 23, 0, 60, 2, 110);
    box(this.base, dark, 0, 10, 52, 60, 24, 2);
    for (const s of [-1, 1]) {
      box(this.base, steel, 29 * s, 10, 0, 2, 24, 108);
      this.door.push(box(this.base, steel, s * 15, 11, -50, 30, 22, 1));
      for (let i = -5; i <= 5; i++) {
        box(this.base, dark, 26 * s, 10, i * 9, 4, 24, 2);
        box(this.base, ice, 23.9 * s, 13, i * 9, 0.13, 13, 0.42);
        box(this.base, lamp, 11 * s, 0.28, i * 9, 0.32, 0.06, 6);
        box(this.base, ice, 8 * s, 21.9, i * 9, 0.42, 0.08, 6);
        haze(this.base, this.mist, orange, 0.65, 11 * s, 0.45, i * 9, 5, 1.6);
      }
      const light = new T.PointLight(s === 1 ? 0xff7828 : 0x5dcfff, 194, 50);
      light.position.set(9 * s, 7, -4);
      this.base.add(light);
    }
    for (let i = -5; i <= 5; i++) {
      box(this.base, dark, 0, 0.215, i * 9, 59, 0.02, 0.046);
      box(this.base, dark, i * 5, 0.215, 0, 0.046, 0.02, 100);
    }
    for (const r of [9, 9.5, 15]) {
      const pad = new T.Mesh(
        new T.RingGeometry(r, r + 0.12, 96),
        r === 9 ? ice : lamp,
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.y = 0.28;
      this.base.add(pad);
    }
  }
  buildEffects() {
    this.gate.add(this.ring);
    this.second.add(new T.Mesh(this.ring.geometry, basic(orange)));
    this.wall.material = new T.MeshBasicMaterial({
      color: cyan,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      box(
        this.gate,
        this.ringMat,
        Math.cos(a) * 24,
        Math.sin(a) * 24,
        0,
        2,
        0.45,
        1,
      ).rotation.z = a;
      haze(
        this.gate,
        this.mist,
        cyan,
        0.82,
        Math.cos(a) * 23,
        Math.sin(a) * 23,
        0,
        8,
      );
    }
    this.trail.geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(1080), 3),
    );
    this.trail.frustumCulled = false;
    this.rain.geometry.setAttribute(
      "position",
      new T.BufferAttribute(new Float32Array(6000), 3),
    );
    this.rain.frustumCulled = false;
    for (let j = 0; j < 32; j++)
      this.wash.push(haze(this.scene, this.mist, 0xb9efff, 0.2, 0, 0, 0, 4));
    const red = basic(0xff421f),
      armor = metal(0x202535),
      ice = basic(cyan);
    for (let j = 0; j < 3; j++) {
      const torus = new T.Mesh(
        new T.TorusGeometry(65 + j * 26, 5, 6, 40),
        armor,
      );
      torus.rotation.y = j * 0.43;
      this.boss.add(torus);
      const trace = new T.Mesh(
        new T.TorusGeometry(65 + j * 26, 1.7, 5, 40),
        red,
      );
      trace.position.z = 4.9;
      torus.add(trace);
    }
    for (let i = 0; i < 10; i++) {
      const a = (tau * i) / 10;
      box(
        this.boss,
        armor,
        Math.sin(a) * 129,
        Math.cos(a) * 129,
        0,
        19,
        60,
        22,
      ).rotation.z = -a;
      box(
        this.boss,
        red,
        Math.sin(a) * 129,
        Math.cos(a) * 129,
        12,
        3,
        54,
        4,
      ).rotation.z = -a;
      box(this.train, armor, 0, 0, i * 15, 5, 5, 14);
      box(this.train, ice, -2.54, 0.6, i * 15, 0.12, 1, 13);
    }
    box(this.train, armor, 0, -3, 60, 8, 1, 197);
    haze(this.boss, this.mist, 0xff6232, 0.93, 0, 0, 3, 195);
    this.boss.add(new T.Mesh(new T.IcosahedronGeometry(31, 1), red));
    const boulder = new T.DodecahedronGeometry(1);
    for (let i = 0; i < 47; i++) this.rocks.add(new T.Mesh(boulder, armor));
  }
  resize() {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h || this.lost) return;
    const pixels = this.mobile
      ? [0, 720000, 1100000, 1500000, 2000000][this.quality]
      : Infinity;
    const ratio =
      Math.min(
        devicePixelRatio || 1,
        [1, 1, 1.35, 1.65, 2][this.quality],
        Math.sqrt(pixels / (w * h)),
      ) * this.scale;
    if (
      this.width === w &&
      this.height === h &&
      this.renderer.getPixelRatio() === ratio
    )
      return;
    this.width = w;
    this.height = h;
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
    this.renderer.setDrawingBufferSize(w, h, ratio);
  }
  adapt(delta: number, preset: number) {
    this.frames++;
    this.period += delta;
    if (this.period < 2 && (!preset || preset === this.quality)) return;
    const fps = this.frames / this.period;
    let q = preset || this.quality,
      s = this.scale;
    if (!preset && fps < (this.mobile ? 28 : 32) && q > 1) q--;
    else if (!preset && fps > 56 && s >= 1 && q < (this.mobile ? 3 : 4)) q++;
    if (fps < (this.mobile ? 29 : 39)) s = Math.max(0.58, s - 0.12);
    if (fps > 53) s = Math.min(1, s + 0.08);
    if (s !== this.scale || q !== this.quality) {
      this.scale = s;
      this.quality = q;
      this.resize();
    }
    this.frames = this.period = 0;
  }
  draw(
    f: Flight,
    dt: number,
    t: number,
    showroom = false,
    replay = false,
    touch = false,
  ) {
    if (!this.loaded || this.lost) return;
    this.adapt(dt, f.data.quality);
    const p = replay
      ? sample(f.path, Math.max(0, f.path.length * 0.2 - 7 + (t % 7))) || f
      : f;
    const { x, y, d, yaw } = p,
      a = f.area,
      q = this.quality;
    const pos = new V(x, y, -d),
      g = f.target;
    this.renderer.shadowMap.enabled = q >= 3 && !this.mobile;
    this.sun.position.copy(pos).add(new V(-47, 68, -40));
    this.sun.target.position.copy(pos);
    this.sun.intensity = a === 3 ? 0.94 : f.storm ? 2.4 : 3.5;
    const fog = this.scene.fog as T.FogExp2;
    fog.color.setHex([0x7791aa, 0xb7d8d9, 0xb4c5d9, 0x495174][a]);
    fog.density = f.storm ? 0.00248 : 0.00178;
    this.base.visible = (f.mode === 0 && d < 260) || showroom;
    this.door.forEach(
      (o, i) =>
        (o.position.x =
          (i ? 1 : -1) *
          (15 + 31 * (showroom ? 1 : clamp((f.time - 0.25) * 0.75)))),
    );
    apply(this.air, p);
    this.air.visible = showroom || replay || this.cameraMode !== 2;
    const groundY = ground(x, d, a),
      height = Math.max(0, y - groundY),
      horizontal = Math.hypot(f.vx, f.vz),
      speed = clamp(horizontal / 95),
      climb = clamp(f.vy / 15, -1, 1),
      rpm = showroom ? 0 : clamp(f.rpm),
      load = showroom ? 0 : clamp(f.load, 0, 1.6),
      step = dt * (f.slow ? 0.43 : 1);
    this.shadow.position.set(
      x,
      d < 50 && this.base.visible ? 0.32 : groundY + 0.18,
      -d,
    );
    (this.shadow.material as T.MeshBasicMaterial).opacity =
      0.9 * clamp(1 - height / 60);
    this.shadow.rotation.z = -yaw;
    const r = this.craft.getObjectByName("Rotor")!,
      fan = this.craft.getObjectByName("Fan")!;
    // Cap the visible phase advance below half the spacing between blades.
    // Once the true phase would alias, the blurred disc takes over.
    const advance = ((rpm * tau * 390) / 60) * step;
    const blur = T.MathUtils.smoothstep(rpm, 0.24, 0.8);
    const fanBlur = T.MathUtils.smoothstep(rpm, 0.1, 0.4);
    r.rotation.y = (r.rotation.y + Math.min(advance, step * 13, 0.52)) % tau;
    fan.rotation.x =
      (fan.rotation.x + Math.min(advance * 3.3, step * 4, 0.16)) % tau;
    this.rotorArc.rotation.y =
      (this.rotorArc.rotation.y + Math.min(advance, step * 5)) % tau;
    this.fanArc.rotation.x =
      (this.fanArc.rotation.x + Math.min(advance * 3.3, step * 1.8)) % tau;
    this.rotorArc.visible = blur > 0;
    this.fanArc.visible = fanBlur > 0;
    this.rotorArc.material.opacity = blur * (f.phase ? 0.38 : 1);
    this.fanArc.material.opacity = fanBlur * (f.phase ? 0.38 : 1);
    const gear = this.craft.getObjectByName("Gear")!;
    // Anticipate descents and keep the wheels stowed on fast low passes.
    const approach = height + Math.min(f.vy, 0) * 0.72;
    const down = showroom || height < 3.2 || (horizontal < 16 && approach < 8);
    const up = horizontal > 23 || height > 11;
    const target = down ? 1 : up ? 0 : this.wheels;
    this.wheels =
      !this.active || showroom
        ? target
        : this.wheels + clamp(target - this.wheels, -step * 1.25, step * 1.75);
    gear.position.y = (1 - this.wheels) * 1.1;
    gear.scale.y = 0.65 + 0.35 * this.wheels;
    gear.visible = this.wheels > 0.02;
    this.craft.getObjectByName("Port")!.rotation.y = f.boost * 0.93;
    this.craft.getObjectByName("Starboard")!.rotation.y = -f.boost * 0.93;
    this.craft.traverse((o) => {
      if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial) {
        const m = o.material;
        if (m.name === "Paint") m.color.setHex(paints[f.data.finish]);
        const motion =
          o.parent === r && m.name !== "Paint"
            ? blur
            : o.parent === fan && m.name === "Carbon"
              ? fanBlur
              : 0;
        const transparent = !!f.phase || motion > 0;
        m.opacity = (f.phase ? 0.38 : 1) * (1 - 0.94 * motion);
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          m.depthWrite = !transparent;
          m.needsUpdate = true;
        }
        o.castShadow = motion < 0.52 && !f.phase;
      }
    });
    this.marks.forEach((o, i) => (o.visible = f.health < (i + 1) * 15));
    this.lights.forEach((o) => {
      o.visible = f.boost > 0;
      o.material.opacity = f.boost;
      o.scale.set(3, 3 + f.boost * 3, 1);
    });
    this.jets.forEach((o) => {
      const size =
        0.95 +
        rpm * (0.6 + 0.52 * load + 0.12 * Math.sin(t * 36)) +
        f.boost * 4;
      o.material.opacity = showroom ? 0.32 : rpm * (0.6 + 0.25 * load);
      o.scale.set(size, size, 1);
    });
    this.copy.visible = !!f.ghost;
    if (f.ghost) apply(this.copy, f.ghost);
    const best =
      f.data.ghost &&
      f.best &&
      f.time < f.best.time &&
      sample(f.best.path, f.time);
    this.record.visible = !!best && Math.abs(best.d - d) > 6;
    if (best) apply(this.record, best);
    for (const twin of [this.copy, this.record]) {
      if (!twin.visible) continue;
      twin.getObjectByName("Rotor")!.rotation.y = r.rotation.y;
      twin.getObjectByName("Fan")!.rotation.x = fan.rotation.x;
      const v = twin.position;
      twin.getObjectByName("Gear")!.visible = v.y - ground(v.x, -v.z, a) < 6;
    }
    this.trail.visible = f.echoReady && !showroom;
    if (this.trail.visible) {
      const attr = this.trail.geometry.attributes.position;
      f.history.forEach((e, i) => attr.setXYZ(i, e.x, e.y, -e.d));
      attr.needsUpdate = true;
      this.trail.geometry.setDrawRange(0, f.history.length);
    }
    this.wave.visible = f.pulse > 0 || f.tempest > 0;
    this.wave.position.copy(pos);
    this.wave.scale.setScalar(2 + (0.9 - f.pulse) * 160);
    this.wave.material.opacity = f.pulse * 0.32;
    if (f.tempest && !f.pulse) {
      this.wave.scale.setScalar(9 + Math.sin(t * 5));
      this.wave.material.opacity = 0.09 + 0.03 * Math.sin(t * 11);
    }
    if (showroom || replay) this.bankGate.visible = false;
    else this.bankGate.update(f);
    this.gate.visible = !!g && !showroom && !this.bankGate.visible;
    this.second.visible =
      this.gate.visible && (g?.kind === "A" || g?.kind === "B");
    if (g) {
      const isB = g.kind === "B",
        falls = g.kind === "falls";
      this.gate.position.set(g.x, g.y, -g.d);
      this.ringMat.color.setHex(
        f.speedGate
          ? f.onSpeed
            ? 0x38ffa6
            : 0xff8b23
          : f.difficulty && f.hasSwarm
            ? f.shot
              ? 0x38ffa6
              : 0xff294b
            : isB
              ? orange
              : g.kind === "storm"
                ? 0xae81ff
                : cyan,
      );
      this.wall.visible = g.kind === "barrier" || g.kind === "storm";
      this.wall.position.y = falls ? 16 : 0;
      (this.wall.material as T.MeshBasicMaterial).color.setHex(
        falls ? 0xc3eeff : 0x9567ff,
      );
      if (this.second.visible) {
        const other = f.gates[isB ? 11 : 12];
        this.second.position.set(other.x, other.y, -other.d);
        (
          this.second.children[0] as T.Mesh<
            T.TorusGeometry,
            T.MeshBasicMaterial
          >
        ).material.color.setHex(isB ? cyan : orange);
      }
    }
    const n = Math.round((d - 700) / 1100),
      s = f.secret(n);
    this.secret.visible = !showroom && !f.collected.has(n);
    this.secret.position.set(s.x, s.y, -s.d);
    this.secret.rotation.y = t * 2;
    this.train.visible =
      g?.kind === "rescue" ||
      g?.kind === "A" ||
      g?.kind === "B" ||
      g?.kind === "machine";
    if (this.train.visible) {
      const st = f.mode === 0 ? f.gates[10] : g!;
      const D =
        st.d + (f.synced ? Math.min(680, (f.tick - f.ringTick) * 0.7) : 0);
      this.train.position.set(spine(D, a) + 34, 5, -D);
      this.train.rotation.y = -Math.atan2(spine(D + 10, a) - spine(D, a), 10);
    }
    this.boss.visible = f.showMachine && d < 8200;
    this.boss.position.set(
      spine(7120, 0),
      Math.min(198, 40 + (d - 6340) * 0.29),
      -7190,
    );
    this.boss.rotation.z = t * 0.22;
    const falling =
      g?.kind === "escape" || (f.showMachine && g?.kind === "end");
    this.cascade.visible = f.mode === 0 && d < 490 && !showroom;
    if (this.cascade.visible) {
      this.cascade.position.set(f.gates[0].x, 0, -370);
      this.water.uniforms.clock.value = t;
      this.foam.forEach((o, i) => {
        o.position.y = 4 + Math.sin(t * 2 + i) * 3;
        o.scale.y = 23 + Math.cos(t * 2 + i) * 6;
      });
    }
    this.arch.visible = !!falling;
    if (falling && g)
      this.arch.position.set(
        this.bankGate.visible ? f.apertureX : g.x,
        0,
        -g.d - 19,
      );
    this.rocks.visible = !!falling;
    if (this.rocks.visible)
      this.rocks.children.forEach((o, i) => {
        const k = (i * 0.318 + t * 0.33) % 1,
          H = 150;
        {
          const D = d + ((((i * 35 - f.world * 45) % 515) + 515) % 515);
          const side = i % 2 ? 1 : -1;
          let rockX = spine(D, a) + side * (34 + 27 * Math.sin(i * 5 + k * 2));
          // Keep decorative debris out of the usable opening in the pass.
          if (this.bankGate.visible && g) {
            const envelope =
              1 - T.MathUtils.smoothstep(Math.abs(D - g.d), 52, 135);
            const reach = f.apertureRadius + 11 + (i % 13);
            rockX = mix(
              rockX,
              f.apertureX +
                side * Math.max(reach, side * (rockX - f.apertureX)),
              envelope,
            );
          }
          o.position.set(rockX, H * (1 - k), -D);
          o.scale.setScalar(4 + (i % 13));
          o.rotation.set(i + t, i, t);
        }
        (o as T.Mesh).material = (this.boss.children[0] as T.Mesh).material;
      });
    this.look = Math.max(0, this.look - dt);
    if (!this.look) {
      this.orbit *= Math.exp(-3 * dt);
      this.tilt *= Math.exp(-3 * dt);
    }
    if (showroom || replay) {
      const b = showroom ? 2.19 + t * 0.115 + this.orbit : t * 0.57 + 1,
        radius = showroom ? (this.cam.aspect < 1 ? 24 : 20) : 16;
      this.cam.position.set(
        x + Math.sin(b) * radius,
        y + 3 + this.tilt * 12,
        -d + Math.cos(b) * radius,
      );
      this.cam.lookAt(x, y, -d);
    } else if (this.cameraMode === 2) {
      placePilot(this.cam, f, this.air.quaternion, pos, this.orbit, this.tilt);
    } else {
      // Blend the nose direction with actual travel through a slipping turn.
      // The chase rig inherits part of the velocity so boost doesn't make the
      // aircraft shrink into the distance.
      const slip = f.vx * Math.cos(yaw) - f.vz * Math.sin(yaw);
      const drift = Math.atan2(slip, Math.max(16, Math.abs(f.speed)));
      const turn = yaw + this.orbit + 0.32 * drift;
      const offset =
        (this.cameraMode === 1 ? 37 : 20) +
        1.6 * speed +
        Math.max(0, 1 - this.cam.aspect) * 14;
      const dest = new V(
        -Math.sin(turn) * offset,
        4.3 + offset * (0.08 + this.tilt) - p.pitch * 3.9 - climb * 1.2,
        Math.cos(turn) * offset,
      ).add(pos);
      dest.y = Math.max(ground(dest.x, -dest.z, a) + 2, dest.y);
      const track =
        this.active &&
        this.previousView !== 2 &&
        this.cam.position.distanceTo(dest) < 65;
      if (track) {
        this.cam.position.x += f.vx * step * 0.72;
        this.cam.position.z -= f.vz * step * 0.72;
        this.cam.position.y += f.vy * step * 0.45;
      }
      this.cam.position.lerp(dest, track ? 1 - Math.exp(-dt * 7) : 1);
      const cam = this.cam.position;
      cam.y = Math.max(ground(cam.x, -cam.z, a) + 2, cam.y);
      const lead = 15 + 6 * speed;
      this.cam.lookAt(
        x + Math.sin(turn) * lead,
        y + 2.1 + this.tilt * 6 + climb * 1.9 + p.pitch * 2,
        -d - Math.cos(turn) * lead,
      );
      this.roll = mix(
        this.roll,
        p.bank * (0.16 + 0.09 * speed),
        track ? 1 - Math.exp(-dt * 5.5) : 1,
      );
      this.cam.rotateZ(this.roll);
    }
    if (!showroom && !replay && !this.reduceMotion.matches) {
      const kick = f.combat.kick;
      this.cam.rotateX(kick * (this.cameraMode === 2 ? 0.014 : 0.009));
      this.cam.rotateZ(kick * f.combat.lastSide * 0.004);
    }
    this.previousView = this.cameraMode;
    this.cam.fov = mix(
      this.cam.fov,
      showroom
        ? this.cam.aspect < 1
          ? 68
          : 44
        : this.cameraMode === 2 && !replay
          ? 74 + speed * 4 + f.boost * 5 + 11 * clamp(1 - this.cam.aspect)
          : 60 + speed * 7 + f.boost * 11,
      1 - Math.exp(-dt * 4),
    );
    this.cam.updateProjectionMatrix();
    if (showroom) {
      const portrait = this.height >= this.width;
      this.cam.setViewOffset(
        this.width,
        this.height,
        portrait ? 0 : -Math.min(194, this.width * 0.2),
        portrait ? this.height * 0.23 : 0,
        this.width,
        this.height,
      );
    } else if (this.cam.view?.enabled) this.cam.clearViewOffset();
    this.active = !showroom;
    this.land.update(x, d, a, q, t, this.cam);
    const rain = this.rain.geometry.attributes.position;
    this.rain.visible = (f.storm || f.shower > 0) && d > 43;
    if (this.rain.visible) {
      const count = q * 220;
      this.rain.material.opacity = f.shower ? 0.75 : 0.34;
      for (let i = 0; i < count; i++) {
        const X = x + ((i * 31.397) % 102) - 51,
          Y = y + ((((i * 23.41 - t * 57) % 56) + 56) % 56) - 19,
          Z = -d + 35 - ((i * 7.39) % 136);
        rain.setXYZ(i * 2, X, Y, Z);
        rain.setXYZ(i * 2 + 1, X - 0.26, Y + 1.45, Z + 0.18);
      }
      rain.needsUpdate = true;
      this.rain.geometry.setDrawRange(0, count * 2);
    }
    if ((f.storm || showroom) && t - this.lastFlash > 5.4) {
      this.lastFlash = t;
      this.flash.position.set(x + 98, 105, -d - 340);
      this.bolt.geometry.setFromPoints(
        Array.from(
          { length: 23 },
          (_, i) =>
            new V(x + 112 - i * 3 + Math.random() * 29, 350 - i * 16, -d - 320),
        ),
      );
      if (!showroom) f.event("thunder");
    }
    this.bolt.visible = t - this.lastFlash < 0.24;
    this.flash.intensity = this.bolt.visible ? 1300 : 0;
    if (g?.kind === "storm" && f.distance < 280) {
      this.bolt.visible = true;
      if (this.bolt.geometry.attributes.position) {
        const p = this.bolt.geometry.attributes.position;
        for (let i = 0; i < 23; i++)
          p.setXYZ(i, g.x + Math.random() * 14 - 7, 238 - i * 10, -g.d);
        p.needsUpdate = true;
      }
    }
    // Tilt the downwash along the local lift axis. Airframe motion leaves
    // older mist behind while the new plume forms below the mast.
    const thrust = new V(0, 1, 0).applyQuaternion(this.air.quaternion);
    const wash = rpm * rpm * (0.14 + 0.66 * load) * clamp((22 - height) / 19);
    const hangar = this.base.visible && d < 50;
    const snow = a === 2 && groundY > 1;
    const water = !hangar && groundY <= 1;
    this.washPhase =
      (this.washPhase + step * (0.3 + 0.6 * rpm + 0.36 * load)) % 1;
    this.wash.forEach((o, i) => {
      const vapor = i < 8 && f.boost > 0;
      o.visible = vapor || ((showroom || wash > 0.004) && i < 8 * (q + 1));
      if (!o.visible) return;
      const j = (i * 0.38197 + this.washPhase) % 1,
        b = i * 2.4 + j * 0.67,
        size = 3 + j * (11 + 3 * load);
      o.material.color.setHex(
        vapor
          ? 0xc7ffff
          : snow
            ? 0xf1fbff
            : water || hangar
              ? 0xcceaff
              : 0xcf945c,
      );
      o.material.opacity = showroom
        ? 0.042
        : vapor
          ? 0.32 * f.boost * (1 - j)
          : (hangar ? 0.085 : 0.24) * Math.sin(Math.PI * j) * wash;
      o.scale.set(size, size * (water ? 0.26 : 0.39), 1);
      if (vapor)
        o.position
          .set(i % 2 ? 3 : -3, 0, 1 + j * (6 + speed * 9))
          .applyQuaternion(this.air.quaternion)
          .add(pos);
      else {
        const age = j * (0.4 - 0.17 * speed);
        const radius = 2.5 + j * (10 + 4 * load);
        const px =
          x + Math.cos(b) * radius - f.vx * age - thrust.x * height * 0.6;
        const pz =
          -d + Math.sin(b) * radius + f.vz * age - thrust.z * height * 0.6;
        const floor = ground(px, -pz, a);
        o.position.set(
          px,
          floor + 0.55 + j * (water ? 1.2 : 2.2) * (1 + 0.4 * load),
          pz,
        );
      }
    });
    if (showroom || replay) {
      this.effects.hide();
      this.bay.visible = false;
    } else {
      if (this.air.visible) this.bay.update(f.combat, f);
      this.effects.update(
        f,
        f.combat,
        this.cam,
        this.cameraMode === 2,
        this.mobile || q < 2,
      );
    }
    this.renderer.render(this.scene, this.cam);
    if (!replay && !showroom && this.cameraMode === 2) {
      this.cabin ??= new Cabin();
      this.cabin.draw(
        this.renderer,
        f,
        this.cam.aspect,
        this.orbit,
        this.tilt,
        this.bolt.visible,
        this.mobile,
        touch,
      );
    }
  }
}
