// The Vesper airframe uses ring lofts along its longitudinal axis, in metres.
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { writeFileSync } from "node:fs";
globalThis.FileReader = class {
  async readAsArrayBuffer(b) {
    this.result = await b.arrayBuffer();
    this.onloadend();
  }
};
const root = new T.Group();
function part(name, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  root.add(g);
  return g;
}
const body = part("Hull"),
  rot = part("Rotor", 0, 2, 0),
  fan = part("Fan", 0, 0.72, 7.3),
  gear = part("Gear");
function mat(name, color, roughness = 0.34, metalness = 0.62, emissive = 0) {
  return Object.assign(
    new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      side: T.DoubleSide,
    }),
    { name },
  );
}
const skin = mat("Paint", 0x425169),
  rim = mat("Titanium", 0x97a9bc),
  black = mat("Carbon", 0x101724, 0.56, 0.25),
  glass = mat("Canopy", 0x102137, 0.09, 0.4),
  aqua = mat("Optic", 0x98ffff, 0.3, 0, 0x0ebdff),
  heat = mat("Core", 0xffedd8, 0.2, 0, 0xff5500);
function mesh(g, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) {
  const o = new T.Mesh(geo, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  g.add(o);
  return o;
}
const box = (g, m, x, y, z, w, h, l, ...r) =>
  mesh(g, new T.BoxGeometry(w, h, l), m, x, y, z, ...r);
const cyl = (g, m, x, y, z, a, b, h, ...r) =>
  mesh(g, new T.CylinderGeometry(a, b, h, 18), m, x, y, z, ...r);
function loft(g, m, rings, x = 0) {
  let ps = [],
    ids = [];
  rings.forEach(([z, y, w, h], i) => {
    for (const [j, [a, b]] of [
      [-0.52, 1],
      [0.52, 1],
      [0.92, 0.52],
      [1, -0.22],
      [0.67, -0.92],
      [-0.67, -0.92],
      [-1, -0.22],
      [-0.92, 0.52],
    ].entries()) {
      ps.push(a * w, y + b * h, z);
      const p = i * 8 + j,
        q = i * 8 + ((j + 1) % 8);
      if (i) ids.push(p, q, p - 8, q, q - 8, p - 8);
    }
  });
  for (let i = 1, n = ps.length / 3 - 8; i < 7; i++)
    ids.push(0, i, i + 1, n, n + i + 1, n + i);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(ps, 3));
  geo.setIndex(ids);
  geo.computeVertexNormals();
  mesh(g, geo, m, x, 0, 0);
}
loft(body, skin, [
  [-5.7, -0.47, 0.22, 0.08],
  [-4.6, -0.38, 1, 0.38],
  [-2.4, -0.22, 1.4, 0.76],
  [-0.2, 0, 1.48, 1],
  [1.7, 0.04, 1.32, 0.96],
  [3.5, 0.25, 0.61, 0.56],
  [6.8, 0.73, 0.24, 0.29],
]);
loft(body, glass, [
  [-5.12, -0.22, 0.48, 0.06],
  [-3.26, 0.22, 1.19, 0.56],
  [-1.9, 0.43, 1.32, 0.73],
  [-0.86, 0.58, 1.28, 0.59],
  [-0.45, 0.6, 1.17, 0.36],
]);
loft(body, skin, [
  [-1.28, 0.99, 0.86, 0.15],
  [-0.52, 0.86, 1.2, 0.55],
  [1, 0.92, 1, 0.44],
  [2.1, 0.93, 0.65, 0.15],
]);
const pi = Math.PI;
for (const s of [-1, 1]) {
  const wing = part(s < 0 ? "Port" : "Starboard", s * 1.15, -0.15, 0.33);
  box(wing, skin, s * 1.25, 0, 0.35, 2.98, 0.14, 1.23, 0, -s * 0.36, -s * 0.08);
  box(
    wing,
    rim,
    s * 1.36,
    0.02,
    0.95,
    2.8,
    0.07,
    0.09,
    0,
    -s * 0.36,
    -s * 0.08,
  );
  box(wing, aqua, s * 2.64, -0.18, 1.3, 0.09, 0.09, 1, 0, -s * 0.35);
  loft(
    body,
    skin,
    [
      [-1, 0.44, 0.36, 0.41],
      [-0.64, 0.48, 0.58, 0.65],
      [1, 0.52, 0.61, 0.65],
      [2.3, 0.52, 0.43, 0.47],
    ],
    s * 1.33,
  );
  cyl(body, black, s * 1.36, 0.5, -1, 0.36, 0.38, 0.08, pi / 2);
  cyl(body, rim, s * 1.36, 0.55, 2.3, 0.45, 0.52, 0.36, pi / 2);
  cyl(body, black, s * 1.36, 0.55, 2.5, 0.41, 0.43, 0.15, pi / 2);
  cyl(body, heat, s * 1.36, 0.55, 2.59, 0.29, 0.38, 0.06, pi / 2);
  for (let i = 0; i < 8; i++)
    box(
      body,
      black,
      s * 1.82,
      0.68,
      0.2 + i * 0.17,
      0.12,
      0.59,
      0.075,
      -0.4,
      0,
      s * 0.25,
    );
  box(body, aqua, s * 1.19, -0.15, -3.53, 0.065, 0.065, 2.34, -0.12, s * 0.207);
  box(body, black, s * 1.27, 0.38, -1.86, 0.081, 0.73, 0.091, 0, 0, s * 0.155);
  box(body, skin, s * 0.87, 0.65, 5.55, 1.66, 0.105, 0.83, 0, -s * 0.24);
  box(body, aqua, s * 1.65, 0.66, 5.78, 0.06, 0.08, 0.73);
  for (const z of [-3.3, 1.6]) {
    const x = s * (z < 0 ? 0.58 : 1.24);
    cyl(gear, rim, x, -1.06, z, 0.069, 0.09, 1.05, -0.32, 0, s * 0.14);
    cyl(
      gear,
      black,
      x + s * 0.08,
      -1.51,
      z + 0.15,
      0.33,
      0.33,
      0.23,
      0,
      0,
      pi / 2,
    );
    cyl(
      gear,
      rim,
      x + s * 0.08,
      -1.51,
      z + 0.15,
      0.16,
      0.16,
      0.245,
      0,
      0,
      pi / 2,
    );
  }
}
loft(body, black, [
  [-5.1, -0.15, 0.037, 0.035],
  [-3.26, 0.773, 0.037, 0.035],
  [-1.9, 1.162, 0.037, 0.035],
  [-0.92, 1.16, 0.037, 0.035],
]);
for (const side of [-1, 1]) {
  box(body, rim, side * 1.4, 0.08, 0.47, 0.031, 0.044, 2.76);
  for (let i = 0; i < 5; i++)
    box(
      body,
      black,
      side * 0.53,
      1.385,
      1 - i * 0.135,
      0.53,
      0.035,
      0.09,
      0.04,
    );
  for (let i = 0; i < 6; i++)
    box(
      body,
      black,
      side * 1.85,
      0.34,
      0.1 + i * 0.207,
      0.04,
      0.32,
      0.07,
      -0.38,
    );
  for (let j = 0; j < 14; j++) {
    const a = (j * Math.PI) / 7;
    box(
      body,
      rim,
      side * 1.36 + 0.39 * Math.sin(a),
      0.55 + 0.39 * Math.cos(a),
      2.525,
      0.042,
      0.053,
      0.094,
      0,
      0,
      -a,
    );
  }
}
mesh(
  body,
  new T.TorusGeometry(0.97, 0.17, 8, 32),
  skin,
  0,
  0.72,
  7.3,
  0,
  pi / 2,
);
cyl(fan, rim, 0, 0, 0, 0.18, 0.18, 0.45, 0, 0, pi / 2);
for (let i = 0; i < 7; i++)
  box(fan, black, 0, 0, 0, 0.08, 0.084, 1.65, (pi * i) / 7);
