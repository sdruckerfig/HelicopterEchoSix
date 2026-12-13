import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { defaults, Flight, ground, step } from "../src/sim";
import { bayPose, laserIndex, loadout } from "../src/combat";
import { BayArt } from "../src/bay-art";
import { EnergyView } from "../src/energy-view";
import { Vapor } from "../src/vapor";

function practice(profile: number) {
  const f = new Flight(defaults(), 4, 0, () => {});
  f.combat.choose(profile);
  return f;
}

test("launch flashes stay on the animated aircraft as it banks", () => {
  for (const i of [0, 1, 2, 3, 10, laserIndex]) {
    const f = practice(i);
    f.bank = -0.44;
    f.pitch = 0.18;
    f.yaw = 0.6;
    const c = f.combat;
    c.update(step, true);
    const pose = bayPose(c);
    const q = new T.Quaternion()
      .setFromEuler(new T.Euler(f.pitch, -f.yaw, f.bank, "YXZ"))
      .invert();
    for (const s of c.shots) {
      const p = new T.Vector3(
        s.from.x - f.x,
        s.from.y - f.y,
        f.d - s.from.d,
      ).applyQuaternion(q);
      assert.ok(Math.abs(p.y - pose.y) < 0.0001);
      assert.ok(Math.abs(Math.abs(p.x) - pose.span) < 0.26);
      assert.ok(Math.abs(p.z - pose.z) < 0.12);
    }
  }
});

test("rapid streaks can miss a dodging drone and keep travelling without late points", () => {
  const f = practice(0),
    c = f.combat;
  c.update(step, true);
  const s = c.shots[0];
  const to = { ...s.to };
  const bot = s.bot!;
  bot.home.x += 55;
  c.update(step, false);
  assert.deepEqual(s.to, to);
  for (let j = 0; j < 22; j++) c.update(step, false);
  assert.ok(s.d > to.d);
  assert.equal(bot.hp, bot.maxHp);
  assert.equal(f.score, 0);
  assert.equal(s.bot, undefined);
  for (let j = 0; j < 60; j++) c.update(step, false);
  assert.equal(c.shots.length, 0);
});

test("an arcade chase effect starts gently and never changes robots after a removal", () => {
  const f = practice(2),
    c = f.combat;
  c.update(step, true);
  const s = c.shots[0],
    bot = s.bot!;
  bot.hp = 0;
  c.update(step, false);
  const initial = s.d - s.pd;
  for (let j = 0; j < 11; j++) c.update(step, false);
  assert.ok(s.d - s.pd > initial);
  assert.equal(s.bot, bot);
  assert.notEqual(c.target, bot);
});

test("camera impulse settles without steering and the beam has no kick", () => {
  function impulse(profile: number) {
    const f = practice(profile),
      c = f.combat;
    const pose = [f.yaw, f.pitch, f.bank, f.x, f.y, f.d];
    let peak = 0;
    for (let j = 0; j < 150; j++) {
      c.update(step, j === 0);
      peak = Math.max(peak, c.kick);
    }
    assert.deepEqual([f.yaw, f.pitch, f.bank, f.x, f.y, f.d], pose);
    assert.ok(Math.abs(c.kick) < 1e-6);
    return peak;
  }
  assert.equal(impulse(laserIndex), 0);
  assert.ok(impulse(1) > impulse(0));
  assert.ok(impulse(2) > 0);
});

for (const reaction of ["spray", "dust", "snow"] as const) {
  test(
    "surface clips the travelling effects and beam with " +
      reaction +
      " feedback",
    () => {
      for (const i of [0, 1, 2, laserIndex]) {
        const events: string[] = [];
        const f = new Flight(defaults(), 0, reaction === "snow" ? 2 : 0, (k) =>
          events.push(k),
        );
        f.index = 1;
        f.select();
        f.d = 70;
        f.y = 21;
        f.pitch = reaction === "spray" ? -0.55 : 0;
        f.yaw = reaction === "spray" ? 0 : Math.PI / 2;
        const c = f.combat;
        c.choose(i);
        c.update(step, true);
        assert.equal(c.target, undefined);
        for (let j = 0; j < 65 && !c.hits.length; j++) c.update(step, false);
        const h = c.hits[0];
        assert.equal(h?.reaction, reaction, loadout[i].name);
        assert.ok(Math.abs(h.y - ground(h.x, h.d, f.area)) < 0.001);
        assert.ok(events.includes(reaction === "spray" ? "splash" : "chip"));
        if (i === laserIndex) assert.equal(c.shots[0].d, h.d);
        assert.equal(f.score, 0);
        for (let j = 0; j < 120; j++) c.update(step, false);
        assert.equal(c.hits.length + c.shots.length, 0);
      }
    },
  );
}

test("all profiles fit the pooled rendering batches and smoke clears between flights", () => {
  const scene = new T.Scene(),
    bay = new BayArt(),
    view = new EnergyView(scene),
    cam = new T.PerspectiveCamera();
  scene.add(bay);
  let sawSmoke = false;
  for (let i = 0; i < loadout.length; i++) {
    const f = practice(i);
    for (let j = 0; j < 100; j++) {
      f.world += step;
      f.time += step;
      f.combat.update(step, true);
      if (j % 3) continue;
      bay.update(f.combat, f);
      view.update(f, f.combat, cam, false, j % 2 === 0);
      scene.traverseVisible((o) => {
        if (!(o instanceof T.InstancedMesh)) return;
        assert.ok(o.count <= o.instanceMatrix.count);
        const m = o.instanceMatrix.array;
        for (let a = 0; a < o.count * 16; a++)
          if (!Number.isFinite(m[a])) assert.fail(loadout[i].name);
        if (o instanceof Vapor && o.count > 0) sawSmoke = true;
      });
    }
  }
  assert.ok(sawSmoke);
  const f = practice(0);
  view.update(f, f.combat, cam, false);
  bay.update(f.combat, f);
  scene.traverseVisible((o) => {
    if (o instanceof T.InstancedMesh) assert.equal(o.count, 0);
  });
});
