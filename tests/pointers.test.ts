import { test } from "node:test";
import assert from "node:assert/strict";
import { Controls } from "../src/controls";
import { defaults, Flight } from "../src/sim";

// Production Pointer Events handlers against a small EventTarget fixture.
// This is a logic test, separate from hardware and OpenAI Browser checks.
class Surface extends EventTarget {
  classes = new Set<string>();
  classList = {
    add: (name: string) => this.classes.add(name),
    contains: (name: string) => this.classes.has(name),
    toggle: (name: string, enabled: boolean) =>
      enabled ? this.classes.add(name) : this.classes.delete(name),
  };
  captures = new Set<number>();
  style = { cssText: "", setProperty() {} };
  clientWidth = 844;
  firstElementChild = { setAttribute() {}, removeAttribute() {} };
  setPointerCapture(id: number) {
    this.captures.add(id);
  }
  hasPointerCapture(id: number) {
    return this.captures.has(id);
  }
  releasePointerCapture(id: number) {
    this.captures.delete(id);
  }
  removeAttribute() {}
}

function fixture(left = false, coarse = true, difficulty = 0) {
  const surface = new Surface(),
    stick = new Surface();
  stick.clientWidth = 108;
  const device = {
    getGamepads: (): Pick<Gamepad, "connected" | "buttons" | "axes">[] => [],
    maxTouchPoints: 0,
  };
  Object.assign(globalThis, {
    document: {
      getElementById: (id: string) => (id === "stick" ? stick : surface),
    },
    window: new EventTarget(),
    matchMedia: () => ({ matches: coarse }),
  });
  Object.defineProperty(globalThis, "navigator", {
    value: device,
    configurable: true,
  });
  const progress = defaults(),
    log: string[] = [],
    commands: string[] = [],
    camera: number[][] = [];
  progress.difficulty = difficulty;
  progress.left = left;
  const f = new Flight(progress, 0, 0, (k) => log.push(k));
  const ctl = new Controls(
    progress,
    (k) => {
      commands.push(k);
      f.action(k);
    },
    (x, y) => camera.push([x, y]),
  );
  ctl.active = true;
  ctl.layout();
  function pointer(
    type: string,
    id: number,
    x = 0,
    y = 0,
    control?: string,
    pointerType = "touch",
  ) {
    const e = new Event(
      type === "lostpointercapture" ? type : "pointer" + type,
      { cancelable: true },
    );
    Object.assign(e, {
      pointerId: id,
      pointerType,
      button: 0,
      isPrimary: id === 1,
      clientX: x,
      clientY: y,
    });
    // The direct target is often an SVG path inside a control.
    const node = control
      ? {
          id: control,
          dataset:
            control === "lift"
              ? {}
              : ["camera", "pilot", "loadout", "chaff", "flares"].includes(
                    control,
                  )
                ? { cmd: control }
                : { act: control },
          getBoundingClientRect: () => ({ top: 100, height: 96 }),
        }
      : null;
    if (type !== "lostpointercapture")
      Object.defineProperty(e, "target", {
        value: { closest: () => node },
      });
    surface.dispatchEvent(e);
    if (["up", "cancel", "lostpointercapture"].includes(type))
      surface.releasePointerCapture(id);
  }
  return { f, progress, ctl, log, commands, camera, pointer, surface, device };
}

test("two independent thumb IDs complete Black Rain on Story and release restores hover", () => {
  const { f, ctl, log, progress, pointer } = fixture(false, true, 0);
  pointer("down", 1, 120, 300);
  pointer("move", 1, 120, 239);
  for (let i = 0; i < 60 * 260 && !f.ended; i++) {
    // Minor sideways motion while pressing forward should preserve assistance.
    if (i % 30 === 0) pointer("move", 1, 120 + Math.sin(i * 0.15) * 8, 239);
    if (i === 900) pointer("down", 2, 765, 290, "burn");
    if (i === 1280) pointer("up", 2, 765, 290);
    if (f.index === 12 && f.tick - f.ringTick === 150) {
      pointer("down", 3, 765, 340, "echo");
      pointer("up", 3, 765, 340);
    }
    if (f.hasSwarm && !f.shot && f.distance < 115) {
      pointer("down", 4, 690, 340, "special");
      pointer("up", 4, 690, 340);
    }
    const input = ctl.read();
    assert.equal(input.thrust, 1);
    assert.equal(input.turn, 0);
    assert.equal(input.burn, i >= 900 && i < 1280);
    f.update(input);
  }
  assert.equal(f.ended, "complete");
  assert.equal(f.index, 23);
  assert.ok(log.includes("echo") && log.includes("sync"));
  assert.equal(log.filter((k) => k === "disperse").length, 3);
  pointer("cancel", 1);
  assert.equal(ctl.read().thrust, 0);
  assert.ok(progress.credits > 0 && progress.records["0"].path.length > 800);
});

