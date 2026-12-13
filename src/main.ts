import { difficulties, level, recordKey } from "./challenge";
import { debrief, debriefAvailability } from "./debrief";
import { lineFor } from "./radio";
import "./style.css";
import {
  cameraLabels,
  cameraMode,
  cycleCamera,
  togglePilot,
  type CameraMode,
} from "./perspective";
import { FlightGlass } from "./flight-glass";
import { defenses, laserIndex, loadout } from "./combat";
import {
  createElement,
  Crosshair,
  Sparkles,
  Sun,
  Layers,
  ChevronDown,
  Volume2,
  VolumeX,
  Maximize,
  Play,
  ChevronsRight,
  Map,
  Feather,
  Gamepad2,
  Warehouse,
  ChevronsUp,
  Settings,
  Camera,
  Pause,
  Flame,
  Copy,
  Radio,
  RefreshCw,
  X,
  ChevronRight,
  type IconNode,
} from "lucide";
import {
  Flight,
  read,
  save,
  step,
  clamp,
  areas,
  powers,
  flights,
  day,
  ground,
} from "./sim";
import { AudioDeck } from "./sound";
import { Controls, el } from "./controls";
import { View, paints } from "./view";
import { Vector3 } from "three";
const icons: Record<string, IconNode> = {
  fire: Crosshair,
  chaff: Sparkles,
  flares: Sun,
  rack: Layers,
  down: ChevronDown,
  expand: Maximize,
  play: Play,
  go: ChevronsRight,
  map: Map,
  free: Feather,
  arcade: Gamepad2,
  hangar: Warehouse,
  upgrades: ChevronsUp,
  settings: Settings,
  controller: Gamepad2,
  camera: Camera,
  pause: Pause,
  burn: Flame,
  echo: Copy,
  pulse: Radio,
  swap: RefreshCw,
  x: X,
  next: ChevronRight,
};
function decorate() {
  document.querySelectorAll<HTMLElement>("[data-icon]").forEach((o) => {
    if (!o.childElementCount) o.append(createElement(icons[o.dataset.icon!]));
  });
}
const data = read(),
  audio = new AudioDeck(data, el("subtitle"));
let flight: Flight,
  view: View,
  screen = "home",
  panel = "",
  mode = 0,
  area = 0,
  pending = false,
  elapsed = 0,
  acc = 0,
  noticeEnd = 0,
  loading: Promise<void> | undefined;
