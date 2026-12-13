// Assisted, rigid-body-inspired flight. SI metres, seconds, radians.
// Controls command cyclic attitude and climb rate. Only projected thrust,
// gravity, air loads and contact change velocity, including in route assist.
import { type Flight, type Input, angle, clamp, ground, mix } from "./sim";
const gravity = 9.81;
const drag = 0.00078;
const approach = (x: number, target: number, rate: number, dt: number) =>
  mix(x, target, 1 - Math.exp(-rate * dt));

// Cubic interpolation gives continuous headings at successive gates. Feed
// curvature to the bank controller *before* the bend rather than snapping yaw.
function course(f: Flight, speed: number) {
  const i = f.index;
  const end = f.gates[i],
    start = f.gates[i - 1] ?? { x: 0, d: 0 };
  const prev = f.gates[i - 2],
    next = f.gates[i + 1];
  const length = end.d - start.d;
  // The pilot owns the crossing point. Centered controls alone follow
  // the canyon, including straight into the blocked part of a slalom.
  const aim = end.x + f.trim;
  const k = (aim - start.x) / length;
  const m0 = prev ? (aim - prev.x) / (end.d - prev.d) : k;
  const m1 = next ? (next.x - start.x) / (next.d - start.d) : k;
  const t = clamp((f.d - start.d) / length, -0.25, 1);
  const b = 3 * k - 2 * m0 - m1,
    a = m0 + m1 - 2 * k;
  const center = start.x + length * t * (m0 + t * (b + a * t));
  const slope = m0 + t * (2 * b + 3 * a * t);
  const curvature = (2 * b + 6 * a * t) / length;
  const cross = (center - f.x) / Math.hypot(1, slope);
  const track = Math.atan2(f.vx, f.vz);
  const intended = Math.atan(slope);
  const lateral = (curvature * f.vz * f.vz) / Math.hypot(1, slope);
  const closing = speed * Math.sin(angle(intended - track));
  const error = angle(intended - f.yaw);
  return {
    lateral: lateral + clamp(cross * 0.9 + closing * 1.55, -14, 14),
    yawError: angle(intended + Math.atan2(cross, 60) - f.yaw),
    speedLimit:
      Math.max(32, Math.sqrt(11 / Math.max(0.0001, Math.abs(curvature)))) *
      Math.max(0.53, Math.cos(error)),
  };
}

