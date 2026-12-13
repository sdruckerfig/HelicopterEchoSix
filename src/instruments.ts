import { clamp, ground, spine, type Flight } from "./sim";

type Screen = CanvasRenderingContext2D;
const deg = Math.PI / 180;
const white = "#f0ffff",
  mint = "#56ffbf",
  cyan = "#50ecff",
  amber = "#ffca54";
const dark = "#03121b",
  track = "#1c414e";

function text(
  c: Screen,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  width = 384,
) {
  c.fillStyle = color;
  c.font = "700 " + size + "px Rajdhani, Arial, sans-serif";
  c.fillText(value, x, y, width);
}
function line(
  c: Screen,
  x: number,
  y: number,
  x2: number,
  y2: number,
  color: string,
  width = 2,
) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x2, y2);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}
function ring(
  c: Screen,
  radius: number,
  color: string,
  width: number,
  start = 0,
  end = 2 * Math.PI,
) {
  c.beginPath();
  c.arc(0, 0, radius, start, end);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

function systems(c: Screen, f: Flight) {
  function dial(
    x: number,
    value: string,
    name: string,
    fill: number,
    color: string,
  ) {
    c.save();
    c.translate(x, 102);
    const zero = 135 * deg,
      full = 405 * deg,
      angle = zero + clamp(fill) * (full - zero);
    ring(c, 74, track, 13, zero, full);
    ring(c, 74, color + "26", 25, zero, angle);
    ring(c, 74, color, 12, zero, angle);
    ring(c, 86, amber, 4, full - 28 * deg, full);
    for (let i = 0; i <= 20; i++) {
      const a = zero + i * 13.5 * deg,
        u = Math.cos(a),
        v = Math.sin(a);
      const r = i % 5 ? 60 : 54;
      line(c, r * u, r * v, 65 * u, 65 * v, i % 5 ? "#558797" : white, 3);
    }
    c.rotate(angle);
    line(c, 54, 0, 87, 0, white, 6);
    c.restore();
    text(c, value, x, 103, 58, white, 115);
    text(c, name, x, 154, 25, color, 102);
  }
  function bar(y: number, label: string, value: number, color: string) {
    if (value < 25) color = "#ff7c58";
    text(c, label, 47, y, 24, color, 76);
    c.fillStyle = track;
    c.fillRect(97, y - 10, 207, 20);
    c.fillStyle = color;
    c.fillRect(97, y - 10, 207 * clamp(value / 100), 20);
    c.fillStyle = dark;
    for (let x = 115; x < 304; x += 21) c.fillRect(x, y - 10, 3, 20);
    text(c, String(Math.max(0, Math.round(value))), 344, y, 34, white, 62);
  }
  dial(96, String(Math.round(f.rpm * 100)), "RPM %", f.rpm / 1.1, mint);
  const load = f.rpm > 0 ? f.load : 0;
  dial(288, load.toFixed(2), "LOAD G", load / 1.8, load > 1.5 ? amber : cyan);
  line(c, 12, 186, 372, 186, track);
  bar(214, "HULL", f.health, mint);
  bar(258, "PWR", f.energy, f.boost ? amber : cyan);
}

function attitude(c: Screen, f: Flight) {
  const pitch = f.pitch / deg;
  c.save();
  c.translate(192, 144);
  c.rotate(f.bank);
  c.translate(0, pitch * 3);
  const sky = c.createLinearGradient(0, -180, 0, 180);
  sky.addColorStop(0, "#08539a");
  sky.addColorStop(0.5, "#3699d9");
  sky.addColorStop(0.5, "#9b592d");
  sky.addColorStop(1, "#48281c");
  c.fillStyle = sky;
  c.fillRect(-360, -360, 720, 720);
  line(c, -340, 0, 340, 0, white, 5);
  for (let i = -50; i <= 50; i += 5) {
    if (i === 0) continue;
    const y = -i * 3,
      w = i % 10 ? 13 : 33;
    line(c, -w, y, w, y, white, 3);
    if (i % 10 === 0) text(c, String(i), -50, y, 19, white);
  }
  c.restore();

  // Fixed aircraft wings. The horizon rolls and pitches behind them.
  for (const side of [-1, 1]) {
    const x = 192 + side * 28;
    for (const w of [12, 6]) {
      const color = w === 12 ? dark : amber;
      line(c, 192 + side * 71, 144, x, 144, color, w);
      line(c, x, 144 - w / 2, x, 159, color, w);
    }
  }
  c.fillStyle = dark;
  c.fillRect(182, 134, 20, 20);
  c.fillStyle = amber;
  c.fillRect(186, 138, 12, 12);

  const agl = f.y - ground(f.x, f.d, f.area);
  function tape(
    x: number,
    unit: string,
    value: number,
    interval: number,
    color: string,
  ) {
    c.fillStyle = "#03121bf5";
    c.fillRect(x - 53, 44, 106, 200);
    const n = Math.floor(value / interval);
    for (let i = n - 4; i <= n + 4; i++) {
      const y = 144 - (i - value / interval) * 24;
      const edge = x < 192 ? x + 52 : x - 52;
      line(
        c,
        edge,
        y,
        edge + (x < 192 ? -1 : 1) * (i % 2 ? 11 : 21),
        y,
        cyan,
        3,
      );
    }
    c.fillStyle = dark;
    c.fillRect(x - 52, 101, 104, 86);
    line(c, x - 52, 101, x + 52, 101, color, 3);
    line(c, x - 52, 187, x + 52, 187, color, 3);
    text(c, unit, x, 119, 22, color);
    text(c, String(Math.round(value)), x, 157, 52, white, 95);
  }
  tape(53, "KM/H", f.speed * 3.6, 10, f.speedGate && !f.onSpeed ? amber : mint);
  tape(331, "AGL M", agl, 5, agl < 6 ? amber : mint);
  c.fillStyle = dark;
  c.fillRect(0, 0, 384, 44);
  c.fillRect(0, 244, 384, 44);
  const heading = f.yaw / deg;
  const hdg = (n: number) =>
    String(((Math.round(n) % 360) + 360) % 360).padStart(3, "0");
  for (
    let i = Math.floor(heading / 5) - 6;
    i <= Math.floor(heading / 5) + 7;
    i++
  ) {
    const x = 192 + (i * 5 - heading) * 7.5;
    line(c, x, i % 2 ? 37 : 32, x, 44, white, 3);
    if (!(i % 2) && Math.abs(x - 192) > 67 && Math.abs(x - 192) < 172)
      text(c, hdg(i * 5), x, 18, 22, cyan);
  }
  c.fillStyle = "#154355";
  c.fillRect(145, 0, 94, 44);
  text(c, hdg(heading) + "°", 192, 23, 38, white);
  line(c, 192, 44, 192, 57, amber, 5);
  const roll = Math.round(-f.bank / deg);
  text(
    c,
    "BANK " + Math.abs(roll) + "°" + (roll ? (roll > 0 ? " R" : " L") : ""),
    89,
    267,
    26,
    cyan,
    160,
  );
  const climb = Math.round(f.vy);
  text(
    c,
    "V/S  " + (climb > 0 ? "+" : "") + climb + " M/S",
    280,
    267,
    26,
    mint,
    175,
  );
}

function navigation(c: Screen, f: Flight) {
  const target = f.target,
    distance = f.distance;
  // Map space is east/right and north/up. The aircraft always faces up.
  // Allow the shorter distance to the lower edge when the pilot turns back.
  const aft = target
    ? (f.d - target.d) * Math.cos(f.yaw) - (f.apertureX - f.x) * Math.sin(f.yaw)
    : 0;
  const scale = Math.min(
    0.38,
    112 / Math.max(1, distance),
    77 / Math.max(1, aft),
  );
  c.save();
  c.translate(192, 186);
  c.rotate(-f.yaw);
  const x = (east: number) => (east - f.x) * scale;
  const y = (north: number) => (f.d - north) * scale;
  const span = 250 / scale;
  const start = f.d - span;
  c.beginPath();
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 48; i++) {
      const d = start + ((side === 1 ? 48 - i : i) * span) / 24;
      const bank = spine(d, f.area) + side * (74 + 17 * Math.cos(0.011 * d));
      c.lineTo(x(bank), y(d));
    }
  }
  c.closePath();
  c.fillStyle = "#164658";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "#34788a";
  c.stroke();
  for (let i = -4; i <= 4; i++) {
    const col = x(Math.round(f.x / 250) * 250 + i * 250);
    const row = y(Math.round(f.d / 250) * 250 + i * 250);
    line(c, col, -250, col, 250, "#7bceed26");
    line(c, -250, row, 250, row, "#7bceed26");
  }
  ring(c, 250 * scale, "#72dfff77", 2);
  ring(c, 500 * scale, "#72dfff77", 2);
  if (target) {
    const tx = x(f.apertureX),
      ty = y(target.d);
    const next = f.gates[f.index + 1];
    if (next) line(c, tx, ty, x(next.x), y(next.d), "#a3e5e0", 3);
    c.setLineDash([10, 6]);
    line(c, 0, 0, tx, ty, mint, 5);
    c.setLineDash([]);
    c.translate(tx, ty);
    ring(c, 14, dark, 10);
    ring(c, 14, amber, 6);
    c.fillStyle = white;
    c.fillRect(-4, -4, 8, 8);
  }
  c.restore();
  c.beginPath();
  c.moveTo(192, 162);
  c.lineTo(210, 203);
  c.lineTo(192, 195);
  c.lineTo(174, 203);
  c.closePath();
  c.strokeStyle = dark;
  c.lineWidth = 6;
  c.stroke();
  c.fillStyle = white;
  c.fill();
  c.save();
  c.translate(47, 99);
  ring(c, 27, "#549cae", 2);
  c.rotate(-f.yaw);
  line(c, 0, -26, 0, -38, cyan, 7);
  c.restore();
  text(c, "N", 47, 100, 30, cyan);
  c.fillStyle = dark;
  c.fillRect(0, 0, 384, 50);
  const id = f.index + f.retired + 1;
  text(
    c,
    target ? "NAV  " + String(id).padStart(2, "0") : "NAV  FREE",
    88,
    27,
    33,
    mint,
    150,
  );
  const range = target ? Math.round(distance) + " M" : "HDG UP";
  text(c, range, 285, 27, 42, target ? amber : white, 176);
  line(c, 0, 50, 384, 50, "#38758a");
}

const panels = [systems, attitude, navigation];

/** Paint three adjacent 384 × 288 displays into the shared cockpit texture. */
export function paintInstruments(
  ctx: CanvasRenderingContext2D,
  f: Flight,
): void {
  for (let i = 0; i < panels.length; i++) {
    ctx.save();
    ctx.translate(384 * i, 0);
    ctx.beginPath();
    ctx.rect(0, 0, 384, 288);
    ctx.clip();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 384, 288);
    panels[i](ctx, f);
    ctx.restore();
  }
}
