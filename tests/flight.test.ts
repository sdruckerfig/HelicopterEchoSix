import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight, defaults, flights } from "../src/sim";
for (const mode of [0, 1, 2, 3, 5, 6])
  test("Story · " + flights[mode].name, () => {
    const log: string[] = [];
    const f = new Flight(
      { ...defaults(), difficulty: 0 },
      mode,
      flights[mode].area,
      (k) => log.push(k),
    );
    for (let i = 0; i < 60 * 325 && !f.ended; i++) {
      if (f.target?.kind === "B" && f.tick - f.ringTick === 60)
        f.action("echo");
      if (f.distance < 90) f.action("special");
      f.update({ turn: 0, thrust: 1, lift: 0, burn: i > 900 && i < 1450 });
    }
    console.log(
      f.index,
      f.time,
      f.ended,
      log.filter((k) => k === "retry").length,
    );
    assert.equal(mode === 5 ? f.index > 24 : f.ended === "complete", true);
    if (!mode) {
      assert.ok(f.synced);
      assert.ok(log.includes("escape"));
    }
  });

test("recording is a bounded six seconds, and playback visits every pose once", () => {
  const f = new Flight(defaults(), 4, 1, () => {});
  for (let i = 0; i < 412; i++)
    f.update({
      turn: Math.sin(i / 80) * 0.22,
      thrust: 0.8,
      burn: false,
      lift: 0.1,
    });
  assert.equal(f.history.length, 360);
  const expected = structuredClone(f.history);
  f.action("echo");
  for (const p of expected) {
    assert.deepEqual(f.ghost, p);
    f.update({ turn: -0.9, thrust: 0.3, burn: false, lift: 0 });
  }
  assert.equal(f.ghost, undefined);
});
test("missing the blue recording resets to a live retry, then the pair completes", () => {
  let retries = 0;
  const f = new Flight({ ...defaults(), difficulty: 0 }, 0, 0, (k) => {
    if (k === "retry") retries++;
  });
  for (let i = 0; i < 12000 && f.index < 13; i++) {
    if (retries && f.index === 12 && f.tick - f.ringTick === 123)
      f.action("echo");
    f.update({ turn: 0, thrust: 1, lift: 0, burn: false });
  }
  assert.equal(retries, 1);
  assert.equal(f.index, 13);
  assert.equal(f.synced, true);
});
test("daily routes are reproducible and change next UTC day", () => {
  const trial = (seed: number) => new Flight(defaults(), 6, 0, () => {}, seed);
  assert.deepEqual(trial(3).gates, trial(3).gates);
  assert.notDeepEqual(trial(3).gates, trial(4).gates);
});
test("burn and Echo stay locked at departure", () => {
  const f = new Flight(defaults(), 0, 0, () => {});
  for (let i = 0; i < 120; i++)
    f.update({ turn: 0, thrust: 1, lift: 0, burn: true });
  f.action("echo");
  assert.equal(f.boost, 0);
  assert.equal(f.ghost, undefined);
});
test("an idle pilot stabilizes after forward thrust", () => {
  const f = new Flight(defaults(), 4, 2, () => {});
  for (let i = 0; i < 540; i++)
    f.update({ turn: 0, thrust: i < 180 ? 1 : 0, lift: 0, burn: false });
  assert.ok(Math.abs(f.speed) < 0.01);
  assert.ok(Math.abs(f.vz) < 0.01);
});
test("Sonic Pulse disperses the escape swarm before contact and preserves the combo", () => {
  const f = new Flight(defaults(), 0, 0, () => {});
  f.index = 15;
  const g = f.target!;
  f.x = g.x;
  f.y = g.y;
  f.d = g.d - 125;
  f.action("pulse");
  f.update({ turn: 0, lift: 0, thrust: 0, burn: false });
  assert.equal(f.shot, true);
  assert.ok(f.score >= 800);
});
test("a closed phase gate resets the approach, Ghost lets the pilot through", () => {
  const f = new Flight(defaults(), 1, 1, () => {});
  f.index = 2;
  f.select();
  const g = f.target!;
  function cross() {
    f.x = g.x;
    f.d = g.d - 8;
    f.y = g.y;
    f.update({ turn: 0, lift: 0, thrust: 1, burn: false });
  }
  cross();
  assert.equal(f.index, 2);
  assert.ok(f.d < g.d - 100);
  f.action("special");
  cross();
  assert.equal(f.index, 3);
});