export class Dynamics {
  rollRate = 0;
  pitchRate = 0;
  yawRate = 0;
  collective = 1;
  private governor = 1;
  private hover = false;
  private holdX = 0;
  private holdD = 0;
  private releaseTurn = 0;
  private lastGate = -1;
  update(f: Flight, u: Input, dt: number) {
    const g = f.target,
      groundHere = ground(f.x, f.d, f.area);
    const clearance = f.y - groundHere;
    const hangar = f.mode === 0 && f.d < 49;
    const t = f.world;
    const turbulence = f.storm ? 1 : 0.24;
    const windX =
      turbulence * (2.3 * Math.sin(t * 0.47) + 0.5 * Math.sin(2.5 * t));
    const windD = turbulence * 1.7 * Math.cos(0.62 * t);
    const sin = Math.sin(f.yaw),
      cos = Math.cos(f.yaw);
    const forward = sin * f.vx + cos * f.vz,
      slip = cos * f.vx - sin * f.vz;
    const airForward = forward - windX * sin - windD * cos;
    const airSide = slip - windX * cos + windD * sin;
    const horizontal = Math.hypot(f.vx, f.vz);
    const steering = clamp(u.turn * f.data.sensitivity, -1, 1);
    if (Math.abs(steering) < 0.06) this.releaseTurn = 0;
    else if (this.lastGate === f.index) this.releaseTurn = 0.4;
    else this.releaseTurn = Math.max(0, this.releaseTurn - dt);
    if (f.data.assist && f.slalom && u.thrust > 0) {
      // Banking trims the route laterally. Center the stick to keep the
      // new line. Only the aircraft's real crossing determines success.
      this.lastGate = f.index;
      this.releaseTurn = 0.4;
      const limit = f.difficulty === 2 ? 52 : 34;
      const rate = f.difficulty === 2 ? 30 : 46;
      f.trim = clamp(f.trim + steering * dt * rate, -limit, limit);
    }
    const assisted =
      f.data.assist &&
      g &&
      u.thrust > 0 &&
      !f.second &&
      (f.slalom !== 0 || Math.abs(u.turn) < 0.06 || this.releaseTurn > 0);
    const route = assisted ? course(f, horizontal) : undefined;
    const cyclic = hangar ? 0 : steering;
    const agility = f.gravity ? 1.85 : 1;
    const turnFactor = clamp(Math.abs(forward) / 14);
    let wanted =
      u.thrust * (u.thrust < 0 ? 20 : 54 + f.boost * (f.tempest ? 64 : 43));
    if (route)
      wanted = Math.min(
        wanted,
        Math.max(f.speedGate ? f.speedGate / 3.6 + 6 : 0, route.speedLimit),
      );
    if (f.data.assist && g?.kind === "A")
      wanted = Math.min(
        wanted,
        Math.sqrt(27 * 27 + 11 * Math.max(0, f.distance - 35)),
      );
    if (f.data.assist && g?.kind === "B")
      wanted = f.second
        ? 0
        : Math.min(wanted, 32, Math.sqrt(8 * Math.max(0, f.distance - 14)));
    if (hangar) wanted = clamp(wanted, 0, 28);
    if (!f.launched) wanted = 0;

    // Hold a position only once the flare has stopped most of the motion.
    if (wanted || Math.abs(cyclic) > 0.05 || !f.launched) this.hover = false;
    else if (!this.hover && horizontal < 0.55) {
      this.hover = true;
      this.holdX = f.x;
      this.holdD = f.d;
    }
    const dx = this.hover ? this.holdX - f.x : 0,
      dd = this.hover ? this.holdD - f.d : 0;
    const hoverForward = clamp(dx * sin + dd * cos, -1, 1);
    const hoverSide = clamp(dx * cos - dd * sin, -1, 1);
    const dragForce = drag * airForward * Math.abs(airForward);
    const skid = airSide * (0.19 + 0.024 * Math.abs(airSide));
    const demand =
      (wanted - forward) * (wanted === 0 ? 1.75 : 0.9) + hoverForward * 0.52;
    // Supplemental forward thrust in the fictional swept-wing configuration.
    const jet = f.boost * clamp(demand + dragForce, 0, 14);
    const tiltClearance = clamp((clearance - 2.1) / 2.6);
    const pitchGoal = clamp(
      -Math.atan2(demand + dragForce - jet, gravity),
      -0.5 * tiltClearance,
      0.54 * tiltClearance,
    );
    const sideCommand = route
      ? route.lateral
      : cyclic * turnFactor * 10.4 * Math.sign(forward);
    const rollGoal =
      -Math.atan2(
        sideCommand + skid - slip * 1.45 + hoverSide * 0.55,
        gravity,
      ) * Math.cos(f.pitch);
    const bankGoal = f.launched ? clamp(rollGoal, -0.93, 0.93) : 0;
    // Rate-limited second order attitude response, with flapping/servo lag.
    const omega = 7 * agility;
    this.pitchRate +=
      ((pitchGoal - f.pitch) * omega ** 2 - 1.76 * omega * this.pitchRate) * dt;
    this.rollRate +=
      ((bankGoal - f.bank) * omega ** 2 - 1.74 * omega * this.rollRate) * dt;
    f.pitch += clamp(this.pitchRate, -1.15 * agility, 1.15 * agility) * dt;
    f.bank += clamp(this.rollRate, -2.05 * agility, 2.05 * agility) * dt;

    if (u.lift) {
      f.manual = 3;
      f.alt = clamp(f.alt + u.lift * dt * 12, 3, 310);
      f.alt = clamp(f.alt, f.y - 14, f.y + 14);
    } else if (f.data.assist && g && !f.manual && u.thrust > 0)
      f.alt = approach(f.alt, g.y, 1.6, dt);
    let desired = hangar ? (f.launched ? 7 : 2.1) : f.alt;
    if (f.launched && !hangar) {
      // Several samples prevent the clearance assist from missing narrow ridges.
      for (const seconds of [0, 0.4, 0.85, 1.45, 2.15]) {
        const terrain = ground(
          f.x + f.vx * seconds,
          f.d + f.vz * seconds,
          f.area,
        );
        desired = Math.max(desired, terrain + 3.2);
      }
    }
    if (!f.launched) desired = 2.1;
    const heightError = desired - f.y;
    // Begin levelling in time to shed climb velocity despite rotor lag.
    const captureRate = Math.sqrt(2 * 4 * Math.abs(heightError));
    const climb = clamp(
      heightError * 1.22,
      -Math.min(9, captureRate),
      Math.min(13, captureRate),
    );
    const accel = clamp((climb - f.vy) * 2.65, -6.5, 9);
    // Translational lift depends on flow through the disc, including crosswind.
    const airspeed = Math.hypot(airForward, airSide);
    const efficiency =
      (1 + 0.078 * clamp(1 - clearance / 10) ** 2) *
      (1 + 0.085 * clamp(airspeed / 21));
    const liftAxis = Math.cos(f.bank) * Math.cos(f.pitch);
    const liftDemand =
      (gravity + accel + 0.045 * f.vy * Math.abs(f.vy)) /
      (efficiency * liftAxis);
    this.collective = approach(
      this.collective,
      clamp(liftDemand / gravity, 0, 1.83),
      9,
      dt,
    );
    // The governor takes time to supply extra shaft power after a collective
    // change. Disc inertia smooths the resulting dip and recovery in rotor RPM.
    const power = this.collective ** 1.5;
    this.governor = approach(this.governor, power, 3.6, dt);
    const governed = clamp(1 + (this.governor - power) * 0.046, 0.942, 1.024);
    f.rpm = Math.min(f.rpm + 0.45 * dt, approach(f.rpm, governed, 7, dt));
    const rotor = gravity * this.collective * f.rpm * f.rpm * efficiency;
    f.load = rotor / gravity;
    const drift =
      turbulence * (0.09 * Math.sin(4.9 * t) + 0.05 * Math.cos(9.4 * t));
    const lift = rotor * liftAxis;
    const surge =
      (-rotor * Math.sin(f.pitch) * Math.cos(f.bank) + jet - dragForce) *
      agility;
    const side = (-rotor * Math.sin(f.bank) - skid) * agility;
    // Coordinated turns at speed, pedal-like yaw near hover. Inertia permits
    // sideways slip. A new heading never rotates the accumulated velocity.
    const yawHover = route ? clamp(route.yawError * 2, -1, 1) : cyclic * 1.16;
    const coordinated =
      side / (Math.sign(forward || 1) * Math.max(11, Math.abs(forward))) +
      slip * 0.064 * Math.sign(forward);
    const yawGoal = mix(yawHover * agility, coordinated, turnFactor);
    this.yawRate = approach(
      this.yawRate,
      clamp(yawGoal, -1.5 * agility, 1.5 * agility),
      8,
      dt,
    );
    f.yaw += this.yawRate * dt;
    f.vx += (sin * surge + cos * side) * dt;
    f.vz += (cos * surge - sin * side) * dt;
    f.vy += (lift - gravity - 0.045 * f.vy * Math.abs(f.vy) + drift) * dt;
    if (!f.launched) {
      f.vx = f.vz = 0;
    }
    f.x += f.vx * dt;
    f.d += f.vz * dt;
    f.y += f.vy * dt;
    if (hangar) {
      if (Math.abs(f.x) > 14) {
        f.x = clamp(f.x, -14, 14);
        f.vx = 0;
      }
      if (f.d < -10) {
        f.d = -10;
        f.vz = Math.max(0, f.vz);
      }
    }
    const floor = ground(f.x, f.d, f.area);
    const gap = f.y - floor;
    if (gap < 2.1) {
      // Remove momentum into a slope along the local contact normal. Preserve
      // tangential motion but dissipate energy on a hard impact.
      const nx =
        ground(f.x - 0.5, f.d, f.area) - ground(f.x + 0.5, f.d, f.area);
      const nd =
        ground(f.x, f.d - 0.5, f.area) - ground(f.x, f.d + 0.5, f.area);
      const normal = Math.hypot(nx, nd, 1);
      const closing = Math.max(0, -(nx * f.vx + nd * f.vz + f.vy) / normal);
      const impulse = closing / normal;
      const friction = 1 - clamp((closing - 2) * 0.014, 0, 0.65);
      f.vx = (f.vx + nx * impulse) * friction;
      f.vz = (f.vz + nd * impulse) * friction;
      f.vy = (f.vy + impulse) * friction;
      f.y = floor + 2.1;
    }
    f.speed = Math.sin(f.yaw) * f.vx + Math.cos(f.yaw) * f.vz;
    return { floor, clearance: gap };
  }
}
