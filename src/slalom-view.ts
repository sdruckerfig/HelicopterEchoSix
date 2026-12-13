import * as T from "three";
import type { Flight } from "./sim";

// Both opening sizes share the same physical surround. Its inner edges line
// up with the simulation limits in metres, including the vertical clearance.
function rim(radius: number) {
  function contour(path: T.Path, x: number, y: number, r: number) {
    path.moveTo(-x + r, -y);
    path.lineTo(x - r, -y);
    path.quadraticCurveTo(x, -y, x, -y + r);
    path.lineTo(x, y - r);
    path.quadraticCurveTo(x, y, x - r, y);
    path.lineTo(-x + r, y);
    path.quadraticCurveTo(-x, y, -x, y - r);
    path.lineTo(-x, -y + r);
    path.quadraticCurveTo(-x, -y, -x + r, -y);
  }
  const frame = new T.Shape(),
    hole = new T.Path();
  contour(frame, radius + 3, 26, 6);
  contour(hole, radius, 23, 3);
  frame.holes.push(hole);
  return new T.ExtrudeGeometry(frame, {
    depth: 3.5,
    bevelEnabled: false,
    curveSegments: 6,
  }).translate(0, 0, -3.5);
}

// One unlit pass draws the translucent field, rim illumination and animated
// direction markers. Coverage scales with pixel footprint on narrow displays.
export class SlalomView extends T.Group {
  private readonly wide = rim(18);
  private readonly narrow = rim(14);
  private readonly casing = new T.Mesh(
    this.wide,
    new T.MeshStandardMaterial({
      color: 0x123241,
      metalness: 0.6,
      roughness: 0.28,
      emissive: 0x005451,
    }),
  );
  private readonly field = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      clock: { value: 0 },
      radius: { value: 18 },
      direction: { value: 1 },
      offsetX: { value: 0 },
    },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float clock, radius, direction, offsetX;
      float stroke(float d, float width, float aa) {
        return 1. - smoothstep(width-aa, width+aa, abs(d));
      }
      void main() {
        vec2 q = abs(p) - vec2(radius-3.,20.);
        float d = length(max(q,0.)) + min(max(q.x,q.y),0.) - 3.;
        float aa = clamp(max(fwidth(p.x),fwidth(p.y))*.55, .025, 1.15);
        // A textured red field outside the clear corridor.
        vec2 cell = abs(fract((p+vec2(0.,clock*.72))/12.+.5)-.5)*12.;
        float grid = stroke(min(cell.x,cell.y), .12+.21*aa, aa);
        float band = 1. - smoothstep(0.,55.,abs(p.y));
        float fade = (1.-smoothstep(107.,149.,abs(p.x))) * (1.-smoothstep(37.,58.,abs(p.y)));
        vec3 col = mix(vec3(.45,.007,.033),vec3(1.,.082,.038),.39*band+.61*grid);
        float alpha = (.24+.22*band+.34*grid)*fade;
        // Three chevrons march from the blocked flight path to the safe side.
        float span = clamp((offsetX-radius-7.)*.5,7.4,11.);
        float along = -p.x*direction - radius - 6.6 - .72*abs(p.y);
        float index = clamp(floor(along/span+.5),0.,2.);
        float crest = .5+.5*cos(clock*6.28+index*2.0944);
        float arrow = stroke(along-index*span,1.58+.31*crest,aa)
                    * (1.-smoothstep(5.8-aa,5.8+aa,abs(p.y)));
        col = mix(col,vec3(.27+.73*crest,1.,.98),arrow);
        alpha = mix(alpha,1.,arrow);
        // Dark outer lip, saturated mint tube and a narrow white core.
        float lip = 1.-smoothstep(3.1-aa,3.1+aa,d);
        float tube = stroke(d-1.15,1.14+.28*aa,aa);
        float core = stroke(d-1.15,.38,aa);
        vec3 mint = vec3(.018,1.,.64);
        col = mix(col,vec3(.002,.063,.077),lip);
        col = mix(col,mint,tube);
        col = mix(col,vec3(.72,1.,.94),core);
        float glow = max(0.,1.-abs(d-1.15)/6.);
        col += mint * glow * glow * .39;
        alpha = mix(alpha,1.,lip);
        if (d<0.) {
          col = mint;
          alpha = .52*glow*glow + tube*.5;
        }
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
  constructor() {
    super();
    this.name = "Bank gate";
    const screen = new T.Mesh(new T.PlaneGeometry(300, 116), this.field);
    screen.position.z = 0.1;
    this.add(this.casing, screen);
    this.visible = false;
  }
  update(f: Flight) {
    const g = f.target;
    this.visible = !!g && !!f.slalom;
    if (!g || !this.visible) return;
    const x = f.apertureX;
    this.position.set(x, g.y, -g.d);
    this.casing.geometry = f.apertureRadius === 14 ? this.narrow : this.wide;
    const u = this.field.uniforms;
    u.clock.value = f.world;
    u.direction.value = f.slalom;
    u.radius.value = f.apertureRadius;
    u.offsetX.value = Math.abs(x - g.x);
  }
}
