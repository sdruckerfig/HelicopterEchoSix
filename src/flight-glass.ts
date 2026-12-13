import { Euler, type PerspectiveCamera } from "three";
import { ground, clamp, type Flight } from "./sim";

const rad = Math.PI / 180;
const ink = "#92fff1",
  warm = "#ffbd61",
  danger = "#ff7251";
const digits = (degree: number) =>
  String(((Math.round(degree) % 360) + 360) % 360).padStart(3, "0");

// Helmet symbology remains at CSS resolution even as the GPU scales the world.
export class FlightGlass {
  private ctx: CanvasRenderingContext2D;
  private orientation = new Euler();
  constructor(private surface: HTMLCanvasElement) {
    this.ctx = surface.getContext("2d")!;
  }
  draw(
    f: Flight,
    cam: PerspectiveCamera,
    pan: number,
    tilt: number,
    touch: boolean,
    showHeading: boolean,
  ) {
    const c = this.ctx,
      w = innerWidth,
      h = innerHeight;
    const dpr = Math.min(
      devicePixelRatio || 1,
      touch ? 1.4 : 1.75,
      Math.sqrt(2400000 / (w * h)),
    );
    if (
      this.surface.width !== Math.round(w * dpr) ||
      this.surface.height !== Math.round(h * dpr)
    ) {
      this.surface.width = Math.round(w * dpr);
      this.surface.height = Math.round(h * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const portrait = w <= h,
      small = h < 460 || portrait;
    const cx = w * 0.5,
      cy = h * 0.5;
    const unit = clamp(Math.min(w, h) / 635, 0.76, 1.65);
    const hue = ink,
      shade = "rgba(1,22,32,.78)";
    c.textAlign = "center";
    c.textBaseline = "middle";
    const text = (s: string, x: number, y: number, sz: number, color = hue) => {
      c.fillStyle = color;
      c.font = "700 " + Math.round(sz * unit) + "px Rajdhani, sans-serif";
      c.lineWidth = 2;
      c.strokeStyle = "#041824ce";
      c.strokeText(s, x, y);
      c.fillText(s, x, y);
    };
    const line = (
      x: number,
      y: number,
      x2: number,
      y2: number,
      weight = 1,
      color = hue,
    ) => {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x2, y2);
      c.strokeStyle = "#031f2777";
      c.lineWidth = weight + 1.7;
      c.stroke();
      c.strokeStyle = color;
      c.lineWidth = weight;
      c.stroke();
    };
    if ((f.storm || f.shower) && f.d > 45) {
      // Mist and rivulets run over the outside panes, clear of the sight line.
      c.save();
      c.beginPath();
      c.rect(0, 0, w, h * 0.718);
      c.clip();
      const count = f.shower ? 128 : 58;
      const speed = Math.abs(f.speed) / 100;
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1;
        const v =
          (f.world * (0.22 + (i % 13) * 0.017 + speed * 0.25) + i * 0.7281) % 1;
        const x =
          cx +
          side * w * (((i * 0.853) % 0.43) + 0.068 + v * speed * 0.11) -
          pan * w * 0.31;
        const y = v * h * 0.76 + h * tilt * 0.5;
        c.globalAlpha = 0.12 + 0.25 * (0.5 + 0.5 * Math.sin(i * 34));
        c.fillStyle = "#e1ffff";
        c.beginPath();
        c.ellipse(
          x,
          y,
          unit * 0.9,
          unit * (1.6 + (i % 4) + speed * 2.5),
          -side * 0.13,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      c.restore();
    }
    const look = this.orientation.setFromQuaternion(cam.quaternion, "YXZ");
    const focal = h / 2 / Math.tan((cam.fov * rad) / 2);
    c.save();
    c.beginPath();
    c.rect(cx - w * 0.2, cy - h * 0.155, w * 0.4, h * (portrait ? 0.2 : 0.245));
    c.clip();
    c.translate(cx, cy);
    c.rotate(look.z);
    c.globalAlpha = 0.77;
    const span = Math.min(0.098 * w, h * 0.175);
    for (let pitch = -40; pitch <= 40; pitch += 5) {
      const y = focal * Math.tan(look.x - pitch * rad);
      if (Math.abs(y) > h * 0.22) continue;
      const size =
        pitch === 0 ? span : pitch % 10 === 0 ? span * 0.75 : span * 0.49;
      for (const side of [-1, 1]) {
        c.setLineDash(pitch < 0 ? [4, 3] : []);
        line(side * size * 0.56, y, side * size, y, 1.25);
        c.setLineDash([]);
        if (pitch % 10 === 0 && pitch !== 0) {
          line(side * size, y, side * size, y + Math.sign(pitch) * 3);
          if (!small) text(String(pitch), side * (size + 13 * unit), y, 11);
        }
      }
    }
    c.restore();
    // Fixed winglets mark the centre of the pilot's gaze.
    for (const s of [-1, 1]) {
      line(cx + s * 6 * unit, cy, cx + s * 18 * unit, cy, 1.65, warm);
      line(cx + s * 6 * unit, cy, cx + s * 3 * unit, cy + 3 * unit, 1.65, warm);
    }
    const heading = f.yaw / rad;
    // During a mission, keep the heading tape clear of the waypoint
    // distance in the upper windscreen. The panel also carries heading.
    const tapeY =
      h * (f.target ? (portrait ? 0.565 : 0.617) : portrait ? 0.389 : 0.335);
    if (h >= 350 && showHeading && !(!portrait && touch && h < 390)) {
      const spacing = unit * 3.0;
      const breadth = Math.min(w * 0.25, 100 * unit);
      for (let n = Math.floor(heading / 5) * 5 - 35; n < heading + 36; n += 5) {
        const x = cx + (n - heading) * spacing;
        if (Math.abs(x - cx) > breadth || Math.abs(x - cx) < 23 * unit)
          continue;
        line(x, tapeY, x, tapeY + (n % 10 === 0 ? 7 : 3) * unit, 1.2);
        if (n % 10 === 0 && !small) text(digits(n), x, tapeY - 8 * unit, 11);
      }
      c.fillStyle = shade;
      c.fillRect(cx - 21 * unit, tapeY - 11 * unit, 42 * unit, 21 * unit);
      text(digits(heading) + "°", cx, tapeY + 0.5, 16);
    }
    const offset = Math.min(w * (portrait ? 0.315 : 0.225), h * 0.412);
    for (const s of [-1, 1]) {
      const x = cx + s * offset;
      const y = h * (h < 340 ? 0.515 : 0.49);
      const alt = Math.round(f.y - ground(f.x, f.d, f.area));
      const value = s < 0 ? Math.round(f.speed * 3.6) : alt;
      const color = s < 0 && f.speedGate && !f.onSpeed ? warm : hue;
      c.fillStyle = shade;
      c.fillRect(x - 31 * unit, y - 28 * unit, 62 * unit, 56 * unit);
      for (const l of [-1, 1])
        line(
          x - 31 * unit,
          y + l * 12 * unit,
          x + 31 * unit,
          y + l * 12 * unit,
          1.3,
          color,
        );
      text(s < 0 ? "KM/H" : "AGL  M", x, y - 20 * unit, 12, color);
      text(String(value), x, y + 1 * unit, 23, "#edffff");
      const status =
        s < 0
          ? "RPM " + Math.round(f.rpm * 390)
          : "HULL " + Math.max(f.health, 0);
      text(
        status,
        x,
        y + 21 * unit,
        12,
        s > 0 && f.health <= 34 ? danger : ink,
      );
      if (!small) {
        for (let i = -4; i <= 4; i++)
          if (i) {
            const yy = y + i * 13 * unit,
              dx = x - s * 38 * unit;
            line(dx, yy, dx - s * (i % 2 ? 4 : 8) * unit, yy);
          }
      }
    }
  }
}
