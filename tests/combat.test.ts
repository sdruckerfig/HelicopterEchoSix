import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, Flight, step } from "../src/sim";
import { defenses, laserIndex, loadout } from "../src/combat";

const idle = { turn: 0, thrust: 0, lift: 0, burn: false };
const held = { ...idle, fire: true };
function setup(mode = 4, difficulty = 1) {
  const events: string[] = [];
  const f = new Flight(
    { ...defaults(), difficulty },
    mode,
    mode === 0 ? 0 : 1,
    (key) => events.push(key),
  );
  return { f, c: f.combat, events };
}

test("all twelve arcade profiles can be selected, persist and earn practice points", () => {
  assert.equal(loadout.length, 12);
  assert.equal(new Set(loadout.map((p) => p.name)).size, 12);
  for (const [i, p] of loadout.entries()) {
    const { f, c, events } = setup();
    c.choose(i);
    assert.equal(c.current.name, p.name);
    assert.equal(new Flight(f.data, 4, 1, () => {}).combat.active, i, p.name);
    assert.equal(c.drones.length, 0);
    const score = f.score;
    f.update(held);
    assert.ok(c.drones.length > 0, p.name);
    assert.equal(c.shots.length, p.count, p.name);
    assert.ok(
      c.shots.every((s) => s.profile === i && s.color === p.color),
      p.name,
    );
    for (let j = 0; j < 3 / step && !c.kills; j++) f.update(held);
    assert.ok(
      c.kills > 0 && events.includes("botDown") && f.score > score,
      p.name,
    );
  }
});

test("a held laser stays one continuous beam and disappears after release", () => {
  const { f, c } = setup();
  c.choose(laserIndex);
  for (let i = 0; i < 2 / step; i++) {
    f.update(held);
    assert.equal(c.shots.length, 1);
    const beam = c.shots[0];
    assert.equal(beam.kind, 3);
    assert.ok(
      Math.hypot(beam.x - beam.px, beam.y - beam.py, beam.d - beam.pd) > 0,
    );
  }
  for (let i = 0; i < 1 / step; i++) f.update(idle);
  assert.equal(c.shots.length, 0);
});

test("short taps honor recharge and the side panels animate out and back", () => {
  const { f, c } = setup();
  assert.equal(c.deploy, 0);
  f.action("fire");
  f.update(idle);
  assert.ok(c.cool > 0 && c.deploy > 0 && c.deploy < 1);
  const first = c.shots.length;
  f.action("fire");
  f.update(idle);
  assert.equal(
    c.shots.length,
    first,
    "an immediate repeat tap should not duplicate a volley",
  );
  for (let i = 0; i < 0.55 / step; i++) f.update(held);
  assert.equal(c.deploy, 1);
  assert.ok(c.shots.length > first);
  for (let i = 0; i < 3 / step; i++) f.update(idle);
  assert.equal(c.cool, 0);
  assert.equal(c.deploy, 0);
  assert.equal(c.shots.length, 0);
  assert.equal(c.hits.length, 0);
});

test("both defensive actions clear a swarm alert once and recharge independently", () => {
  assert.equal(defenses.length, 2);
  for (const [i, key] of ["chaff", "flares"].entries()) {
    const { f, c, events } = setup(0);
    f.index = 15;
    const g = f.target!;
    f.x = g.x;
    f.y = g.y;
    f.d = g.d - 220;
    f.update(idle);
    assert.equal(c.warning, true);
    f.action(key);
    assert.equal(c.warning, false);
    assert.ok(f.shot && events.includes(key));
    assert.equal(events.filter((k) => k === "evade").length, 1);
    const particles = c.shots.length;
    const cooldown = c.defense[i];
    assert.ok(cooldown > 0 && particles > 0);
    assert.equal(c.defense[1 - i], 0);
    f.action(key);
    assert.equal(c.shots.length, particles);
    assert.equal(events.filter((k) => k === key).length, 1);
    for (let j = 0; j < Math.ceil(cooldown / step) + 1; j++) f.update(idle);
    assert.equal(c.defense[i], 0);
    f.action(key);
    assert.equal(events.filter((k) => k === key).length, 2);
    assert.equal(events.filter((k) => k === "evade").length, 1);
  }
});

test("dispersing a practice wave cannot award late points from an in-flight effect", () => {
  const { f, c, events } = setup();
  c.choose(loadout.findIndex((p) => p.name === "Comet"));
  assert.equal(c.current.name, "Comet");
  f.update(held);
  assert.ok(c.shots.some((s) => s.bot?.hp));
  c.disperse();
  const score = f.score;
  // Advance only the encounter, isolating its score from flight distance.
  for (let i = 0; i < 2 / step; i++) c.update(step, false);
  assert.equal(c.kills, 0);
  assert.equal(f.score, score);
  assert.ok(!events.includes("botDown") && !events.includes("clearSky"));
});

test("Story Black Rain clears all 23 gates with continuous fire, including the Echo pair", () => {
  const { f, events } = setup(0, 0);
  const forward = { ...held, thrust: 1 };
  for (let tick = 0; tick < 320 / step && !f.ended; tick++) {
    if (f.target?.kind === "B" && f.tick - f.ringTick === 60) f.action("echo");
    f.update(forward);
    if (!f.combat.ready) assert.equal(f.combat.shots.length, 0);
  }
  assert.equal(f.ended, "complete");
  assert.equal(f.index, 23);
  assert.ok(f.synced && events.includes("sync"));
  assert.ok(f.combat.kills > 0 && events.includes("clearSky"));
});
