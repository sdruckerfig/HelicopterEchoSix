import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Flight,
  angle,
  defaults,
  ground,
  pose,
  step,
  type Input,
} from "../src/sim";

// Keep route steering out of these maneuvers. The pilot starts airborne above
// open water in Solstice Keys, with both the target and actual altitude set.
function freeFlight(height = 80) {
  const f = new Flight({ ...defaults(), assist: false }, 4, 1, () => {});
  f.y = f.alt = height;
  return f;
}

const neutral: Input = { turn: 0, thrust: 0, lift: 0, burn: false };
function fly(f: Flight, seconds: number, controls: Partial<Input> = {}) {
  const input = { ...neutral, ...controls };
  const ticks = Math.round(seconds / step);
  for (let i = 0; i < ticks; i++) f.update(input);
}
const horizontal = (f: Flight) => Math.hypot(f.vx, f.vz);

test("forward input pitches down and builds momentum, then release flares into hover", () => {
  const f = freeFlight();
  f.update({ ...neutral, thrust: 1 });
  const initial = f.vz;
  fly(f, 0.65, { thrust: 1 });
  assert.ok(f.pitch < 0, "nose should dip while gaining speed");
  assert.ok(f.vz > initial && f.vz > 0);
  const accelerating = f.vz;
  fly(f, 4, { thrust: 1 });
  const cruise = f.vz,
    release = f.d;
  assert.ok(cruise > accelerating);
  f.update(neutral);
  assert.ok(
    f.vz > cruise * 0.8,
    "release should preserve most speed on the first tick",
  );
  let maxPitch = -Infinity;
  for (let i = 0; i < 1.5 / step; i++) {
    f.update(neutral);
    maxPitch = Math.max(maxPitch, f.pitch);
  }
  assert.ok(
    f.d > release + 1,
    "aircraft should travel through the braking maneuver",
  );
  assert.ok(
    f.vz < cruise && maxPitch > 0,
    "braking should reduce speed with visible nose-up pitch",
  );
  fly(f, 8);
  assert.ok(
    horizontal(f) < 1 && Math.abs(f.pitch) < 0.05,
    "hover should stabilize after release",
  );
});

test("reversing thrust brakes before developing negative signed speed", () => {
  const f = freeFlight();
  fly(f, 4, { thrust: 0.8 });
  f.update({ ...neutral, thrust: -1 });
  assert.ok(f.speed > 0 && f.vz > 0);
  fly(f, 6, { thrust: -1 });
  assert.ok(f.speed < 0 && f.vz < 0);
});

test("turns bank inward, change ground track and widen at higher speed", () => {
  function arc(thrust: number, turn: number) {
    const f = freeFlight();
    fly(f, 6, { thrust });
    const heading = f.yaw;
    let length = 0;
    for (let i = 0; i < 1.5 / step; i++) {
      f.update({ ...neutral, turn, thrust });
      length += horizontal(f) * step;
    }
    const delta = angle(f.yaw - heading);
    assert.ok(
      delta * turn > 0 && f.vx * turn > 0,
      "both heading and velocity should turn with the stick",
    );
    assert.ok(f.bank * turn < 0, "bank should lean into the turn");
    fly(f, 5);
    assert.ok(
      Math.abs(f.bank) < 0.05,
      "bank should level when controls center",
    );
    return length / Math.abs(delta);
  }
  const slow = arc(0.3, 0.6);
  const fast = arc(1, 0.6);
  assert.ok(
    fast > slow,
    "at equal stick input, the faster aircraft should carve a wider arc",
  );
  arc(0.7, -0.6);
});

test("a climb increases rotor load before the aircraft settles at the new height", () => {
  const f = freeFlight();
  fly(f, 2);
  const hover = f.load;
  assert.ok(Math.abs(hover - 1) < 0.12, "normalized hover load");
  let maxLoad = hover;
  for (let i = 0; i < 1.5 / step; i++) {
    f.update({ ...neutral, lift: 0.75 });
    maxLoad = Math.max(maxLoad, f.load);
  }
  assert.ok(maxLoad > hover + 0.01 && f.vy > 0 && f.y > 80);
  const hold = f.alt;
  fly(f, 6);
  assert.ok(Math.abs(f.y - hold) < 2 && Math.abs(f.vy) < 1);
  fly(f, 2, { lift: -0.5 });
  assert.ok(f.y < hold && f.vy < 0);
});

