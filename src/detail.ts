import * as T from "three";
// Two crossed cutouts keep individual branches visible even at grazing angles.
export function fir() {
  const c = document.createElement("canvas");
  c.width = 192;
  c.height = 384;
  const ctx = c.getContext("2d")!;
  let seed = 2339;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  ctx.fillStyle = "#805b46";
  ctx.fillRect(93, 48, 6, 336);
  for (let y = 335; y > 7; y -= 3) {
    for (const dir of [-1, 1]) {
      const extent = (y * 0.205 + 4) * (rand() * 0.65 + 0.63),
        tilt = rand() * 0.26 + 0.16;
      const v = 110 + rand() * 136;
      ctx.strokeStyle = "rgb(" + v + "," + v + "," + v + ")";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(96, y);
      ctx.lineTo(96 + dir * extent, y + tilt * extent);
      for (let i = 0; i < extent; i += 0.95) {
        const px = 96 + i * dir,
          py = y + i * tilt;
        ctx.moveTo(px, py);
        ctx.lineTo(px + (rand() * 7 + 2) * dir, py + rand() * 17 - 5);
      }
      ctx.stroke();
    }
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const geom = new T.BufferGeometry();
  geom.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -1.3, -0.5, 0, 1.3, -0.5, 0, 1.3, 0.5, 0, -1.3, 0.5, 0, 0, -0.5, -1.3,
        0, -0.5, 1.3, 0, 0.5, 1.3, 0, 0.5, -1.3,
      ],
      3,
    ),
  );
  geom.setAttribute(
    "uv",
    new T.Float32BufferAttribute(
      [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1],
      2,
    ),
  );
  geom.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  geom.computeVertexNormals();
  return {
    geom,
    mat: new T.MeshLambertMaterial({
      map,
      side: T.DoubleSide,
      alphaTest: 0.39,
    }),
  };
}
export function waterfall(map: T.Texture) {
  return new T.ShaderMaterial({
    uniforms: { clock: { value: 0 }, rock: { value: map } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float clock;uniform sampler2D rock;varying vec2 st;
 void main(){
 vec2 p=vec2(st.x*8.,st.y*.45+clock*.52);
 float sheets=texture2D(rock,p).r;
 float fine=texture2D(rock,p*vec2(4.,1.3)+clock*.06).r;
 float foam=smoothstep(.23,.02,st.y);
 float n=clamp(sheets*fine+.22*foam,0.,1.);
 gl_FragColor=vec4(mix(vec3(.16,.34,.43),vec3(.96,1.,1.),n),.15+.82*n);
 #include <colorspace_fragment>
 }`,
  });
}
// An emissive atlas shared by all instanced towers.
export function skyline() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#040812";
  ctx.fillRect(0, 0, 128, 512);
  for (let row = 0; row < 64; row++) {
    for (let col = 0; col < 16; col++) {
      const lit =
        Math.sin(row * 49.7 + col * 29.9 + Math.sin(col + row * 3.1)) > 0.4;
      ctx.fillStyle = lit
        ? row % 11 < 3
          ? "#ffc576"
          : row % 7 < 2
            ? "#599bdc"
            : "#90d9e9"
        : "#112c47";
      ctx.fillRect(col * 8, row * 8, 5, 4);
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 2;
  return new T.MeshStandardMaterial({
    color: 0x263446,
    metalness: 0.7,
    roughness: 0.32,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 1.25,
  });
}