data.difficulty = level(data.difficulty);
data.camera = cameraMode(data.camera);
let outside: CameraMode = data.camera === 1 ? 1 : 0;
let instruments: FlightGlass | undefined;
function setCamera(next: CameraMode, announce = true) {
  if (next !== 2) outside = next;
  data.camera = next;
  if (view) {
    view.cameraMode = next;
    view.orbit = view.tilt = view.look = 0;
    view.active = false;
  }
  if (announce) toast(cameraLabels[next]);
  persist();
}
const ctrl = new Controls(data, command, (x, y) => {
  if (!view) return;
  if (view.cameraMode === 2) {
    view.orbit = clamp(view.orbit + x * 0.004, -1.03, 1.03);
    view.tilt = clamp(view.tilt - y * 0.003, -0.36, 0.38);
  } else {
    view.orbit += x * 0.006;
    view.tilt = clamp(view.tilt + y * 0.003, -0.24, 0.65);
  }
  view.look = 1.4;
});
const fmt = (n: number) => String(Math.floor(n)).padStart(2, "0");
const clock = (n: number) => fmt(n / 60) + ":" + fmt(n % 60);
const finishes = [
  "Graphite",
  "Polar silver",
  "Solar flare",
  "Ion jade",
  "Aurum",
];
const message = (txt: string) => {
  el("status").textContent = txt;
  el("status").hidden = false;
};
function persist() {
  if (!save(data))
    message("Storage unavailable. Progress is held for this session.");
}
function pilot() {
  el("difficultyName").textContent = difficulties[data.difficulty];
  el("mute").replaceChildren(createElement(data.muted ? VolumeX : Volume2));
  el("mute").setAttribute(
    "aria-label",
    data.muted ? "Enable sound" : "Mute sound",
  );
  el("level").textContent = ["Cadet", "Aviator", "Ace", "Major", "Commander"][
    Math.min(4, data.completed.length)
  ];
  el("xp").style.width = 12 + ((data.xp % 30000) / 30000) * 88 + "%";
  el("fullscreen").hidden = !document.fullscreenEnabled;
}
function load() {
  if (!loading)
    loading = (async () => {
      view = new View(el("game") as HTMLCanvasElement);
      await view.load();
    })();
  return loading;
}
let review: AbortController | undefined;
function show(s: string) {
  review?.abort();
  review = undefined;
  // Keep NOVA's closing line visible during the full-screen replay.
  if (s === "replay" && flight.ended === "complete")
    document.body.append(el("subtitle"));
  else if (el("subtitle").parentElement === document.body)
    el("toast").after(el("subtitle"));
  screen = s;
  panel = "";
  elapsed = acc = 0;
  ctrl.active = s === "flight";
  el("home").hidden = !["home", "menu"].includes(s);
  el("home").inert = s !== "home";
  el("hud").hidden = !ctrl.active;
  el("overlay").hidden = true;
  el("hud").inert = !ctrl.active;
  if (!ctrl.active) ctrl.reset();
  if (s === "home") {
    audio.reset();
    pilot();
    audio.event("shutdown");
  }
}
function toast(s: string) {
  noticeEnd = elapsed + 2.2;
  el("toast").textContent = s;
}
function event(k: string) {
  audio.event(k);
  const notes: Record<string, string> = {
    burn: flight.difficulty ? "Train countdown started" : "Afterburn unlocked",
    bullseye: "Bullseye  +700 × combo",
    precision: "Clean pass  +400 × combo",
    wallHit: "Grid impact  ·  " + Math.max(0, flight.health) + "% hull",
    tooSlow: "Too slow  ·  " + Math.max(0, flight.health) + "% hull",
    swarmHit: "Swarm hit  ·  " + Math.max(0, flight.health) + "% hull",
    overheat: "Overheated  ·  Cooling",
    escape: flight.difficulty ? "Escape  ·  Watch the clock" : "",
    clearSky: "Wave clear  +500",
    chaff: "Chaff released",
    flares: "Flares away",
    evade: "Lock broken  +320",
    near: "Low pass  +100",
    skim: "Close call  +150",
    hit: "Hull impact",
    train: "Echo Six unlocked",
    secret: "Flight recorder  +1200",
    sync: "Relays synchronized",
    retry: "Signal missed  /  Retrying",
    disperse: "Swarm dispersed  +800",
    noStorm: "Find a storm cell",
    echo: "Echo active  •  6 seconds",
    special: powers[flight.special],
  };
  if (notes[k]) toast(notes[k]);

  if (
    data.haptic &&
    ["hit", "ignite", "echo", "pulse", "lock", "botDown"].includes(k)
  )
    navigator.vibrate?.(k === "hit" ? 80 : 25);
  if (k === "sync") {
    audio.event("double");
    audio.event("quip");
    audio.event("curator");
  }
  if (k === "echo" && mode !== 0) audio.event("praise");
  if (k === "secret") persist();
  if (k === "win" || k === "lost") {
    persist();
    show("replay");
    if (k === "lost") results();
  }
}
async function launch(m: number, a = flights[m].area, shop = false) {
  if (pending) return;
  pending = true;
  if (!view?.loaded) message("Preparing Vesper X6…");
  try {
    await load();
  } catch (e) {
    console.error(e);
    message("Unable to load the 3D scene. Check WebGL 2 and reload.");
    pending = false;
    loading = undefined;
    return;
  }
  pending = false;
  el("status").hidden = true;
  mode = m;
  area = a;
  flight = new Flight(data, m, a, event);
  view.active = false;
  view.orbit = view.tilt = view.look = 0;
  view.cameraMode = shop ? 0 : cameraMode(data.camera);
  view.lastFlash = -4.4;
  noticeEnd = 0;
  ctrl.reset();
  audio.reset();
  show(shop ? "shop" : "flight");
  if (shop) {
    flight.y = 2.1;
    shopPanel();
  } else {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    hud();
  }
}
const choice = (id: string, name: string, info = "", disabled = false) =>
  `<button class="choice" data-cmd="${id}" ${disabled ? "disabled" : ""}><span>${name}${info ? "<small>" + info + "</small>" : ""}</span><i data-icon="next"></i></button>`;
const primary = (id: string, name: string) =>
  `<button class="primary" data-cmd="${id}">${name}<i data-icon="go"></i></button>`;