test("two thumbs clear all 18 Pilot challenges in Black Rain without a retry", () => {
  const { f, ctl, log, pointer, surface } = fixture(false, true, 1);
  const positions = {
    fire: [783, 336],
    burn: [783, 276],
    echo: [723, 336],
    chaff: [723, 276],
    flares: [663, 276],
  } as const;
  type Action = keyof typeof positions;
  let right: Action | undefined;
  function press(action?: Action) {
    if (action === right) return;
    if (right) pointer("up", 2);
    right = action;
    if (right) {
      const [x, y] = positions[right];
      pointer("down", 2, x, y, right);
    }
  }
  let gate = -1,
    entry = 0,
    warnings = 0,
    alertTicks = 0,
    burst = 0;
  pointer("down", 1, 120, 300);
  for (let i = 0; i < 60 * 260 && !f.ended; i++) {
    if (f.index !== gate) {
      gate = f.index;
      entry = i;
    }
    const elapsed = i - entry;
    const bank = elapsed >= 60 && elapsed < 150 ? f.slalom : 0;
    if (elapsed % 6 === 0)
      pointer("move", 1, 120 + bank * 48 + Math.sin(i * 0.15) * 6, 239);

    // The right thumb can hold only one button at a time. Alternate the
    // two defenses and fire a short burst on the opening approach.
    alertTicks = f.combat.warning ? alertTicks + 1 : 0;
    if (alertTicks === 18) press(warnings++ % 2 ? "flares" : "chaff");
    else if (gate === 12 && f.tick - f.ringTick === 150) press("echo");
    else if (f.speedGate) press("burn");
    else if (gate === 0 && f.combat.target && burst < 90) {
      press("fire");
      burst++;
    } else press();

    const input = ctl.read();
    assert.equal(input.thrust, 1);
    assert.equal(Math.sign(input.turn), bank);
    assert.equal(input.fire, right === "fire");
    assert.equal(input.burn, right === "burn");
    f.update(input);
  }
  press();
  pointer("up", 1);
  assert.equal(surface.captures.size, 0);
  assert.equal(f.ended, "complete", f.failure);
  assert.equal(f.index, 23);
  assert.equal(f.clean, 18);
  assert.equal(f.retries, 0);
  assert.equal(f.misses, 0);
  assert.equal(f.strikes, 0);
  assert.ok(f.combat.kills > 0);
  for (const event of ["chaff", "flares", "echo", "sync", "ignite"])
    assert.ok(log.includes(event), event);
});

test("left-handed controls keep the flight stick independent of swipe, trim, and secondary taps", () => {
  const { ctl, pointer, camera, surface, commands } = fixture(true);
  assert.ok(surface.classes.has("left") && surface.classes.has("touch"));
  pointer("down", 1, 710, 300);
  pointer("move", 1, 738, 255);
  assert.ok(ctl.read().turn > 0);
  pointer("down", 2, 154, 156);
  pointer("move", 2, 198, 170);
  assert.deepEqual(camera.at(-1), [44, 14]);
  pointer("up", 2);
  pointer("down", 3, 80, 148, "lift");
  assert.equal(ctl.read().lift, 0);
  pointer("move", 3, 80, 116);
  assert.equal(ctl.read().lift, 1);
  pointer("cancel", 3);
  pointer("down", 4, 784, 45, "camera");
  pointer("up", 4);
  assert.deepEqual(commands, ["camera"]);
  assert.equal(ctl.read().thrust, 1);
  assert.equal(ctl.read().lift, 0);
  pointer("lostpointercapture", 1);
  assert.equal(ctl.read().thrust, 0);
});