test("low flight climbs an island slope with terrain clearance even without route guidance", () => {
  const f = freeFlight(9);
  f.d = 270;
  f.yaw = Math.PI / 2;
  const input = { ...neutral, thrust: 0.42 };
  let highest = 0,
    climbingAhead = false;
  // Fly east across the shore. A capped duration also catches a stalled aircraft.
  for (let i = 0; i < 18 / step && f.x < 155; i++) {
    f.update(input);
    const terrain = ground(f.x, f.d, f.area);
    highest = Math.max(highest, terrain);
    if (terrain < 9 && f.vy > 1 && f.y > 9) climbingAhead = true;
    assert.ok(
      f.y - terrain > 1,
      "clearance should remain positive across the rising coast",
    );
  }
  assert.ok(highest > 25, "the flight should cross elevated terrain");
  assert.ok(
    climbingAhead,
    "lift should engage before the ground reaches the original hover height",
  );
  assert.equal(f.health, 100);
});

test("fixed-step flight produces an identical path when rendered in different frame batches", () => {
  function run(frameTicks: number) {
    const f = freeFlight();
    for (let frame = 0; frame < 720; frame += frameTicks) {
      for (let j = 0; j < frameTicks; j++) {
        const tick = frame + j;
        f.update({
          thrust: tick < 460 ? 0.82 : 0,
          turn: 0.42 * Math.sin(tick / 47),
          lift: tick < 100 ? 0.4 : 0,
          burn: tick >= 180 && tick < 265,
        });
      }
    }
    return { path: f.path, pose: pose(f), velocities: [f.vx, f.vy, f.vz] };
  }
  assert.deepEqual(run(2), run(1));
});

test("a prolonged assisted hover is stable without a persistent vertical or lateral drift", () => {
  const f = freeFlight();
  const start = pose(f);
  for (let i = 0; i < 60; i++) {
    fly(f, 1);
    assert.ok(Math.abs(f.y - start.y) < 2 && Math.abs(f.vy) < 1);
    assert.ok(Math.hypot(f.x - start.x, f.d - start.d) < 10);
    assert.ok(Math.abs(f.bank) < 0.1 && Math.abs(f.pitch) < 0.1);
  }
});

test("collective load briefly reduces rotor speed before the governor recovers", () => {
  const f = freeFlight();
  fly(f, 2);
  const rpm = f.rpm;
  fly(f, 0.5, { lift: 1 });
  assert.ok(f.rpm < rpm - 0.005 && f.rpm > 0.94);
  fly(f, 1.5, { lift: 1 });
  const target = f.alt;
  let peak = f.y;
  for (let i = 0; i < 480; ++i) {
    f.update(neutral);
    peak = Math.max(peak, f.y);
  }
  assert.ok(peak < target + 2, "altitude hold should brake into level flight");
  assert.ok(Math.abs(1 - f.rpm) < 0.002);
  assert.ok(Math.abs(target - f.y) < 0.1);
});

test("a hard slope contact removes inward momentum and dissipates kinetic energy", () => {
  const f = freeFlight();
  f.x = 115;
  f.d = 270;
  f.y = f.alt = ground(f.x, f.d, f.area) + 2.11;
  f.vx = 46;
  f.vz = 7;
  f.yaw = Math.PI / 2;
  const speed = Math.hypot(f.vx, f.vz);
  f.update({ ...neutral, thrust: 1 });
  assert.ok(Math.hypot(f.vx, f.vz, f.vy) < speed * 0.85);
  assert.ok(f.vz > 0 && f.vx > 0 && f.vy > 0);
  assert.ok(f.y >= ground(f.x, f.d, f.area) + 2.09);
  assert.ok(f.health < 100);
});
