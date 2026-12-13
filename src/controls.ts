import { Save, clamp } from "./sim";
export const el = (id: string) => document.getElementById(id)!;
export class Controls {
  keys = new Set<string>();
  points = new Map<
    number,
    { role: string; x: number; y: number; range: number; fires: boolean }
  >();
  active = false;
  cruise = false;
  turn = 0;
  thrust = 0;
  lift = 0;
  buttons: boolean[] = [];
  private usedTouch = false;
  private retryPadAt = 0;
  constructor(
    public data: Save,
    public cmd: (k: string) => void,
    public look: (x: number, y: number) => void,
  ) {
    const surface = el("hud");
    const move = (e: PointerEvent) => {
      const p = this.points.get(e.pointerId);
      if (!p || !this.active) return;
      const x = e.clientX - p.x,
        y = e.clientY - p.y;
      if (p.role === "stick") {
        const r = Math.max(1, el("stick").clientWidth * 0.36);
        // Leave a little lateral slack for a thumb holding straight ahead.
        // Rescale the rest of the throw so banking starts gradually.
        const dead = data.assist && y < -r * 0.5 ? 0.24 : 0.12;
        this.turn =
          Math.abs(x) <= r * dead
            ? 0
            : Math.sign(x) * clamp((Math.abs(x) / r - dead) / (1 - dead));
        const steeringAcross =
          this.cruise && Math.abs(this.turn) > 0.2 && Math.abs(y) < r * 0.54;
        this.thrust =
          Math.abs(y) < 3 || steeringAcross ? 0 : clamp(-y / r, -1, 1);
        const reach = r / Math.max(1, Math.hypot(this.turn, this.thrust));
        el("stick").firstElementChild!.setAttribute(
          "style",
          "transform:translate(" +
            this.turn * reach +
            "px," +
            -this.thrust * reach +
            "px)",
        );
      } else if (p.role === "camera") {
        if (x || y) this.look(x, y);
        p.x = e.clientX;
        p.y = e.clientY;
      } else if (p.role === "lift") this.lift = clamp(-y / p.range, -1, 1);
    };
    surface.addEventListener("pointerdown", (e) => {
      if (!this.active) return;
      const node = (e.target as Element).closest(
        "button,#lift",
      ) as HTMLElement | null;
      if (e.pointerType === "touch") {
        this.usedTouch = true;
        surface.classList.add("touch");
      }
      // A second thumb may never produce a compatibility click while the
      // first thumb is steering. Handle those commands on contact instead.
      if (node?.dataset.cmd) {
        if (e.pointerType === "touch" && !e.isPrimary) {
          e.preventDefault();
          this.cmd(node.dataset.cmd);
        }
        return;
      }
      const role =
        node?.dataset.act ||
        (node?.id === "lift"
          ? "lift"
          : e.pointerType === "mouse" && !surface.classList.contains("touch")
            ? "camera"
            : e.clientX < surface.clientWidth * 0.5 !== data.left
              ? "stick"
              : "camera");
      const fires =
        role === "fire" ||
        (e.pointerType === "mouse" &&
          !node &&
          role === "camera" &&
          !surface.classList.contains("touch") &&
          e.button === 0);
      if ([...this.points.values()].some((p) => p.role === role)) return;
      e.preventDefault();
      // Some WebViews reject explicit capture while still routing touches
      // to their starting element. Don't lose the action in that case.
      try {
        surface.setPointerCapture(e.pointerId);
      } catch {
        // Window-level release handlers below prevent a latched joystick.
      }
      let x = e.clientX,
        y = e.clientY,
        range = 1;
      if (role === "stick") {
        const stick = el("stick"),
          r = stick.clientWidth / 2;
        stick.style.cssText =
          "left:" + (x - r) + "px;top:" + (y - r) + "px;right:auto;bottom:auto";
      } else if (role === "lift") {
        const rect = node!.getBoundingClientRect();
        y = rect.top + rect.height * 0.5;
        range = Math.max(1, rect.height / 3);
      } else if (role === "echo" || role === "special") this.cmd(role);
      this.points.set(e.pointerId, { role, x, y, range, fires });
      if (fires) this.cmd("fire");
      move(e);
    });
    surface.addEventListener("pointermove", (e) => {
      if (
        e.pointerType === "mouse" &&
        this.active &&
        !this.points.has(e.pointerId) &&
        !surface.classList.contains("touch") &&
        !(e.target as Element).closest("button,#lift")
      )
        this.look(e.movementX * 0.47, e.movementY * 0.47);
      move(e);
    });
    const release = (e: PointerEvent) => {
      if (e.type === "lostpointercapture" && e.target !== surface) return;
      const role = this.points.get(e.pointerId)?.role;
      if (role === "stick") this.center();
      if (role === "lift") this.lift = 0;
      this.points.delete(e.pointerId);
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
      surface.addEventListener(type, (e) => release(e as PointerEvent));
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    surface.oncontextmenu = (e) => e.preventDefault();
    window.addEventListener("keydown", (e) => {
      if (e.metaKey || e.altKey) return;
      if (e.code === "Escape") {
        e.preventDefault();
        if (!e.repeat) this.cmd("back");
        return;
      }
      if (!this.active) return;
      e.preventDefault();
      this.keys.add(e.code);
      const map: Record<string, string> = {
        KeyE: "echo",
        KeyQ: "special",
        KeyC: "camera",
        KeyP: "pilot",
        KeyR: "restart",
        KeyF: "cycle",
        KeyX: "cruise",
        KeyZ: "fire",
        KeyV: "loadout",
        Tab: "loadout",
        KeyB: "chaff",
        KeyN: "flares",
        KeyL: "arsenal",
        Digit1: "shot-0",
        Digit2: "shot-1",
        Digit3: "shot-2",
      };
      if (!e.repeat && map[e.code]) this.cmd(map[e.code]);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
  }
  layout() {
    const hud = el("hud");
    hud.classList.toggle(
      "touch",
      this.data.touch ||
        this.usedTouch ||
        navigator.maxTouchPoints > 0 ||
        matchMedia("(any-pointer: coarse)").matches,
    );
    hud.classList.toggle("left", this.data.left);
    hud.style.setProperty("--opacity", String(this.data.opacity));
    hud.style.setProperty("--size", String(this.data.size));
    el("lift").hidden = !this.data.altitude;
  }
  center() {
    this.thrust = this.turn = 0;
    el("stick").removeAttribute("style");
    el("stick").firstElementChild!.removeAttribute("style");
  }
  resize() {
    const surface = el("hud");
    for (const id of this.points.keys()) {
      if (surface.hasPointerCapture?.(id)) surface.releasePointerCapture(id);
    }
    this.points.clear();
    this.center();
    this.lift = 0;
    this.layout();
  }
  reset() {
    this.keys.clear();
    this.buttons[2] = false;
    this.cruise = false;
    this.resize();
  }
  gamepad() {
    if (performance.now() < this.retryPadAt) return;
    try {
      return navigator.getGamepads?.()?.find((p) => p?.connected);
    } catch {
      // Embedded and non-secure pages may deny controller access.
      this.retryPadAt = performance.now() + 5000;
    }
  }
  held(role: string) {
    for (const p of this.points.values()) if (p.role === role) return true;
    return false;
  }
  get firing(): boolean {
    if (!this.active) return false;
    if (this.keys.has("KeyZ") || this.buttons[2]) return true;
    for (const pointer of this.points.values()) if (pointer.fires) return true;
    return false;
  }
  read() {
    const gp = this.gamepad();
    const axis = (i: number) =>
      Math.abs(gp?.axes[i] || 0) > 0.13 ? gp!.axes[i] : 0;
    const press = (i: number) => !!gp?.buttons[i]?.pressed;
    if (gp) {
      const acts = [
        "echo",
        "special",
        "fire",
        "camera",
        "cycle",
        "",
        "",
        "",
        "restart",
        "pause",
      ];
      acts.forEach((k, i) => {
        if (k && press(i) && !this.buttons[i]) this.cmd(k);
      });
      if (press(13) && !this.buttons[13]) this.cmd("flares");
      if (press(14) && !this.buttons[14]) this.cmd("chaff");
      if (press(15) && !this.buttons[15]) this.cmd("loadout");
      this.buttons = gp.buttons.map((b) => b.pressed);
      if (axis(2) || axis(3)) this.look(axis(2) * 8, axis(3) * 8);
    } else this.buttons.length = 0;
    const down = (k: string) => +this.keys.has(k);
    return {
      thrust:
        this.thrust || -axis(1) || down("KeyW") - down("KeyS") || +this.cruise,
      turn:
        this.turn ||
        axis(0) ||
        down("KeyD") - down("KeyA") ||
        +this.held("right") - +this.held("left"),
      lift:
        this.lift ||
        down("Space") -
          down("ControlLeft") -
          down("ControlRight") +
          (gp?.buttons[7]?.value || 0) -
          (gp?.buttons[6]?.value || 0),
      fire: this.firing,
      burn:
        this.keys.has("ShiftLeft") ||
        this.keys.has("ShiftRight") ||
        press(5) ||
        this.held("burn"),
    };
  }
}