test("camera swipes work while banking, with no look input from action-button drags", () => {
  const { ctl, pointer, camera, commands } = fixture();
  pointer("down", 1, 110, 295);
  pointer("move", 1, 158, 240);
  const banking = ctl.read();
  assert.equal(banking.thrust, 1);
  assert.equal(banking.turn, 1);
  pointer("down", 2, 575, 166);
  pointer("move", 2, 611, 176);
  pointer("move", 2, 628, 151);
  assert.deepEqual(ctl.read(), banking);
  pointer("up", 2);
  for (const action of [
    "fire",
    "echo",
    "special",
    "burn",
    "chaff",
    "flares",
    "camera",
    "pilot",
  ]) {
    pointer("down", 2, 704, 315, action);
    pointer("move", 2, 620, 206);
    pointer("up", 2);
    assert.deepEqual(ctl.read(), banking);
  }
  assert.deepEqual(camera, [
    [36, 10],
    [17, -25],
  ]);
  assert.deepEqual(commands.slice(-2), ["camera", "pilot"]);
  pointer("up", 1);
});

test("P selects pilot view and C cycles cameras exactly once per key press", () => {
  const { commands, pointer, camera } = fixture(false, false);
  for (const code of ["KeyP", "KeyC", "KeyP"]) {
    key(code);
    key(code, "keydown", true);
    key(code, "keyup");
  }
  assert.deepEqual(commands, ["pilot", "camera", "pilot"]);
  pointer("move", 1, 750, 30, "camera", "mouse");
  assert.deepEqual(camera, []);
});

test("gamepad Y cycles cameras on a new press, never on held frames", () => {
  const { ctl, device, commands } = fixture();
  const buttons = Array.from({ length: 16 }, () => ({
    pressed: false,
    value: 0,
    touched: false,
  }));
  device.getGamepads = () => [{ connected: true, buttons, axes: [0, 0, 0, 0] }];
  for (const pressed of [true, true, true, false, false, true, true]) {
    buttons[3].pressed = pressed;
    ctl.read();
  }
  assert.deepEqual(commands, ["camera", "camera"]);
});

test("resize clears old captures, burn and altitude before the next touch", () => {
  const { ctl, pointer, surface } = fixture();
  pointer("down", 1, 92, 300);
  pointer("move", 1, 80, 215);
  pointer("down", 2, 740, 190, "burn");
  pointer("down", 3, 240, 180, "lift");
  assert.equal(ctl.read().burn, true);
  assert.equal(ctl.read().lift, -1);
  surface.clientWidth = 390;
  ctl.resize();
  pointer("move", 1, 192, 320);
  assert.equal(surface.captures.size, 0);
  assert.deepEqual(ctl.read(), {
    turn: 0,
    thrust: 0,
    lift: 0,
    burn: false,
    fire: false,
  });
  pointer("down", 4, 85, 660);
  pointer("move", 4, 85, 600);
  assert.equal(ctl.read().thrust, 1);
});

test("unavailable capture and denied gamepad access leave steering and touch buttons operational", () => {
  const { ctl, pointer, surface, device, commands } = fixture(false, false);
  let probes = 0;
  device.getGamepads = () => {
    probes++;
    throw new DOMException("Blocked", "SecurityError");
  };
  surface.setPointerCapture = () => {
    throw new DOMException("Unsupported", "NotSupportedError");
  };
  assert.equal(surface.classes.has("touch"), false);
  pointer("down", 1, 130, 300);
  pointer("move", 1, 130, 200);
  pointer("down", 2, 820, 300, "echo");
  assert.deepEqual(commands, ["echo"]);
  assert.equal(ctl.read().thrust, 1);
  const release = new Event("pointerup");
  Object.assign(release, { pointerId: 1 });
  window.dispatchEvent(release);
  assert.equal(ctl.read().thrust, 0);
  assert.equal(probes, 1);
  ctl.reset();
  assert.ok(surface.classes.has("touch"));
});