function modal(
  id: string,
  title: string,
  body: string,
  eyebrow = "Vesper X6  /  Flight systems",
  actions = "",
) {
  if (screen === "home") show("menu");
  panel = id;
  el("sheet").dataset.panel = id;
  el("overlay").hidden = false;
  el("overlay").className = screen === "shop" ? "shop" : "";
  el("sheetCaption").textContent = eyebrow;
  el("heading").textContent = title;
  const content = el("sheetBody");
  content.innerHTML = body;
  el("sheetActions").innerHTML = actions;
  decorate();
  content.scrollTop = 0;
  content.focus({ preventScroll: true });
}
function shopPanel() {
  modal(
    "hangar",
    "Hangar",
    finishes
      .map((s, i) =>
        choice(
          "paint-" + i,
          `<span style="display:block"><i class="swatch" style="background:#${paints[i].toString(16).padStart(6, "0")}"></i>${s}</span>`,
          i === data.finish
            ? "Equipped"
            : i > data.completed.length
              ? "Complete " + i + " missions"
              : "Equip",
          i > data.completed.length,
        ),
      )
      .join(""),
    "Vesper X6  /  Aircraft finish",
    primary("play", "Launch"),
  );
}
function difficulty() {
  const notes = [
    "Original course. Gentle damage, generous timing and guided turns.",
    "Bank through gaps, beat speed gates and fight off swarms. Four hits leave the hull critical.",
    "Release your turn in the green zone. Tighter deadlines, 258 km/h gates and a three-hit hull.",
  ];
  modal(
    "difficulty",
    "Difficulty",
    difficulties
      .map((name, i) =>
        choice(
          "level-" + i,
          name + (data.difficulty === i ? "  ✓" : ""),
          notes[i],
        ),
      )
      .join("") +
      "<p>Best scores and ghosts are separate for each difficulty. Upgrades carry over. Free Flight stays open for practice.</p>",
    "Flight settings  /  " + difficulties[data.difficulty],
  );
}
function campaign() {
  modal(
    "campaign",
    "Campaign",
    flights
      .slice(0, 4)
      .map((m, i) => {
        const r = data.records[recordKey(i, data.difficulty, day())];
        return choice(
          "mission-" + i,
          fmt(i + 1) + "  /  " + m.name,
          r
            ? r.rank + " • " + clock(r.time) + " • " + r.score.toLocaleString()
            : areas[m.area],
        );
      })
      .join("") +
      choice(
        "mission-6",
        "Daily challenge",
        areas[day() % 4] + " • " + new Date().toISOString().slice(0, 10),
      ),
    difficulties[data.difficulty] +
      "  /  " +
      data.completed.length +
      " of 4 cleared",
  );
}
function briefing(i: number) {
  const m = flights[i],
    r = data.records[recordKey(i, data.difficulty, day())];
  modal(
    "brief",
    m.name,
    `<p>${m.brief}</p>` +
      (data.difficulty
        ? `<p>Bank toward the green opening. Hold Burn through orange speed gates. Watch your heat and deal with swarms before crossing.</p>`
        : "") +
      `<p>${i === 0 ? "Follow the cyan rings. Hold forward for flight assistance." : i === 5 ? "Use Sonic Pulse at close range. Hold Afterburn to keep ahead of the clock." : "Your special ability changes with each objective. Use it when you approach the ring."}</p>` +
      (r
        ? `<p>Personal best · ${r.score.toLocaleString()} / ${clock(r.time)}</p>`
        : ""),
    difficulties[data.difficulty] +
      "  /  " +
      areas[i === 6 ? day() % 4 : m.area] +
      "  /  " +
      (i === 5 ? "Endless" : "3–5 min"),
    primary("start-" + i, "Launch"),
  );
}
function upgrades() {
  modal(
    "upgrades",
    "Upgrades",
    ["Afterburn efficiency", "Echo recovery", "Hull reinforcement"]
      .map((s, i) => {
        const n = data.upgrades[i],
          cost = (n + 1) * 150;
        return choice(
          "buy-" + i,
          s + "  " + n + "/3",
          n === 3
            ? "Maximum"
            : cost +
                " credits • " +
                ["Longer burn", "Shorter cooldown", "Less damage"][i],
          n === 3 || data.credits < cost,
        );
      })
      .join("") +
      "<p>Earn credits by finishing flights and collecting amber recorders.</p><small>" +
      data.secrets.length +
      " recorders recovered</small>",
    data.credits.toLocaleString() + " credits available",
  );
}
const checks = [
  ["welcome", "Nova"],
  ["clear", "Reyes"],
  ["jax", "Jax"],
  ["curator", "Curator"],
];
function radioCheck() {
  return `<section class="radio-check" aria-label="Radio check">
    <small id="radioLabel" aria-live="polite">Radio check</small>
    <div>${checks.map(([trigger, name]) => `<button data-cmd="listen-${trigger}" aria-pressed="false">${name}</button>`).join("")}</div>
    <span id="radioCapability"></span>
  </section>`;
}
function updateCheck() {
  const status = el("radioLabel");
  if (!status) return;
  const active = audio.radio.active;
  const muted = data.muted || !data.voice || !data.volume || !data.radioVolume;
  const label = muted
    ? "Radio check · Muted"
    : active
      ? audio.radio.status + " · " + active.character
      : "Radio check";
  if (status.textContent === label) return;
  status.textContent = label;
  for (const [key] of checks) {
    const b = document.querySelector<HTMLButtonElement>(
      `[data-cmd="listen-${key}"]`,
    )!;
    b.disabled = muted;
    b.setAttribute("aria-pressed", String(!muted && active?.trigger === key));
  }
}
function settings() {
  const check = (k: keyof typeof data, label: string) =>
    `<label>${label}<input data-key="${k}" type="checkbox" ${data[k] ? "checked" : ""}></label>`;
  const range = (k: keyof typeof data, label: string, min = 0, max = 1) =>
    `<label>${label}<input data-key="${k}" type="range" min="${min}" max="${max}" step=".05" value="${data[k]}"></label>`;
  modal(
    "settings",
    "Settings",
    `<label>Camera<select data-key="camera">${[0, 2, 1].map((i) => '<option value="' + i + '" ' + (data.camera === i ? "selected" : "") + ">" + cameraLabels[i as CameraMode] + "</option>").join("")}</select></label>` +
      `<label>Graphics<select data-key="quality">${["Auto", "Low", "Medium", "High", "Ultra"].map((s, i) => '<option value="' + i + '" ' + (data.quality === i ? "selected" : "") + ">" + s + "</option>").join("")}</select></label>` +
      `<label>Difficulty${screen === "pause" ? " on restart" : ""}<select data-key="difficulty">${difficulties.map((name, i) => '<option value="' + i + '" ' + (data.difficulty === i ? "selected" : "") + ">" + name + "</option>").join("")}</select></label>` +
      check("assist", "Route assistance") +
      check("ghost", "Personal best ghost") +
      range("sensitivity", "Steering sensitivity", 0.45, 1.65) +
      range("volume", "Master volume") +
      range("music", "Music") +
      check("voice", "Dialogue audio") +
      range("radioVolume", "Radio volume") +
      (screen === "pause" ? "" : radioCheck()) +
      check("subs", "Subtitles") +
      check("touch", "Always show touch controls") +
      check("left", "Left-handed layout") +
      check("haptic", "Vibration") +
      check("altitude", "Altitude slider") +
      range("size", "Button size", 0.8, 1.3) +
      range("opacity", "Control opacity", 0.3),
    undefined,
    primary("back", "Done"),
  );
  const capability = el("radioCapability");
  if (capability) {
    updateCheck();
    void debriefAvailability().then((ready) => {
      capability.textContent = ready
        ? "NOVA debrief · Chrome on-device AI ready"
        : "NOVA debrief · Flight stats";
    });
  }
}
function help() {
  modal(
    "controls",
    "Controls",
    `<p>Tap the camera once from Chase to fly in first person. Press P to toggle Pilot view. Swipe on the look side to turn your head. Your camera choice is saved.</p><p>Drag up on the ${data.left ? "right" : "left"} to fly. Slide sideways to bank. Release to hover. Tap Cruise for forward flight, or swipe on the other side to look around.</p><p>In Pilot and Ace, steer toward the green opening. With route assistance, release the turn when the marker reaches green. In Cruise you can hold the left or right arrow. On Ace, holding too long can send you past the gap. Hold Burn through orange gates to beat the posted speed. Red gates have a swarm.</p><p>Hold Fire to shoot at marked drones. Tap the loadout name to pick a mode, or tap the arrows to switch families. Chaff breaks a drone lock. Flares pull the swarm away. Release Fire between bursts to avoid overheating.</p>` +
      [
        ["Accelerate / brake", "W / S", "Left stick"],
        ["Bank", "A / D", "Left stick"],
        ["Altitude", "Space / Ctrl", "RT / LT"],
        ["Look", "Mouse", "Right stick"],
        ["Afterburn", "Shift", "RB"],
        ["Echo Six", "E", "A"],
        ["Special / cycle", "Q / F", "B / LB"],
        ["Fire", "Click / Z", "X"],
        ["Loadout", "L", ""],
        ["Cycle families", "V / Tab", "D-pad right"],
        ["Guns / missiles / laser", "1 / 2 / 3", ""],
        ["Chaff", "B", "D-pad left"],
        ["Flares", "N", "D-pad down"],
        ["Pilot view", "P", ""],
        ["Cycle views", "C", "Y"],
        ["Cruise", "X", ""],
        ["Restart", "R", "View"],
        ["Pause", "Esc", "Menu"],
      ]
        .map(
          ([s, k, c]) =>
            '<div class="row">' +
            s +
            "<b>" +
            k +
            (c ? " · " + c : "") +
            "</b></div>",
        )
        .join("") +
      "<p>Echo replays your last six seconds. Cross the blue ring, trigger Echo, then fly through amber. Your echo must return through blue.</p>",
    "Touch  /  Keyboard  /  Controller",
    primary("back", "Back"),
  );
}
let restoreCruise = false;
function arsenal() {
  restoreCruise = ctrl.cruise;
  show("rack");
  audio.pause();
  const c = flight.combat;
  const cards = loadout.map(
    (o, i) =>
      `<button data-cmd="equip-${i}" aria-pressed="${i === c.active}" style="--tint:#${o.color.toString(16).padStart(6, "0")}"><small>${fmt(i + 1)} / ${o.family}</small><b>${o.name}</b><span>${o.detail}</span></button>`,
  );
  defenses.forEach((o, i) =>
    cards.push(
      `<button data-cmd="release-${i}" style="--tint:${i ? "#ffb464" : "#92d4ff"}" ${!c.ready || c.defense[i] ? "disabled" : ""}><small>${13 + i} / Defense</small><b>${o.name}</b><span>${!c.ready ? "After launch" : c.defense[i] ? c.defense[i].toFixed(1) + "s remaining" : o.detail}</span></button>`,
    ),
  );
  modal(
    "rack",
    "Loadout",
    '<div class="gear-grid">' + cards.join("") + "</div>",
    "Vesper X6  /  Flight paused",
    primary("back", "Return to flight"),
  );
  el("overlay").classList.add("loadout");
}
function closeRack() {
  show("flight");
  elapsed = flight.time;
  ctrl.cruise = restoreCruise;
  audio.resume();
}
function equip(i: number) {
  flight.combat.choose(i);
  persist();
  toast(flight.combat.current.name);
}
function pause() {
  if (screen === "flight") {
    show("pause");
    audio.pause();
  }
  modal(
    "pause",
    "Paused",
    choice(
      "pilot",
      view.cameraMode === 2
        ? outside === 1
          ? "Switch to wide chase"
          : "Switch to chase view"
        : "Pilot view · First person",
    ) +
      choice("restart", "Restart") +
      choice("controls", "Controls") +
      choice("settings", "Settings") +
      choice("home", "Main menu"),
    (mode === 4 ? "" : difficulties[flight.difficulty] + "  /  ") +
      flights[mode].name +
      " / " +
      clock(flight.time),
    primary("resume", "Resume"),
  );
}
function results() {
  const f = flight;
  screen = "result";
  el("toast").after(el("subtitle"));
  modal(
    "result",
    f.ended === "lost" ? (mode === 5 ? "Run over" : "Signal lost") : f.rank,
    (f.ended === "lost" && f.failure
      ? `<p class="reason">${f.failure} · ${f.failure === "Missed the opening" ? "Steer early toward the green gap." : f.failure === "Too slow at the speed gate" ? "Hold Burn through the orange ring." : f.failure === "Drone swarm" ? "Respond to the drone warning before the ring." : f.failure === "Terrain impact" ? "Allow more room to turn." : "Use Afterburn on open stretches."}</p>`
      : "") +
      `<p>${mode === 4 ? "" : difficulties[f.difficulty] + " · "}${flights[mode].name} · ${clock(f.time)} · ${f.index + f.retired} gates · ${f.combat.kills} drones</p>${f.difficulty ? `<div class="row">Challenges cleared <b>${f.clean} / ${f.clean + f.misses}</b></div><div class="row">Hull hits · Retries <b>${f.strikes} · ${f.retries}</b></div>` : ""}<div class="row">Flight score <b>${f.score.toLocaleString()}</b></div><div class="row">Credits earned <b>+ ${f.reward}</b></div>` +
      (mode !== 4
        ? choice("debrief", "NOVA debrief", "Get a tip for your next flight") +
          '<div id="advice" role="status" hidden></div>'
        : "") +
      (f.ended === "complete" && mode < 4
        ? `<p>Free flight ability · ${["Ghost Mode", "Tempest", "Gravity Break & Chrono Shift", "All systems online"][mode]}<br>Finish available · ${finishes[data.completed.length]}</p>`
        : "") +
      (mode < 3 && f.ended === "complete"
        ? choice("mission-" + (mode + 1), "Next · " + flights[mode + 1].name)
        : "") +
      choice("home", "Main menu"),
    f.pb
      ? "New personal best"
      : f.ended === "lost"
        ? "Flight report"
        : "Mission complete",
    primary("restart", "Fly again"),
  );
}
async function reviewFlight() {
  if (screen !== "result") return;
  const box = el("advice");
  const button = document.querySelector<HTMLButtonElement>(
    '[data-cmd="debrief"]',
  );
  if (!box || !button || button.disabled) return;
  review?.abort();
  review = new AbortController();
  const signal = review.signal;
  button.disabled = true;
  box.hidden = false;
  box.textContent = "Reviewing flight…";
  const { trigger, localAI } = await debrief(flight, signal);
  if (signal.aborted || !box.isConnected) return;
  const label = document.createElement("small");
  label.textContent = localAI
    ? "NOVA · Chrome on-device AI"
    : "NOVA · Flight stats";
  box.replaceChildren(label, lineFor(trigger)!.dialogue);
  button.disabled = false;
  button.querySelector("small")!.textContent = "Replay tip";
  button.dataset.cmd = "listen-" + trigger;
  audio.radio.preview(trigger);
  box.scrollIntoView({ block: "nearest" });
}
function command(k: string) {
  if (k === "debrief") return void reviewFlight();
  if (k.startsWith("listen-")) return audio.radio.preview(k.slice(7));
  const n = Number(k.split("-")[1]);
  if (k === "back") {
    if (screen === "rack") return closeRack();
    if (screen === "flight") return pause();
    if (screen === "replay") return results();
    if (panel === "brief") return campaign();
    if (screen === "pause" && panel !== "pause") return pause();
    if (screen === "pause") k = "resume";
    else k = "home";
  }
  if (k === "home") {
    audio.resume();
    show("home");
    return;
  }
  if (k === "play") void launch(0);
  if (k === "difficulty") difficulty();
  if (k.startsWith("level-")) {
    data.difficulty = level(n);
    persist();
    show("home");
    return;
  }
  if (k === "campaign") campaign();
  if (k === "free")
    modal(
      "free",
      "Free flight",
      areas.map((s, i) => choice("zone-" + i, s)).join("") +
        "<p>Explore without a clock. Finish campaign missions to unlock special abilities here.</p>",
    );
  if (k === "arcade") briefing(5);
  if (k === "hangar") void launch(0, 0, true);
  if (k === "controls") help();
  if (k === "settings") settings();
  if (k === "upgrades") upgrades();
  if (k === "mute") {
    data.muted = !data.muted;
    audio.syncSettings();
    pilot();
    persist();
  }
  if (k === "fullscreen") {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }
  if (k.startsWith("mission-")) briefing(n);
  if (k.startsWith("start-")) void launch(n);
  if (k.startsWith("zone-")) void launch(4, n);
  if (k.startsWith("buy-") && data.upgrades[n] < 3) {
    const cost = 150 * (data.upgrades[n] + 1);
    if (data.credits >= cost) {
      data.credits -= cost;
      data.upgrades[n]++;
      persist();
      upgrades();
    }
  }
  if (k.startsWith("paint-") && n <= data.completed.length) {
    data.finish = n;
    persist();
    shopPanel();
  }
  if (k === "pause") pause();
  if (k === "resume") {
    const time = flight.time;
    show("flight");
    elapsed = time;
    audio.resume();
  }
  if (k === "restart") {
    audio.resume();
    void launch(mode, area);
  }
  if (
    screen === "rack" &&
    (k.startsWith("equip-") || k.startsWith("release-"))
  ) {
    closeRack();
    if (k.startsWith("equip-")) equip(n);
    else flight.action(n ? "flares" : "chaff");
    return;
  }
  if (k === "pilot" && (screen === "pause" || screen === "flight")) {
    const paused = screen === "pause";
    setCamera(togglePilot(view.cameraMode, outside), !paused);
    if (paused) command("resume");
    return;
  }
  if (screen !== "flight") return;
  const c = flight.combat;
  if (k === "arsenal") return arsenal();
  if (k === "loadout")
    equip(c.family === "Guns" ? 2 : c.family === "Missiles" ? laserIndex : 0);
  if (k === "shot-0") equip(c.active === 0 ? 1 : 0);
  if (k === "shot-1")
    equip(
      c.family === "Missiles" && c.active < laserIndex - 1 ? c.active + 1 : 2,
    );
  if (k === "shot-2") equip(laserIndex);
  if (["fire", "chaff", "flares"].includes(k)) {
    if (!c.ready) {
      toast("Available outside the hangar");
      return;
    }
    flight.action(k);
  }
  if (k === "camera") setCamera(cycleCamera(view.cameraMode));
  if (k === "cycle") {
    flight.cycle();
    toast(powers[flight.special]);
  }
  if (k === "cruise") {
    ctrl.cruise = !ctrl.cruise;
    toast(ctrl.cruise ? "Cruise active" : "Hover");
  }
  if (["special", "pulse", "echo"].includes(k)) flight.action(k);
}
document.addEventListener(
  "pointerdown",
  () => {
    if (screen !== "pause" && screen !== "rack") audio.start();
  },
  { capture: true },
);
document.addEventListener("click", (e) => {
  const k = (e.target as Element).closest<HTMLElement>("[data-cmd]")?.dataset
    .cmd;
  if (k) {
    if (
      screen === "flight" &&
      e instanceof PointerEvent &&
      e.pointerType === "touch" &&
      !e.isPrimary &&
      e.detail > 0
    )
      return;
    if (screen !== "pause" && screen !== "rack") audio.start();
    command(k);
  }
});
el("sheet").addEventListener("input", (e) => {
  const o = e.target as HTMLInputElement,
    k = o.dataset.key;
  if (!k) return;
  if (k === "camera") return setCamera(cameraMode(+o.value), false);
  Object.assign(data, { [k]: o.type === "checkbox" ? o.checked : +o.value });
  if (["voice", "radioVolume", "volume", "subs"].includes(k)) {
    audio.syncSettings();
    updateCheck();
  }
  ctrl.layout();
  persist();
});
function hud() {
  const f = flight,
    g = f.target,
    touch = el("hud").classList.contains("touch"),
    dist = f.distance;
  const set = (id: string, text: string) => {
    const o = el(id);
    if (o.textContent !== text) o.textContent = text;
  };
  set(
    "mission",
    flights[mode].name +
      "   /   " +
      (g
        ? fmt(f.index + f.retired + 1) +
          (mode === 5 ? "" : " • " + fmt(f.gates.length))
        : areas[area]),
  );
  const side = f.slalom === 1 ? "right" : "left";
  set(
    "objective",
    f.slalom
      ? "Bank " + side + " through the gap"
      : f.speedGate
        ? "Cross at " + f.speedGate + " km/h"
        : f.difficulty && f.hasSwarm
          ? f.shot
            ? "Pass through the ring"
            : "Survive the swarm"
          : g?.title || "Explore the frontier",
  );
  el("timer").classList.toggle("urgent", f.clock > 0 && f.clock < 16);
  el("progress").style.width = ((100 * f.index) / f.gates.length || 0) + "%";
  set(
    "timer",
    (f.clock > 0 ? "T− " : "") + clock(f.clock > 0 ? f.clock : f.time),
  );
  set(
    "score",
    Math.floor(f.score).toLocaleString() + "  ×" + f.combo.toFixed(1),
  );
  set("speed", String(Math.round(f.speed * 3.6)));
  set("alt", String(Math.round(f.y - ground(f.x, f.d, f.area))));
  set("hull", "HULL " + Math.max(0, f.health) + "%");
  el("hull").classList.toggle("critical", f.health <= 34);
  const pilotView = view.cameraMode === 2;
  const camera = el("cameraSwitch");
  if (camera.dataset.view !== String(view.cameraMode)) {
    camera.dataset.view = String(view.cameraMode);
    const label =
      "Camera · " +
      cameraLabels[view.cameraMode] +
      " · Switch to " +
      cameraLabels[cycleCamera(view.cameraMode)];
    camera.setAttribute("aria-label", label);
    camera.title = label;
    el("viewName").textContent = ["Chase", "Wide", "Pilot"][view.cameraMode];
  }
  el("hud").classList.toggle("firstPerson", pilotView);
  el("cockpit").hidden = !pilotView;
  const c = f.combat;
  const tip = el("guide");
  let hint = !f.launched
    ? touch
      ? "Drag up to launch or tap Cruise"
      : "Hold W to launch  ·  A / D to bank"
    : f.time < 7
      ? touch
        ? data.left
          ? "Swipe left side to look around"
          : "Swipe right side to look around"
        : pilotView
          ? "Move mouse to look  ·  P to exit cockpit"
          : "Space / Ctrl  ·  Altitude     P  ·  Pilot view"
      : mode === 0 && f.index === 1
        ? touch
          ? "Hold Burn for a speed burst"
          : "Hold Shift for Afterburn"
        : "";
  if (c.ready && c.target && f.index === 0 && c.kills === 0 && !c.holding)
    hint = touch ? "Hold Fire to clear drones" : "Hold left click or Z to fire";
  if (g?.kind === "B")
    hint = f.synced
      ? "Fly through amber"
      : f.ghost
        ? "Echo inbound  ·  Hold amber"
        : (touch ? "Tap Echo" : "Press E") +
          " now  ·  " +
          Math.max(0, 6 - (f.tick - f.ringTick) * step).toFixed(1) +
          "s";
  if (
    g &&
    ["barrier", "swarm", "storm", "turn", "slow"].includes(g.kind) &&
    dist < 175
  )
    hint = (touch ? "Tap " : "Q  ·  ") + powers[f.special];
  if (c.warning)
    hint = touch
      ? "Drone lock  ·  Chaff or Flares"
      : "Drone lock  ·  B Chaff / N Flares";
  if (f.phase) hint = "Ghost mode   /   " + f.phase.toFixed(1);
  if (f.tempest) hint = "Tempest   /   " + f.tempest.toFixed(1);
  if (f.slow) hint = "Chrono Shift   /   " + f.slow.toFixed(1);
  if (f.gravity) hint = "Gravity Break   /   " + f.gravity.toFixed(1);
  let urgent = false;
  if (f.speedGate) {
    hint = f.onSpeed
      ? "On speed  ·  Hold through ring"
      : (touch ? "Hold Burn" : "Hold Shift") + "  ·  " + f.speedGate + " km/h";
    urgent = !f.onSpeed && dist < 230;
  }
  const arrows =
    touch && ctrl.cruise && !!f.slalom && data.assist && !ctrl.held("stick");
  el("stick").classList.toggle("arrows", arrows);
  tip.classList.toggle("trim", !!f.slalom && data.assist);
  if (f.slalom) {
    const line = f.trim * f.slalom;
    const setLine = data.assist && Math.abs(line - 32) < f.apertureRadius - 3;
    const over = data.assist && line > 32 + f.apertureRadius - 3;
    tip.style.setProperty("--marker", 50 + f.trim * 0.9 + "%");
    tip.style.setProperty("--zone", 50 + f.slalom * 32 * 0.9 + "%");
    tip.style.setProperty("--width", (f.apertureRadius - 3) * 0.9 + "%");
    const instruction = touch
      ? (arrows ? "Hold " : "Steer ") + side
      : f.slalom === 1
        ? "D  ·  Right"
        : "A  ·  Left";
    hint = setLine
      ? "Line set  ·  Center stick"
      : (f.slalom < 0 ? "◀  " : "") + instruction + (f.slalom > 0 ? "  ▶" : "");
    if (setLine && (!touch || arrows)) hint = "On line  ·  Release turn";
    if (over) hint = f.slalom === 1 ? "◀  Ease left" : "Ease right  ▶";
    urgent = !setLine && dist < 240;
  }
  if (f.difficulty && f.hasSwarm && !f.shot && !c.warning && dist < 420)
    hint = touch
      ? "Swarm  ·  Fire in bursts"
      : "Swarm  ·  Fire in bursts with Z";
  tip.classList.toggle(
    "challenge",
    !!(f.slalom || f.speedGate || (f.difficulty && f.hasSwarm)),
  );
  tip.classList.toggle("urgent", urgent);
  tip.classList.toggle("warning", c.warning);
  set("guide", hint);
  tip.hidden = !hint;
  el("toast").hidden = elapsed > noticeEnd || noticeEnd === 0 || c.warning;
  if (pilotView) {
    instruments ??= new FlightGlass(el("glass") as HTMLCanvasElement);
    instruments.draw(
      f,
      view.cam,
      view.orbit,
      view.tilt,
      touch,
      el("toast").hidden,
    );
  }
  const target = el("target");
  target.hidden = !g;
  if (g) {
    const v = new Vector3(f.apertureX, g.y + 27, -g.d).project(view.cam);
    target.style.left = clamp((v.x + 1) * 50, 8, 92) + "%";
    // Reserve clearance below the prompt on short landscape displays.
    const portrait = innerHeight >= innerWidth;
    const floor =
      !pilotView || !hint
        ? 26
        : portrait
          ? Math.max(27, 18000 / innerHeight)
          : Math.max(29, 10500 / innerHeight);
    target.style.top =
      clamp((1 - v.y) * 50, floor, pilotView ? (portrait ? 53 : 59) : 78) + "%";
    set("target", v.z > 1 ? "Turn back" : Math.round(dist) + " m");
  }
  const aim = el("focus");
  aim.hidden = true;
  if (c.target?.hp) {
    const b = c.target,
      v = new Vector3(b.x, b.y, -b.d).project(view.cam);
    if (v.z < 1 && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.88) {
      aim.hidden = false;
      if (g) {
        const marker = new Vector3(f.apertureX, g.y + 27, -g.d).project(
          view.cam,
        );
        if (
          Math.abs(v.x - marker.x) * innerWidth < 120 &&
          Math.abs(v.y - marker.y) * innerHeight < 115
        )
          target.hidden = true;
      }
      aim.style.left = (1 + v.x) * 50 + "%";
      aim.style.top = (1 - v.y) * 50 + "%";
      el("focusLife").style.width = (b.hp / b.maxHp) * 100 + "%";
    }
  }
  el("hud").classList.toggle("locked", c.warning);
  el("hud").classList.toggle("firing", c.holding && !c.overheat);
  const rack = el("rack");
  const tint = "#" + c.color.toString(16).padStart(6, "0");
  if (rack.dataset.mode !== c.current.name) {
    rack.dataset.mode = c.current.name;
    el("hud").style.setProperty("--shot", tint);
    rack.setAttribute("aria-label", c.current.name + " · choose loadout");
  }
  rack.style.setProperty("--heat", Math.round(c.heat * 100) + "%");
  rack.classList.toggle("hot", c.overheat > 0 || c.heat > 0.73);
  set(
    "family",
    c.overheat > 0
      ? "Cooling " + c.overheat.toFixed(1) + "s"
      : c.heat > 0.05
        ? "Heat " + Math.round(c.heat * 100) + "%"
        : c.family + "  /  Loadout",
  );
  el("fire").classList.toggle("cooling", !!c.overheat);
  set("current", c.current.name);
  el("fire").hidden = !c.ready;
  for (const [i, name] of ["Chaff", "Flares"].entries()) {
    const btn = el(name.toLowerCase());
    btn.hidden = !c.ready;
    btn.classList.toggle("cooling", !!c.defense[i]);
    set(
      i ? "flareText" : "chaffText",
      c.defense[i] ? Math.ceil(c.defense[i]) + "s" : name,
    );
  }
  el("hud").classList.toggle("boost", f.boost > 0.5);
  el("hud").classList.toggle("hit", f.hit > 1.28);
  el("burn").hidden = !f.burnReady;
  el("echo").hidden = !f.echoReady;
  el("special").hidden = mode === 0 && !f.echoReady;
  el("change").hidden = !f.canCycle;
  el("cruise").classList.toggle("on", ctrl.cruise);
  set("cruise", ctrl.cruise ? "Hover" : "Cruise");
  const cd = f.special ? f.cool : f.pulseCool;
  set(
    "spec",
    cd
      ? cd.toFixed(1)
      : ["Pulse", "Ghost", "Storm", "Break", "Slow"][f.special],
  );
  set("echoText", f.echoCool ? Math.ceil(f.echoCool) + "s" : "Echo");
  el("echo").classList.toggle("cooling", !!f.echoCool);
  el("burn").style.setProperty("--fuel", Math.round(f.energy) + "%");
  set(
    "abilities",
    (f.burnReady ? "SHIFT  Burn " + Math.floor(f.energy) + "%     " : "") +
      (f.echoReady
        ? "E  Echo " +
          (f.echoCool ? f.echoCool.toFixed(1) : "") +
          "     Q  " +
          powers[f.special]
        : ""),
  );
  el("abilities").hidden = !f.burnReady;
}
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.15, (now - last) / 1000);
  last = now;
  if (screen === "pause") {
    const b = !!ctrl.gamepad()?.buttons[9]?.pressed;
    if (b && !ctrl.buttons[9]) command("resume");
    ctrl.buttons[9] = !!b;
  }
  if (screen === "flight") {
    const u = ctrl.read();
    acc += dt;
    while (acc >= step && screen === "flight") {
      acc -= step;
      flight.update(u);
    }
  }
  if (["flight", "shop", "replay"].includes(screen)) {
    elapsed += dt;
    view.draw(
      flight,
      dt,
      elapsed,
      screen === "shop",
      screen === "replay",
      el("hud").classList.contains("touch"),
    );
    if (screen === "flight") hud();
    if (screen === "replay" && elapsed > 6.7) results();
  }
  if (screen !== "pause" && screen !== "rack" && !document.hidden)
    audio.update(
      ["flight", "replay"].includes(screen) ? flight : undefined,
      screen === "flight" && view?.cameraMode === 2,
    );
  if (panel === "settings" && screen === "menu") updateCheck();
  requestAnimationFrame(frame);
}
window.addEventListener("blur", () => {
  if (screen === "flight") pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (screen === "flight") pause();
    else audio.pause();
  } else if (screen !== "pause" && screen !== "rack" && audio.c) audio.resume();
});
window.addEventListener("resize", () => {
  view?.resize();
  ctrl.resize();
});
decorate();
pilot();
requestAnimationFrame(frame);
setTimeout(
  () =>
    void load().catch(() => {
      loading = undefined;
    }),
  350,
);
