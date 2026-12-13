import { fir, skyline } from "./detail";
import * as T from "three";
import { ground, spine } from "./sim";
export const V = T.Vector3,
  tau = Math.PI * 2;
export const basic = (color: number) => new T.MeshBasicMaterial({ color });
export const metal = (color: number) =>
  new T.MeshStandardMaterial({ color, metalness: 0.46, roughness: 0.43 });
const cube = new T.BoxGeometry();
export function box(
  group: T.Object3D,
  m: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const o = new T.Mesh(cube, m);
  o.position.set(x, y, z);
  o.scale.set(w, h, d);
  group.add(o);
  return o;
}
export function spriteMap() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!,
    g = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  g.addColorStop(0, "white");
  g.addColorStop(0.23, "#ffffff99");
  g.addColorStop(1, "#ffffff00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}
export function haze(
  group: T.Object3D,
  map: T.Texture,
  color: number,
  opacity: number,
  x: number,
  y: number,
  z: number,
  size: number,
  h = size,
) {
  const o = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  o.position.set(x, y, z);
  o.scale.set(size, h, 1);
  group.add(o);
  return o;
}
function rand(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export class Landscape {
  maps = new T.TextureLoader(new T.LoadingManager());
  sky = this.maps.load("./textures/horizon.webp");
  rock = this.maps.load("./textures/rock.webp");
  skybox: T.Mesh;
  sea: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  tiles = new Map<string, T.Group>();
  area = -1;
  level = 0;
  cellX = NaN;
  cellZ = NaN;
  pine = fir();
  leaf = new T.SphereGeometry(1, 6, 4);
  bark = metal(0x594938);
  stone = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    map: this.rock,
  });
  vegetation = new T.MeshLambertMaterial({ color: 0xffffff });
  city = skyline();
  windows = basic(0x55eaff);
  constructor(
    public scene: T.Scene,
    public mist: T.Texture,
  ) {
    this.sky.colorSpace = T.SRGBColorSpace;
    this.rock.colorSpace = T.SRGBColorSpace;
    this.rock.wrapS = this.rock.wrapT = T.RepeatWrapping;
    this.skybox = new T.Mesh(
      new T.SphereGeometry(2500, 48, 32).scale(-1, 1, 1),
      new T.MeshBasicMaterial({
        map: this.sky,
        fog: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.skybox.renderOrder = -10;
    scene.add(this.skybox);
    this.sea = new T.Mesh(
      new T.PlaneGeometry(3900, 3900),
      new T.ShaderMaterial({
        uniforms: {
          sky: { value: this.sky },
          time: { value: 0 },
          yaw: { value: 0 },
          detail: { value: 1 },
          base: { value: new T.Color() },
          fogColor: { value: new T.Color() },
        },
        vertexShader: `varying vec3 world;
 void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
        fragmentShader: `uniform sampler2D sky;uniform float time,yaw,detail;uniform vec3 base,fogColor;varying vec3 world;
 void main(){
 vec2 p=world.xz;float t=time;
 float wave=sin(p.x*.83+p.y*.83+t*1.8+sin(p.x*.38+p.y*.13))+sin(p.y*.61+t);
 if(detail>.5){
   wave+=sin(p.y*2.27-t*2.+sin(p.x*.61+p.y*.25)*2.);
   wave+=.45*sin(6.*p.y+1.3*p.x+wave+t*2.);
 }
 vec3 v=normalize(world-cameraPosition);float dist=length(world-cameraPosition);
 vec3 dir=reflect(v,normalize(vec3(sin(wave)*.06,1.,wave*.035)));
 vec2 uv=vec2(fract(.5+atan(dir.z,dir.x)/6.283185+yaw),.37+asin(clamp(dir.y,-1.,1.))*.32);
 vec3 col=mix(base*(1.+.09*wave),texture2D(sky,uv).rgb,.125+.39*pow(1.-abs(v.y),3.));
 col+=vec3(.85,.53,.22)*pow(max(dot(dir,normalize(vec3(-.33,.18,-1.))),0.),160.);
 gl_FragColor=vec4(mix(col,fogColor,smoothstep(120.,1200.,dist)*.86),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
      }),
    );
    this.sea.rotation.x = -Math.PI / 2;
    scene.add(this.sea);
  }
  drop(key: string) {
    const tile = this.tiles.get(key)!;
    tile.removeFromParent();
    tile.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose();
      else if (o instanceof T.Mesh) o.geometry.dispose();
      else if (o instanceof T.Sprite) o.material.dispose();
    });
    this.tiles.delete(key);
  }
  tile(ix: number, iz: number, area: number, lod: number) {
    const g = new T.Group(),
      s = 360,
      n = lod === 0 ? 12 : lod === 1 ? 24 : 42;
    const geo = new T.PlaneGeometry(s, s, n, n).rotateX(-Math.PI / 2);
    const p = geo.attributes.position,
      colors = [],
      color = new T.Color();
    const random = rand((ix * 731 + iz * 1359 + 4110) | 0);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + ix * s,
        d = iz * s - p.getZ(i),
        y = ground(x, d, area);
      p.setY(i, y - 0.93);
      const snow =
        (area === 2 ? 8 : 134) + Math.sin(x * 0.055) * 14 + random() * 13;
      color.setHex(
        area === 3
          ? 0x364358
          : area !== 1 && y > snow
            ? 0xc4d6e1
            : y < 6
              ? area === 1
                ? 0xdbbc87
                : 0x808182
              : y < 42 && area !== 2
                ? area === 1
                  ? 0x479657
                  : 0x36594a
                : 0x566270,
      );
      color.multiplyScalar(0.65 + random() * 0.52);
      colors.push(color.r, color.g, color.b);
      geo.attributes.uv.setXY(i, x / 56, (d + y * 0.76) / 56);
    }
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const hill = new T.Mesh(geo, this.stone);
    hill.receiveShadow = true;
    g.add(hill);
    const city = area === 3,
      count = city ? 35 : lod === 2 ? 780 : lod === 1 ? 285 : 55;
    const trees = new T.InstancedMesh(
      city ? cube : area === 1 ? this.leaf : this.pine.geom,
      city ? this.city : area === 1 ? this.vegetation : this.pine.mat,
      count,
    );
    const details = city
      ? new T.InstancedMesh(cube, this.windows, count * 4)
      : area === 1 && lod === 2
        ? new T.InstancedMesh(cube, this.bark, count)
        : null;
    const temp = new T.Object3D();
    function place(
      o: T.InstancedMesh,
      i: number,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      l: number,
    ) {
      temp.position.set(x, y, z);
      temp.scale.set(w, h, l);
      temp.updateMatrix();
      o.setMatrixAt(i, temp.matrix);
    }
    let k = 0,
      b = 0;
    for (let i = 0; i < count; i++) {
      const x = (random() - 0.5) * s,
        z = (random() - 0.5) * s,
        d = iz * s - z,
        y = ground(ix * s + x, d, area);
      if (
        y < 2 ||
        y > 117 ||
        (city && Math.abs(ix * s + x - spine(d, area)) < 106)
      )
        continue;
      const h = city ? 25 + random() * 170 : 6 + random() * 17,
        w = city ? 12 + random() * 28 : h * 0.205;
      if (city) {
        place(trees, k++, x, h / 2, z, w, h, w);
        for (let j = 0; j < 4; j++)
          place(
            details!,
            b++,
            x,
            h * (0.96 - j * 0.078),
            z,
            w + 0.4,
            0.7,
            w + 0.4,
          );
      } else {
        place(trees, k, x, y + h * 0.3, z, w, h * (area === 1 ? 0.29 : 1), w);
        trees.setColorAt(
          k++,
          color
            .setHex(area === 2 ? 0xa5c1cb : area === 1 ? 0x2b8956 : 0x143b35)
            .multiplyScalar(0.7 + random() * 0.7),
        );
        if (details) place(details, b++, x, y, z, 0.58, h, 0.58);
      }
    }
    trees.count = k;
    if (k) g.add(trees);
    if (details && b) {
      details.count = b;
      g.add(details);
    }
    if (lod && random() > 0.15)
      haze(g, this.mist, 0xc4daea, 0.32, 20, 40 + random() * 53, -40, 415, 70);
    g.position.set(ix * s, 0, -iz * s);
    this.scene.add(g);
    return g;
  }
  update(x: number, d: number, a: number, q: number, t: number, cam: T.Camera) {
    this.skybox.position.copy(cam.position);
    this.skybox.position.y += a === 1 ? 280 : 650;
    this.skybox.rotation.y = [0.37, -0.1, 1, 2.5][a];
    (this.skybox.material as T.MeshBasicMaterial).color.setHex(
      [0xffffff, 0xfff7ee, 0xccdeff, 0x757bb0][a],
    );
    this.sea.position.set(x, 0, -d);
    const u = this.sea.material.uniforms;
    u.time.value = t;
    u.yaw.value = this.skybox.rotation.y / tau;
    u.detail.value = q > 1 ? 1 : 0;
    u.base.value.setHex([0x103a50, 0x058a94, 0x284e64, 0x151c42][a]);
    u.fogColor.value.copy(this.scene.fog!.color);
    const X = Math.round(x / 360),
      Z = Math.round(d / 360);
    // Streaming only changes at cell boundaries. Preserve matching tiles
    // when automatic resolution or terrain detail adapts.
    if (
      this.cellX === X &&
      this.cellZ === Z &&
      this.level === q &&
      this.area === a
    )
      return;
    if (this.area !== a) for (const key of this.tiles.keys()) this.drop(key);
    this.area = a;
    this.level = q;
    this.cellX = X;
    this.cellZ = Z;
    const radius = q === 1 ? 2 : 3,
      keep = new Set<string>();
    for (let i = -radius; i <= radius; i++)
      for (let j = -radius; j <= radius; j++) {
        let r = Math.max(Math.abs(i), Math.abs(j));
        if (i * i + j * j > radius * radius + 2) continue;
        const lod = r < 2 ? (q === 1 ? 1 : 2) : r === 2 && q > 2 ? 1 : 0,
          key = [X + i, Z + j, lod].join("/");
        keep.add(key);
        if (!this.tiles.has(key))
          this.tiles.set(key, this.tile(X + i, Z + j, a, lod));
      }
    for (const key of this.tiles.keys()) if (!keep.has(key)) this.drop(key);
  }
}