test("thumb fire stays active while steering, then releases independently", () => {
  const { ctl, pointer, commands } = fixture();
  pointer("down", 1, 146, 333);
  pointer("move", 1, 146, 238);
  pointer("down", 2, 723, 245, "fire");
  for (let i = 0; i < 60; i++) {
    pointer("move", 2, 723 - i, 245 + i);
    assert.equal(ctl.read().thrust, 1);
    assert.equal(ctl.firing, true);
  }
  pointer("cancel", 2);
  assert.equal(ctl.firing, false);
  pointer("down", 3, 705, 240, "loadout");
  pointer("up", 3);
  pointer("down", 4, 725, 250, "fire");
  pointer("up", 4);
  pointer("down", 5, 642, 250, "chaff");
  pointer("up", 5);
  assert.equal(ctl.read().thrust, 1);
  assert.equal(ctl.firing, false);
  assert.deepEqual(commands, ["fire", "loadout", "fire", "chaff"]);
});

function key(code: string, type = "keydown", repeat = false) {
  window.dispatchEvent(Object.assign(new Event(type), { code, repeat }));
}

test("desktop fire uses primary mouse or Z, with independent loadout shortcuts", () => {
  const { ctl, pointer, commands } = fixture(false, false);
  pointer("down", 1, 109, 240, undefined, "mouse");
  assert.equal(ctl.firing, true);
  key("KeyZ");
  key("KeyZ", "keydown", true);
  pointer("up", 1, 109, 240, undefined, "mouse");
  assert.equal(ctl.firing, true);
  key("KeyZ", "keyup");
  assert.equal(ctl.firing, false);
  for (const code of [
    "KeyQ",
    "KeyV",
    "Tab",
    "Digit1",
    "Digit2",
    "Digit3",
    "Digit4",
    "KeyB",
    "KeyF",
  ])
    key(code);
  assert.deepEqual(commands, [
    "fire",
    "fire",
    "special",
    "loadout",
    "loadout",
    "shot-0",
    "shot-1",
    "shot-2",
    "chaff",
    "cycle",
  ]);
});

test("controller X starts a continuous shot and disconnect clears held fire", () => {
  const { ctl, device, commands } = fixture();
  const buttons = Array.from({ length: 16 }, (_, i) => ({
    pressed: i === 2 || i === 14 || i === 15,
    value: 0,
    touched: false,
  }));
  device.getGamepads = () => [{ connected: true, buttons, axes: [0, 0, 0, 0] }];
  ctl.read();
  ctl.read();
  assert.equal(ctl.firing, true);
  assert.deepEqual(commands, ["fire", "chaff", "loadout"]);
  device.getGamepads = () => [];
  ctl.read();
  assert.equal(ctl.firing, false);
});

test("Cruise arrows steer while the other thumb boosts, then release independently", () => {
  const { ctl, pointer } = fixture(false, true, 1);
  ctl.cruise = true;
  for (const [role, sign] of [
    ["right", 1],
    ["left", -1],
  ] as const) {
    pointer("down", 1, 100, 300, role);
    pointer("down", 2, 720, 220, "burn");
    assert.equal(ctl.read().turn, sign);
    assert.equal(ctl.read().thrust, 1);
    assert.equal(ctl.read().burn, true);
    pointer("up", 1);
    assert.equal(ctl.read().turn, 0);
    assert.equal(ctl.read().burn, true);
    pointer("up", 2);
  }
  pointer("down", 1, 100, 300);
  pointer("move", 1, 150, 309);
  assert.equal(ctl.read().turn, 1);
  assert.equal(ctl.read().thrust, 1);
  pointer("cancel", 1);
});

test("a drag on the look side in the touch layout only moves the camera", () => {
  const { ctl, pointer, camera, commands } = fixture();
  pointer("down", 1, 600, 140, undefined, "mouse");
  pointer("move", 1, 664, 174, undefined, "mouse");
  assert.equal(ctl.firing, false);
  pointer("up", 1, 664, 174, undefined, "mouse");
  assert.deepEqual(commands, []);
  assert.deepEqual(camera, [[64, 34]]);
});
