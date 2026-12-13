import { test } from "node:test";
import assert from "node:assert/strict";
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { defaults, Flight, ground } from "../src/sim";
import {
  cameraMode,
  cycleCamera,
  placePilot,
  togglePilot,
} from "../src/perspective";

test("one press from Chase reaches the cockpit, and the cycle visits both exterior views", () => {
  assert.equal(cameraMode(defaults().camera), 0);
  assert.equal(cycleCamera(0), 2);
  assert.equal(cycleCamera(2), 1);
  assert.equal(cycleCamera(1), 0);
  for (const mode of [0, 1] as const) {
    assert.equal(togglePilot(mode, mode), 2);
    assert.equal(togglePilot(2, mode), mode);
  }
});

test("legacy and invalid saves fall back to Chase without losing valid camera choices", () => {
  for (const value of [undefined, null, "2", -1, 3, 1.5, NaN])
    assert.equal(cameraMode(value), 0);
  for (const value of [0, 1, 2]) assert.equal(cameraMode(value), value);
});

function aircraft() {
  const f = new Flight(defaults(), 4, 1, () => {});
  Object.assign(f, {
    x: 12,
    y: 105,
    d: 212,
    pitch: -0.25,
    yaw: 1.12,
    bank: -0.5,
    world: 0,
  });
  const body = new Quaternion().setFromEuler(
    new Euler(f.pitch, -f.yaw, f.bank, "YXZ"),
  );
  return {
    f,
    cam: new PerspectiveCamera(),
    body,
    pos: new Vector3(f.x, f.y, -f.d),
  };
}

test("the eye follows the airframe and the pilot can turn their head without orbiting", () => {
  const { cam, f, body, pos } = aircraft();
  const origin = pos.clone(),
    rotation = body.clone();
  placePilot(cam, f, body, pos, 0, 0);
  const seat = cam.position.clone();
  const relative = seat.clone().sub(pos).applyQuaternion(body.clone().invert());
  assert.ok(relative.distanceTo(new Vector3(0.04, 0.65, -2.25)) < 1e-9);
  assert.ok(Math.abs(cam.rotation.y + f.yaw) < 1e-9);
  assert.ok(f.pitch < cam.rotation.x && cam.rotation.x < 0);
  assert.ok(f.bank < cam.rotation.z && cam.rotation.z < 0);
  const basis = cam.quaternion.clone().invert();
  placePilot(cam, f, body, pos, 0.7, 0.3);
  const look = cam.getWorldDirection(new Vector3()).applyQuaternion(basis);
  assert.ok(look.x > 0.5 && look.y > 0.2 && look.z < 0);
  assert.deepEqual(cam.position, seat);
  assert.deepEqual(pos, origin);
  assert.deepEqual(body, rotation);
});

test("the seat stays clear of a slope at the eye position", () => {
  const { cam, f, body, pos } = aircraft();
  pos.set(650, 0, -300);
  placePilot(cam, f, body, pos, 0, 0);
  const floor = ground(cam.position.x, -cam.position.z, f.area);
  assert.ok(floor > 1);
  assert.equal(cam.position.y, floor + 0.75);
});