box(body, skin, 0, 1.98, 7.45, 0.19, 1.72, 0.79, 0.44);
box(body, aqua, 0, 2.73, 7.8, 0.21, 0.07, 0.73);
box(body, skin, 0, -0.32, 7.29, 0.18, 1, 0.72, -0.49);
for (let j = 0; j < 6; j++)
  cyl(
    body,
    j % 2 ? rim : black,
    0,
    1.44 + j * 0.1,
    0,
    j % 2 ? 0.17 : 0.34,
    0.22,
    0.12,
  );
cyl(rot, skin, 0, 0.04, 0, 0.28, 0.53, 0.24);
for (let j = 0; j < 4; j++) {
  let a = (j * pi) / 2;
  for (const [m, d, w, h, l] of [
    [rim, 0.56, 0.18, 0.12, 0.67],
    [black, 4, 0.31, 0.055, 6.55],
    [rim, 7.3, 0.32, 0.058, 0.19],
    [heat, 7.42, 0.28, 0.058, 0.062],
  ])
    box(rot, m, Math.sin(a) * d, 0, Math.cos(a) * d, w, h, l, 0, a, 0.09);
}
// Bake all fixed details of each movable assembly into one draw per material.
for (const g of root.children) {
  const batches = new Map();
  for (const o of [...g.children]) {
    o.updateMatrix();
    const geo = o.geometry.toNonIndexed().applyMatrix4(o.matrix);
    geo.deleteAttribute("uv");
    if (!batches.has(o.material)) batches.set(o.material, []);
    batches.get(o.material).push(geo);
    g.remove(o);
  }
  for (const [m, geos] of batches) mesh(g, mergeGeometries(geos), m, 0, 0, 0);
}
writeFileSync(
  "public/models/vesper.glb",
  Buffer.from(await new GLTFExporter().parseAsync(root, { binary: true })),
);
