import lines from "./dialogue.json";
import { Flight, Save, clamp, ground } from "./sim";
type Line = (typeof lines)[number];
declare const __RADIO_CLIPS__: string[];
const clips = new Set(__RADIO_CLIPS__);

// Some mobile browsers throw synchronously when the audio device is busy,
// others reject the promise. The next user gesture can resume playback.
function optionalAudio(action: () => void | Promise<void>) {
  try {
    const result = action();
    if (result) void result.catch(() => {});
  } catch {
    // Radio captions and flight simulation have an independent clock.
  }
}

// Bake the attack, vibration, air and debris layers into one mono buffer.
// A long tail or a second transient never costs another playback voice.
type Sweep = [
  startHz: number,
  endHz: number,
  level: number,
  seconds: number,
  offset?: number,
  noise?: number,
  attack?: number,
];
const cues: Record<string, Sweep[]> = {
  guns: [
    [6100, 1280, 0.51, 0.038, 0, 1, 0.0005],
    [232, 82, 0.39, 0.128, 0.001],
    [1380, 260, 0.42, 0.146, 0.003, 1],
    [3500, 840, 0.22, 0.047, 0.037, 0.78, 0.001],
    [480, 315, 0.086, 0.068, 0.044],
  ],
  cannon: [
    [5600, 890, 0.51, 0.083, 0, 1, 0.0006],
    [308, 120, 0.3, 0.091, 0.001],
    [132, 48, 0.56, 0.39, 0.004],
    [1250, 147, 0.63, 0.52, 0.007, 1, 0.012],
    [3400, 580, 0.23, 0.072, 0.068, 0.84],
    [257, 172, 0.12, 0.15, 0.076],
  ],
  rocket: [
    [3900, 660, 0.47, 0.072, 0, 0.93, 0.001],
    [194, 62, 0.38, 0.29, 0.002],
    [3300, 170, 0.56, 0.76, 0.011, 1, 0.058],
    [710, 175, 0.68, 0.85, 0.032, 1, 0.097],
    [564, 215, 0.065, 0.51, 0.055, 0, 0.091],
  ],
  chaff: [
    [5200, 1610, 0.36, 0.15, 0, 0.92],
    [4100, 800, 0.3, 0.2, 0.055, 0.93],
    [4700, 510, 0.27, 0.27, 0.12, 0.93],
  ],
  flares: [
    [392, 117, 0.19, 0.12],
    [4700, 740, 0.42, 0.38, 0, 1],
    [363, 145, 0.19, 0.12, 0.082],
    [3900, 520, 0.41, 0.58, 0.081, 1],
  ],
  lock: [
    [880, 880, 0.18, 0.1],
    [1320, 1320, 0.2, 0.17, 0.085],
  ],
  botHit: [
    [5800, 1360, 0.38, 0.066, 0, 1, 0.0005],
    [370, 162, 0.18, 0.099],
    [1614, 1567, 0.089, 0.148, 0.003],
    [2783, 2764, 0.052, 0.095, 0.005],
  ],
  botDown: [
    [5200, 380, 0.5, 0.143, 0, 1, 0.0005],
    [286, 77, 0.29, 0.148],
    [128, 38, 0.46, 0.62, 0.017],
    [1120, 96, 0.63, 0.78, 0.012, 1, 0.025],
    [3850, 780, 0.22, 0.15, 0.086, 0.95],
    [2890, 1870, 0.14, 0.17, 0.157, 0.69],
    [1327, 1212, 0.059, 0.22, 0.229],
  ],
  splash: [
    [205, 84, 0.15, 0.122],
    [1160, 385, 0.35, 0.29, 0, 1, 0.009],
    [5040, 1790, 0.135, 0.44, 0.026, 1, 0.059],
    [590, 818, 0.039, 0.065, 0.106],
  ],
  chip: [
    [3750, 940, 0.34, 0.054, 0, 1, 0.0006],
    [386, 186, 0.12, 0.095],
    [1000, 314, 0.32, 0.216, 0.012, 1],
    [2450, 569, 0.11, 0.106, 0.081, 0.85],
  ],
};
function renderCue(c: AudioContext, key: string) {
  const rate = 24000;
  if (key === "laser") {
    // Integer cycles keep the modulated beam seamless when held.
    const buffer = c.createBuffer(1, rate / 2, rate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const p = (2 * Math.PI * i) / samples.length;
      const pulse = 0.87 + 0.13 * Math.cos(13 * p);
      samples[i] =
        Math.sin(51 * p) * 0.13 +
        pulse *
          (Math.sin(102 * p + 1.25 * Math.sin(207 * p)) * 0.12 +
            Math.sin(310 * p + 0.75 * Math.sin(9 * p)) * 0.062 +
            Math.sin(931 * p + 2.5 * Math.sin(15 * p)) * 0.025);
    }
    return buffer;
  }
  const layers = cues[key];
  const length = Math.max(
    ...layers.map(([, , , dur, offset = 0]) => dur + offset),
  );
  const buffer = c.createBuffer(1, Math.ceil(rate * length), rate);
  const samples = buffer.getChannelData(0);
  for (const [
    hz,
    end,
    level,
    duration,
    offset = 0,
    noise = 0,
    attack = 0.003,
  ] of layers) {
    const start = Math.round(rate * offset);
    const count = Math.round(rate * duration);
    const bend = (end / hz) ** (1 / count);
    const rise = Math.max(1, Math.round(rate * attack));
    let phase = 0,
      freq = hz,
      hiss = 0;
    for (let i = 0; i < count; i++) {
      phase += (2 * Math.PI * freq) / rate;
      freq *= bend;
      if (noise)
        hiss += (Math.random() * 2 - 1 - hiss) * Math.min(1, (6 * freq) / rate);
      const env = i < rise ? i / rise : ((count - i) / (count - rise)) ** 2;
      samples[start + i] +=
        level * env * (Math.sin(phase) * (1 - noise) + hiss * noise);
    }
  }
  // Round off coincident transients before they enter the shared mix.
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    samples[i] = value / Math.sqrt(1 + value * value);
  }
  return buffer;
}
export class AudioDeck {
  c?: AudioContext;
  master!: GainNode;
  mix!: GainNode;
  noise!: AudioBuffer;
  delay!: GainNode;
  layers: GainNode[] = [];
  private effects = new Set<AudioScheduledSourceNode>();
  private buffers = new Map<string, AudioBuffer>();
  private cueFilter!: BiquadFilterNode;
  private lastImpact = new Map<string, number>();
  private beam?: {
    source: AudioBufferSourceNode;
    gain: GainNode;
    until: number;
  };
  private readonly cap = navigator.maxTouchPoints > 0 ? 7 : 9;
  private captionTime = 0;
  private lastFrame = 0;
  get voices() {
    return this.effects.size;
  }
  chop!: AudioBufferSourceNode;
  wash!: GainNode;
  rotor!: OscillatorNode;
  turbine!: OscillatorNode;
  private turbineGain!: GainNode;
  private gearbox!: OscillatorNode;
  private gearGain!: GainNode;
  private bladeFilter!: BiquadFilterNode;
  private windGain!: GainNode;
  fan!: GainNode;
  wind!: BiquadFilterNode;
  rain!: GainNode;
  queue: Line[] = [];
  speaking?: Line;
  until = 0;
  clip?: HTMLAudioElement;
  constructor(
    public data: Save,
    public subtitle: HTMLElement,
  ) {}
  start() {
    optionalAudio(() => {
      if (!window.AudioContext) return;
      if (!this.c || this.c.state === "closed") {
        this.layers = [];
        this.effects.clear();
        this.beam = undefined;
        this.c = undefined;
        const c = new AudioContext();
        try {
          this.build(c);
          this.c = c;
        } catch {
          return c.close();
        }
      }
      if (this.c.state !== "running") return this.c.resume();
    });
  }
  private build(c: AudioContext) {
    this.master = c.createGain();
    this.mix = c.createGain();
    this.lastImpact.clear();
    this.cueFilter = c.createBiquadFilter();
    this.cueFilter.type = "lowpass";
    this.cueFilter.frequency.value = 10200;
    this.cueFilter.Q.value = -3;
    this.cueFilter.connect(this.mix);
    this.master.gain.value = this.data.muted ? 0 : this.data.volume;
    const limiter = c.createDynamicsCompressor();
    this.mix.connect(this.master).connect(limiter).connect(c.destination);
    const delay = c.createDelay();
    delay.delayTime.value = 0.33;
    this.delay = c.createGain();
    this.delay.gain.value = 0.14;
    this.mix.connect(delay).connect(this.delay).connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    // Loop a shaped, four-blade pressure wave at audio rate, even on a 30 Hz screen.
    const thump = c.createBuffer(1, c.sampleRate, c.sampleRate),
      samples2 = thump.getChannelData(0);
    for (let i = 0; i < samples2.length; i++) {
      const phase = (i / samples2.length) * 16,
        beat = phase % 1;
      samples2[i] =
        Math.sin(beat * Math.PI) ** 2 *
        Math.exp(-beat * 3.7) *
        (Math.sin(beat * 18.85) +
          0.45 * Math.sin(beat * 31.416) +
          0.36 * samples[i]) *
        (Math.floor(phase) % 4 === 0 ? 1.6 : 1);
    }
    this.chop = c.createBufferSource();
    this.chop.buffer = thump;
    this.chop.loop = true;
    this.wash = c.createGain();
    this.wash.gain.value = 0;
    this.bladeFilter = c.createBiquadFilter();
    this.bladeFilter.frequency.value = 760;
    this.chop.connect(this.bladeFilter).connect(this.wash).connect(this.mix);
    this.chop.start();
    const loop = (freq: number, type: OscillatorType, vol: number) => {
      const o = c.createOscillator(),
        g = c.createGain();
      o.frequency.value = freq;
      o.type = type;
      g.gain.value = vol;
      o.connect(g).connect(this.mix);
      o.start();
      return [o, g] as const;
    };
    [this.rotor, this.fan] = loop(38, "triangle", 0);
    [this.turbine, this.turbineGain] = loop(310, "sine", 0);
    [this.gearbox, this.gearGain] = loop(77, "sine", 0);
    const air = (freq: number, v: number) => {
      const b = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain();
      b.buffer = this.noise;
      b.loop = true;
      f.frequency.value = freq;
      g.gain.value = v;
      b.connect(f).connect(g).connect(this.mix);
      b.start();
      return [f, g] as const;
    };
    [this.wind, this.windGain] = air(300, 0);
    [, this.rain] = air(7200, 0.018);
    Promise.all(
      ["horizon", "kinetic", "vesper"].map(async (name) =>
        c.decodeAudioData(
          await (await fetch("./audio/" + name + ".mp3")).arrayBuffer(),
        ),
      ),
    )
      .then((bufs) => {
        if (this.c !== c || c.state === "closed") return;
        const start = c.currentTime + 0.1;
        for (const buf of bufs) {
          const src = c.createBufferSource(),
            g = c.createGain();
          src.buffer = buf;
          src.loop = true;
          src.loopEnd = 32;
          g.gain.value = 0;
          this.layers.push(g);
          src.connect(g).connect(this.mix);
          src.start(start);
        }
      })
      .catch(() => {});
  }
  private track(src: AudioScheduledSourceNode) {
    this.effects.add(src);
    src.onended = () => {
      this.effects.delete(src);
      if (this.beam?.source === src) this.beam = undefined;
    };
  }
  private playCue(key: string) {
    const c = this.c;
    if (!c || c.state !== "running" || this.data.muted || !this.data.volume)
      return;
    const t = c.currentTime;
    if (key === "laser" && this.beam && this.beam.until > t) {
      // Refresh a single sustained beam. A missing release event cannot leave
      // the sound running beyond the last pulse.
      const { source, gain } = this.beam;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(1, t, 0.014);
      gain.gain.setTargetAtTime(0, t + 0.2, 0.023);
      this.beam.until = t + 0.34;
      source.stop(this.beam.until);
      return;
    }
    // A volley can land on one surface several times in a single frame.
    // Keep the impact distinct and leave room for the next player action.
    const surface = key === "chip" || key === "splash";
    const reserve = surface ? 2 : key === "guns" || key === "botHit" ? 1 : 0;
    if (this.voices >= this.cap - reserve) return;
    if (surface || key === "botHit" || key === "botDown") {
      const gap = surface ? 0.105 : 0.055;
      if (t - (this.lastImpact.get(key) ?? -1) < gap) return;
      this.lastImpact.set(key, t);
    }
    const src = c.createBufferSource();
    const buffer = this.buffers.get(key) ?? renderCue(c, key);
    this.buffers.set(key, buffer);
    src.buffer = buffer;
    if (key === "laser") {
      const gain = c.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(1, t, 0.014);
      gain.gain.setTargetAtTime(0, t + 0.2, 0.023);
      src.loop = true;
      src.connect(gain).connect(this.cueFilter);
      src.start();
      src.stop(t + 0.34);
      this.beam = { source: src, gain, until: t + 0.34 };
    } else {
      // Break up the repetition of a cached sample, keeping alerts in tune.
      if (key !== "lock")
        src.playbackRate.value = 0.946 + Math.random() * 0.108;
      src.connect(key === "lock" ? this.mix : this.cueFilter);
      src.start();
    }
    this.track(src);
  }
  tone(from: number, to: number, duration: number, vol = 0.2, noise = false) {
    const c = this.c;
    if (
      !c ||
      c.state !== "running" ||
      this.voices >= this.cap ||
      this.data.muted
    )
      return;
    optionalAudio(() => {
      const g = c.createGain(),
        f = c.createBiquadFilter(),
        src = noise ? c.createBufferSource() : c.createOscillator();
      if (src instanceof AudioBufferSourceNode) {
        src.buffer = this.noise;
        src.loop = true;
        f.type = "lowpass";
      } else {
        src.type = "sine";
        f.frequency.value = 6000;
      }
      const t = c.currentTime,
        param = src instanceof OscillatorNode ? src.frequency : f.frequency;
      param.setValueAtTime(from, t);
      param.exponentialRampToValueAtTime(to, t + duration);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.024);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      src.connect(f).connect(g).connect(this.mix);
      src.start();
      src.stop(t + duration);
      this.track(src);
    });
  }
  event(k: string) {
    if (k === "laser" || Object.prototype.hasOwnProperty.call(cues, k)) {
      optionalAudio(() => this.playCue(k));
      return;
    }
    const l = lines.find((o) => o.trigger === k);
    if (l) {
      if (this.speaking && l.priority > this.speaking.priority)
        this.stopVoice();
      if (this.queue.length < 4) this.queue.push(l);
    }
    if (k === "welcome") this.tone(45, 1050, 4, 0.16);
    if (k === "overheat") {
      this.tone(310, 155, 0.58, 0.22);
      this.tone(304, 152, 0.58, 0.16);
    }
    if (k === "bullseye" || k === "precision") {
      this.tone(660, 990, 0.34, 0.1);
      this.tone(880, k === "bullseye" ? 1760 : 1320, 0.5, 0.1);
    }
    if (k === "gate" || k === "secret") {
      this.tone(530, 1060, 0.36, 0.12);
      this.tone(1530, 250, 0.58, 0.29, true);
    }
    if (k === "near" || k === "skim" || k === "disperse") {
      this.tone(2100, 85, 0.79, 0.69, true);
      this.tone(326, 93, 0.59, 0.15);
    }
    if (k === "thunder" || k === "hit") {
      this.tone(490, 56, k === "hit" ? 0.84 : 3.1, 1.6, true);
      this.tone(79, 25, 1.5, 0.45);
    }
    if (k === "ignite" || k === "special") {
      this.tone(3200, 150, 0.28, 0.62, true);
      this.tone(55, 670, 1.45, 0.23);
      this.tone(180, 2700, 2, 1.4, true);
    }
    if (k === "echo" || k === "pulse") {
      this.tone(900, 66, 1.65, 0.43);
      this.tone(170, 840, 1.35);
      this.tone(347, 1670, 1.13, 0.18);
    }
    if (k === "lost" || k === "win" || k === "shutdown")
      this.tone(600, 48, 2, 0.18);
  }
  stopVoice() {
    optionalAudio(() => this.clip?.pause());
    if (this.speaking) optionalAudio(() => window.speechSynthesis?.cancel());
    this.speaking = undefined;
    this.clip = undefined;
    this.subtitle.hidden = true;
  }
  reset() {
    this.stopVoice();
    this.queue = [];
    for (const effect of this.effects) optionalAudio(() => effect.stop());
    this.effects.clear();
    this.lastImpact.clear();
    this.beam = undefined;
  }
  pause() {
    optionalAudio(() => this.clip?.pause());
    if (this.speaking) optionalAudio(() => window.speechSynthesis?.pause());
    optionalAudio(() => this.c?.suspend());
  }
  resume() {
    this.start();
    if (this.speaking) {
      optionalAudio(() => window.speechSynthesis?.resume());
      optionalAudio(() => this.clip?.play());
    }
  }
  speak(l: Line, t: number) {
    this.speaking = l;
    this.until = t + Math.max(2, l.dialogue.length * 0.055 + 0.59);
    this.subtitle.textContent = l.character + "   /   " + l.dialogue;
    this.subtitle.hidden = !this.data.subs;
    if (!this.data.voice || this.data.muted || !this.data.volume) return;
    const url = "./voices/" + l.filename;
    if (clips.has(l.filename)) {
      const clip = (this.clip = new Audio(url));
      clip.volume = this.data.volume;
      clip.onloadedmetadata = () => {
        if (this.clip === clip && Number.isFinite(clip.duration))
          this.until = t + clip.duration + 0.2;
      };
      optionalAudio(() => clip.play());
      return;
    }
    if (!window.speechSynthesis) return;
    const s = new SpeechSynthesisUtterance(l.dialogue),
      idx = ["NOVA", "COMMANDER REYES", "JAX", "THE CURATOR"].indexOf(
        l.character,
      );
    const pool = speechSynthesis
      .getVoices()
      .filter((v) => v.lang.startsWith("en") && v.localService);
    s.voice =
      pool.find((v) =>
        v.name.includes(["Samantha", "Daniel", "Eddy", "Reed"][idx]),
      ) ||
      pool[idx] ||
      null;
    s.lang = "en-US";
    s.rate = [1.05, 0.99, 1.1, 0.86][idx];
    s.pitch = [1.12, 0.86, 1, 0.61][idx];
    s.volume = this.data.volume;
    speechSynthesis.speak(s);
  }
  update(f: Flight | undefined, cockpit: boolean) {
    const now = performance.now() / 1000;
    this.captionTime += Math.min(0.2, now - this.lastFrame);
    this.lastFrame = now;
    const time = this.captionTime;
    if (
      this.speaking &&
      time >= this.until &&
      !this.clip?.duration &&
      !window.speechSynthesis?.speaking
    )
      this.stopVoice();
    if (this.clip?.ended || (this.speaking && time >= this.until + 1.8))
      this.stopVoice();
    if (!this.speaking && this.queue.length)
      optionalAudio(() => this.speak(this.queue.shift()!, time));
    const c = this.c;
    if (!c || c.state !== "running") return;
    const t = c.currentTime;
    const speed = f ? clamp(Math.hypot(f.vx, f.vz, f.vy) / 100) : 0,
      b = f?.boost || 0,
      rpm = f?.ended ? 0 : f?.rpm || 0,
      load = clamp(f?.load || 0, 0, 1.75),
      climb = clamp((f?.vy || 0) / 12, -1, 1),
      bank = Math.abs(f?.bank || 0),
      height = f ? f.y - ground(f.x, f.d, f.area) : Infinity,
      cushion = clamp((20 - height) / 18) * rpm * rpm,
      slap = clamp(0.76 * (load - 0.83) + 0.47 * bank - 0.24 * climb);
    const set = (p: AudioParam, v: number, d = 0.11) =>
      p.setTargetAtTime(v, t, d);
    set(this.master.gain, this.data.muted ? 0 : this.data.volume);
    set(this.mix.gain, this.speaking ? 0.29 : 0.86);
    // The glass softens sharp transients. Radio and alerts stay intelligible.
    set(this.cueFilter.frequency, cockpit ? 3850 : 10200, 0.055);
    if (this.beam && this.beam.until > t) {
      const { source, gain, until } = this.beam;
      const combat = f?.combat;
      if (
        !combat ||
        combat.family !== "Laser" ||
        combat.overheat ||
        (!combat.holding && !combat.flash)
      ) {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0, t, 0.012);
        source.stop(t + 0.06);
        this.beam = undefined;
      } else {
        set(source.playbackRate, 1 + 0.12 * combat.heat, 0.07);
        // Keep the loop continuous even when Chrono Shift stretches game time.
        if (combat.holding && until - t < 0.17) this.playCue("laser");
      }
    }
    // The rotor governor holds speed. Collective changes the blade load and
    // turbine pitch, while the 16-pulse loop follows the four blades at 390 RPM.
    const bladeHz = ((4 * 390) / 60) * rpm;
    set(this.chop.playbackRate, Math.max(0.05, bladeHz / 16));
    set(
      this.bladeFilter.frequency,
      (cockpit ? 370 : 630) + slap * 1200 + cushion * 340,
    );
    set(
      this.wash.gain,
      rpm *
        (cockpit ? 0.58 : 1.0) *
        (0.45 + 0.34 * load + 0.51 * slap + 0.29 * cushion),
    );
    set(this.rotor.frequency, Math.max(12, bladeHz * 2));
    set(
      this.fan.gain,
      rpm * (cockpit ? 0.13 : 0.19) * (0.48 + 0.42 * load + 0.26 * cushion),
    );
    set(this.gearbox.frequency, Math.max(20, bladeHz * 3.91));
    set(this.gearGain.gain, rpm * (0.014 + load * 0.016));
    set(
      this.turbine.frequency,
      100 + rpm * (300 + 90 * load + 38 * climb + speed * 96 + b * 212),
      0.17,
    );
    set(this.turbineGain.gain, rpm * (0.012 + load * 0.019 + b * 0.018));
    set(
      this.wind.frequency,
      210 + speed * 1670 + Math.abs(climb) * 240 + cushion * 480 + b * 820,
    );
    set(
      this.windGain.gain,
      (cockpit ? 0.58 : 1) *
        (0.035 + speed * 0.32 + cushion * 0.13 * load + b * 0.1),
    );
    set(this.rain.gain, f?.storm ? (cockpit ? 0.12 : 0.05) : 0.006);
    set(this.delay.gain, f?.area === 0 ? 0.21 : 0.05);
    this.layers.forEach((g, i) =>
      set(
        g.gain,
        this.data.music *
          [
            0.51,
            clamp(speed + 0.28 * b + (f?.clock ? 0.12 : 0)) * 0.65,
            f?.ended ? 0.5 : f?.showMachine ? 0.46 : 0.12 + speed * 0.24,
          ][i],
        0.44,
      ),
    );
  }
}
