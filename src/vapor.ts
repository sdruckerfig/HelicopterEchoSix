import * as T from "three";

// Bake the turbulent silhouette, self-shadow and two light gradients once.
// Storing the gradients separately keeps the top light stable as a puff rolls.
function plumeTexture() {
  const n = 128;
  const grid = new Float32Array(64 * 64);
  let seed = 653;
  for (let i = 0; i < grid.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    grid[i] = seed / 2147483648 - 1;
  }
  const at = (x: number, y: number) => grid[(x & 63) + (y & 63) * 64];
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const noise = (x: number, y: number) => {
    const a = Math.floor(x),
      b = Math.floor(y);
    const u = smooth(x - a),
      v = smooth(y - b);
    return (
      (at(a, b) * (1 - u) + at(a + 1, b) * u) * (1 - v) +
      (at(a, b + 1) * (1 - u) + at(a + 1, b + 1) * u) * v
    );
  };
  const sat = (v: number) => Math.max(0, Math.min(1, v));
  const field = new Float32Array(n * n);
  for (let i = 0; i < field.length; i++) {
    const x = (((i % n) + 0.5) * 2) / n - 1;
    const y = ((Math.floor(i / n) + 0.5) * 2) / n - 1;
    const r = Math.sqrt(x * x + y * y);
    if (r >= 1) continue;
    const u = x * 4.3 + 0.72 * noise(x * 2.6 + 8, y * 2.6);
    const v = y * 4.3 + 0.72 * noise(x * 2.6, y * 2.6 + 8);
    const wisps =
      noise(u, v) * 0.46 +
      noise(u * 2, v * 2) * 0.25 +
      noise(u * 4, v * 4) * 0.15 +
      noise(u * 8, v * 8) * 0.09 +
      noise(u * 16, v * 16) * 0.05;
    field[i] =
      smooth(sat((1 - r) * 2.4)) * smooth(sat(0.98 - r + wisps * 0.79));
  }
  const pixels = new Uint8Array(n * n * 4);
  function slope(i: number, axis: number, edge: number) {
    const span = Math.min(9, edge, n - 1 - edge) * axis;
    const gradient = field[i - span] - field[i + span];
    return Math.round(255 * sat(0.5 + 0.62 * gradient));
  }
  for (let i = 0; i < field.length; i++) {
    pixels[i * 4] = slope(i, 1, i % n);
    pixels[i * 4 + 1] = slope(i, n, Math.floor(i / n));
    pixels[i * 4 + 2] = 255 - 73 * field[i];
    pixels[i * 4 + 3] = Math.round(255 * field[i]);
  }
  const map = new T.DataTexture(pixels, n, n);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const axisZ = new T.Vector3(0, 0, 1);

export class Vapor extends T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial> {
  private readonly tint: T.InstancedBufferAttribute;
  private readonly color = new T.Color();
  private readonly facing = new T.Quaternion();
  private readonly spin = new T.Quaternion();
  private readonly center = new T.Vector3();
  private readonly size = new T.Vector3();
  private readonly transform = new T.Matrix4();

  constructor(capacity: number) {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        plume: { value: plumeTexture() },
      },
      vertexShader: `
        attribute vec4 puffTint;
        varying vec4 tint;
        varying vec2 coord;
        varying vec2 up;
        #include <fog_pars_vertex>
        void main() {
          coord = uv;
          up = vec2(normalize(instanceMatrix[0].xyz).y, normalize(instanceMatrix[1].xyz).y);
          vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.);
          tint = puffTint;
          tint.a *= smoothstep(0.2, 2.8, -mvPosition.z);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform sampler2D plume;
        varying vec4 tint;
        varying vec2 coord;
        varying vec2 up;
        #include <fog_pars_fragment>
        void main() {
          vec4 p = texture2D(plume, coord);
          float light = max(0.23, p.b + dot(up, p.rg - 0.5) * 1.25);
          gl_FragColor = vec4(tint.rgb * light, tint.a * p.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
    });
    super(new T.PlaneGeometry(), material, capacity);
    this.tint = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 4),
      4,
    );
    this.geometry.setAttribute("puffTint", this.tint);
    this.tint.setUsage(T.DynamicDrawUsage);
    this.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.frustumCulled = false;
    this.count = 0;
  }

  begin(camera: T.Camera) {
    this.count = 0;
    this.facing.copy(camera.quaternion);
  }

  put(
    x: number,
    y: number,
    z: number,
    diameter: number,
    hex: number,
    opacity: number,
    angle: number,
    aspect = 1,
  ) {
    if (
      this.count >= this.instanceMatrix.count ||
      opacity <= 0 ||
      diameter <= 0 ||
      aspect <= 0
    )
      return;
    this.center.set(x, y, z);
    this.size.set(diameter, diameter * aspect, 1);
    this.spin.setFromAxisAngle(axisZ, angle).premultiply(this.facing);
    this.transform.compose(this.center, this.spin, this.size);
    this.setMatrixAt(this.count, this.transform);
    const c = this.color.setHex(hex);
    this.tint.setXYZW(this.count++, c.r, c.g, c.b, Math.min(1, opacity));
  }

  upload() {
    this.visible = this.count > 0;
    if (!this.visible) return;
    this.instanceMatrix.needsUpdate = true;
    this.tint.needsUpdate = true;
  }

  override dispose() {
    this.material.uniforms.plume.value.dispose();
    this.material.dispose();
    this.geometry.dispose();
    super.dispose();
    return this;
  }
}
