import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight, defaults, step } from "../src/sim";
import { loadout, laserIndex } from "../src/combat";

function run(difficulty: number, mode = 1) {
  const events: string[] = [];
  const f = new Flight({ ...defaults(), difficulty }, mode, 1, (k) =>
    events.push(k),
  );
  // The second marker starts far beyond the reach of the first burst.
  if (mode === 1) {
    f.index = 1;
    f.select();
  }
  const c = f.combat;
  function advance(seconds: number, firing: boolean) {
    for (let i = 0; i < Math.round(seconds / step); i++) {
      f.update({ turn: 0, lift: 0, thrust: 0, burn: false, fire: firing });
      assert.ok(c.heat >= 0 && c.heat <= 1 && c.overheat >= 0);
    }
  }
  const locks = () => events.filter((k) => k === "overheat").length;
  return { f, c, advance, locks };
}

for (const difficulty of [1, 2]) {
  const duration = difficulty === 1 ? 4 : 3;
  test(`${duration} seconds of sustained fire locks every profile even without a target`, () => {
    for (const [i, profile] of loadout.entries()) {
      const { f, c, advance, locks } = run(difficulty);
      c.choose(i);
      advance(duration - 0.1, true);
      assert.equal(c.target, undefined);
      assert.ok(c.heat > 0.9 && !c.overheat, profile.name);
      advance(0.1, true);
      assert.equal(c.heat, 1, profile.name);
      assert.equal(c.overheat, 3, profile.name);
      assert.equal(c.flash, 0);
      assert.equal(locks(), 1);
      // Older moving effects can finish, but the beam must end immediately.
      assert.ok(!c.shots.some((s) => s.kind === 3));
      advance(2.6, true);
      assert.equal(c.shots.length, 0, profile.name);
      assert.equal(c.flash, 0);
      assert.ok(c.overheat > 0 && c.heat < 0.2);
      assert.equal(locks(), 1);
      assert.equal(f.health, 100);
      advance(0.5, true);
      assert.equal(c.overheat, 0);
      assert.ok(c.shots.length > 0, profile.name);
      assert.equal(locks(), 1);
    }
  });
}

test("switching cannot reset heat or start a beam during forced cooling", () => {
  const { f, c, advance, locks } = run(1);
  advance(2, true);
  const heat = c.heat;
  c.choose(laserIndex);
  assert.equal(c.heat, heat);
  advance(2, true);
  assert.equal(locks(), 1);
  c.choose(0);
  f.action("fire");
  advance(0.5, false);
  assert.equal(c.shots.length, 0);
  c.choose(laserIndex);
  advance(1, true);
  assert.equal(c.shots.length, 0);
  advance(1.5, false);
  assert.equal(c.heat, 0);
  assert.equal(c.overheat, 0);
  advance(4, true);
  assert.equal(locks(), 2);
});

test("a wave entering range during a lock survives until firing resumes", () => {
  const { f, c, advance, locks } = run(1);
  advance(4, true);
  assert.equal(locks(), 1);
  assert.equal(c.target, undefined);
  const marker = f.target!;
  f.x = marker.x;
  f.y = marker.y;
  f.d = marker.d - 220;
  advance(2.9, true);
  assert.ok(c.target && c.warning && !f.shot);
  assert.ok(c.drones.every((bot) => bot.hp === bot.maxHp));
  assert.equal(c.shots.length, 0);
  advance(1.2, true);
  assert.ok(c.kills > 0);
});

test("taps register and releasing the control cools an unlocked aircraft", () => {
  const { f, c, advance, locks } = run(2);
  f.action("fire");
  advance(step, false);
  assert.ok(c.shots.length > 0 && c.heat > 0);
  advance(1.5, true);
  const hot = c.heat;
  advance(0.5, false);
  assert.ok(c.heat > 0 && c.heat < hot);
  advance(2, false);
  assert.equal(c.heat, 0);
  assert.equal(locks(), 0);
});

test("Story and Free Flight keep unrestricted firing, the closed hangar produces no heat", () => {
  for (const [difficulty, mode] of [
    [0, 1],
    [1, 4],
    [2, 4],
    [2, 0],
  ]) {
    const { c, advance, locks } = run(difficulty, mode);
    c.choose(laserIndex);
    advance(9, true);
    assert.equal(c.heat, 0);
    assert.equal(c.overheat, 0);
    assert.equal(locks(), 0);
    assert.equal(c.shots.length, mode === 0 ? 0 : 1);
  }
});
