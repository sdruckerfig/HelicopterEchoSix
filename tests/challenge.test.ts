import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight, defaults, flights, step } from "../src/sim";
import { recordKey } from "../src/challenge";
const forward = { thrust: 1, turn: 0, lift: 0, burn: false };
function run(
  mode: number,
  difficulty: number,
  style: "idle" | "held" | "active",
  seed = 20376,
) {
  const f = new Flight(
    { ...defaults(), difficulty },
    mode,
    flights[mode].area,
    () => {},
    seed,
  );
  let start = 0,
    index = -1;
  while (!f.ended && f.time < 310) {
    if (index !== f.index) {
      index = f.index;
      start = f.time;
    }
    if (f.target?.kind === "B" && f.tick - f.ringTick === 120) f.action("echo");
    const active = style === "active";
    if (
      active &&
      f.distance < 120 &&
      ["barrier", "storm"].includes(f.target?.kind ?? "")
    )
      f.action("special");
    if (active && f.combat.warning) f.action("chaff");
    const elapsed = f.time - start;
    const turn = active && elapsed > 1.3 && elapsed < 2.32 ? f.slalom : 0;
    const burn =
      style === "held" ||
      (active &&
        (!!f.speedGate ||
          (!f.slalom && f.index % 2 === 0 && f.distance < 380) ||
          (!!f.slalom && f.distance < 180)));
    f.update({ ...forward, turn, burn, fire: style === "held" });
  }
  return f;
}
test("Pilot is the default. A single Echo tap only clears Black Rain in Story", () => {
  assert.equal(defaults().difficulty, 1);
  assert.equal(run(0, 0, "idle").ended, "complete");
  for (const level of [1, 2]) {
    for (const style of ["idle", "held"] as const) {
      const f = run(0, level, style);
      assert.equal(f.ended, "lost");
      assert.ok(f.index < 10 && f.strikes >= 3 && f.misses >= 3);
      assert.equal(f.data.completed.length, 0);
      assert.ok(f.failure);
    }
  }
});
for (const level of [1, 2])
  test("An active pilot can finish every route at level " + level, () => {
    for (const mode of [0, 1, 2, 3, 5, 6]) {
      const f = run(mode, level, "active");
      const label = flights[mode].name + " " + f.failure + " at " + f.index;
      if (mode === 5) {
        assert.ok(f.index >= 30, label);
        continue;
      }
      assert.equal(f.ended, "complete", label);
      assert.ok(f.clean >= 9, label);
      assert.ok(f.data.records[f.key], label);
      if (!mode) {
        assert.equal(f.clean, 18);
        assert.equal(f.misses, 0);
        assert.equal(f.retries, 0);
        assert.equal(f.health, 100);
        assert.equal(f.rank, "Platinum");
      }
    }
  });
test("old best scores stay with Story and difficulty changes take effect next flight", () => {
  const save = defaults();
  save.records["0"] = { path: [], time: 220, score: 5000, rank: "Gold" };
  const fresh = () => new Flight(save, 0, 0, () => {});
  const pilot = fresh();
  assert.equal(pilot.best, undefined);
  save.difficulty = 0;
  assert.equal(fresh().best?.score, 5000);
  assert.equal(pilot.difficulty, 1);
  save.difficulty = 2;
  assert.notEqual(fresh().key, pilot.key);
  assert.notEqual(recordKey(6, 1, 110), recordKey(6, 2, 110));
  assert.notEqual(recordKey(6, 2, 111), recordKey(6, 2, 110));
});

test("Ace permits overshoot, Pilot caps it, both accept a deliberate turn", () => {
  function bank(difficulty: number, hold: number) {
    const f = new Flight({ ...defaults(), difficulty }, 0, 0, () => {});
    let ticks = 0;
    while (f.index < 3 && f.time < 42) {
      const turn = f.slalom && ticks++ < Math.round(hold / step) ? f.slalom : 0;
      f.update({ ...forward, turn, burn: !!f.speedGate });
    }
    assert.equal(f.index, 3);
    return f.clean;
  }
  assert.equal(bank(2, 1), 2);
  assert.equal(bank(1, 2), 2);
  assert.equal(bank(2, 2), 1);
  assert.equal(bank(1, 0), 1);
});

test("an ignored train deadline ends the sortie and reports what went wrong", () => {
  const f = new Flight(defaults(), 0, 0, () => {});
  while (f.index === 0 && f.time < 30) f.update(forward);
  assert.equal(f.index, 1);
  assert.equal(f.clock, 112);
  while (!f.ended && f.time < 150) f.update({ ...forward, thrust: 0 });
  assert.equal(f.ended, "lost");
  assert.equal(f.failure, "The train left the valley");
  assert.equal(f.index, 1);
  assert.equal(f.health, 100);
});

test("timed escape and sustained fire alone cannot bypass steering", () => {
  for (const difficulty of [1, 2]) {
    const f = new Flight({ ...defaults(), difficulty }, 0, 0, () => {});
    f.index = 13;
    f.select();
    f.pass();
    assert.equal(f.clock, difficulty === 2 ? 66 : 78);
    assert.notEqual(f.slalom, 0);
    f.d = f.target!.d - 0.15;
    f.x = f.target!.x;
    f.y = f.alt = f.target!.y;
    f.vz = 45;
    f.rpm = 1;
    f.launched = true;
    f.update({ ...forward, fire: true, burn: true });
    assert.equal(f.strikes, 1);
    assert.equal(f.misses, 1);
    assert.equal(f.health, difficulty === 2 ? 66 : 77);
  }
});
