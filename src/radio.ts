import lines from "./dialogue.json";
import { processRadio } from "./radio-dsp";
import type { Save } from "./sim";

export type Line = (typeof lines)[number];
export const lineFor = (trigger: string) =>
  lines.find((l) => l.trigger === trigger);
type Transmission = {
  line: Line;
  remaining: number;
  ready?: AudioBuffer | null;
  source?: AudioBufferSourceNode;
  speech?: SpeechSynthesisUtterance;
};
type RadioOutput = "Tuning" | "On air" | "Device voice" | "Captions" | "Off";

function deviceVoice(line: Line, volume: number) {
  const voice = new SpeechSynthesisUtterance(line.dialogue);
  const [accent, name, rate, pitch] = (
    {
      NOVA: ["en-GB", /serena|samantha|susan|sonia/i, 1, 1.04],
      "COMMANDER REYES": ["en-US", /aaron|alex|david|guy/i, 1, 0.94],
      JAX: ["en-US", /evan|eddy|mark/i, 1.06, 1.03],
      "THE CURATOR": ["en-GB", /daniel|oliver|arthur/i, 0.91, 0.9],
    } as const
  )[line.character as "NOVA" | "COMMANDER REYES" | "JAX" | "THE CURATOR"];
  const voices = speechSynthesis
    .getVoices()
    .filter((v) => v.localService && /^en/i.test(v.lang));
  voice.voice =
    voices.find((v) => name.test(v.name)) ??
    voices.find((v) => v.lang === accent) ??
    voices[0] ??
    null;
  voice.lang = voice.voice?.lang ?? accent;
  voice.rate = rate;
  voice.pitch = pitch;
  voice.volume = volume;
  return voice;
}

// The radio feeds the master directly, so the engine, music and canyon delay
// can recede under a transmission without feeding an echo back into it.
export class Radio {
  private queue: Line[] = [];
  private current?: Transmission;
  private ctx?: AudioContext;
  private output?: GainNode;
  private cache = new Map<string, Promise<AudioBuffer | null>>();

  constructor(
    private data: Save,
    private subtitle: HTMLElement,
    private versions: Record<string, string>,
  ) {}

  get active() {
    return this.current?.line;
  }
  get status(): RadioOutput {
    const p = this.current;
    return !p
      ? "Off"
      : p.source
        ? "On air"
        : p.speech
          ? "Device voice"
          : p.ready === undefined
            ? "Tuning"
            : "Captions";
  }
  get audible() {
    return !!(this.current?.source || this.current?.speech);
  }

  bind(ctx: AudioContext, master: GainNode) {
    if (this.ctx) this.reset();
    this.cache.clear();
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = this.data.radioVolume;
    this.output.connect(master);
    // Start the first messages alongside the scene, never block takeoff.
    if (this.enabled) this.warm("welcome", "clear");
  }

  private get enabled() {
    return (
      this.data.voice &&
      !this.data.muted &&
      this.data.volume > 0 &&
      this.data.radioVolume > 0
    );
  }

  private async decode(ctx: AudioContext, line: Line, hash: string) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch("./voices/" + line.filename + "?v=" + hash, {
        signal: controller.signal,
      });
      if (!response.ok) return null;
      const dry = await ctx.decodeAudioData(await response.arrayBuffer());
      if (this.ctx !== ctx || ctx.state === "closed") return null;
      const pcm = dry.getChannelData(0);
      // Imported stereo recordings need both channels in the headset.
      if (dry.numberOfChannels > 1) {
        const right = dry.getChannelData(1);
        for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i] + right[i]) / 2;
      }
      const samples = processRadio(pcm, dry.sampleRate, line.character);
      const buffer = ctx.createBuffer(1, samples.length, dry.sampleRate);
      buffer.getChannelData(0).set(samples);
      return buffer;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private load(line: Line) {
    const ctx = this.ctx,
      version = this.versions[line.filename];
    if (!ctx || !version) return Promise.resolve(null);
    const cached = this.cache.get(line.filename);
    if (cached) return cached;
    const clip = this.decode(ctx, line, version);
    if (this.cache.size >= 8)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(line.filename, clip);
    void clip.then((buf) => {
      if (!buf && this.cache.get(line.filename) === clip)
        this.cache.delete(line.filename);
    });
    return clip;
  }

  private warm(...triggers: string[]) {
    for (const trigger of triggers) void this.load(lineFor(trigger)!);
  }

  event(trigger: string) {
    if (trigger === "retry") {
      this.queue = this.queue.filter(
        (l) => !["recorded", "echo"].includes(l.trigger),
      );
      if (["recorded", "echo"].includes(this.active?.trigger ?? ""))
        this.stop();
      return;
    }
    const line = lineFor(trigger);
    if (!line) return;
    if (trigger === "win" || trigger === "lost" || trigger === "sync")
      this.reset();
    if (trigger === "echo") {
      this.queue = this.queue.filter((l) => l.trigger !== "recorded");
      if (this.active?.trigger === "recorded") this.stop();
    }
    if (this.active && line.priority > this.active.priority) this.stop();
    // The train exchange is a scripted conversation. Preserve its order.
    if (!this.queue.includes(line) && this.queue.length < 4)
      this.queue.push(line);
    if (this.enabled) {
      void this.load(line);
      if (trigger === "train") this.warm("recorded", "echo");
    }
  }

  preview(trigger: string) {
    this.reset();
    this.event(trigger);
  }

  private begin(line: Line) {
    const p: Transmission = { line, remaining: 2 };
    this.current = p;
    this.subtitle.textContent = line.character + "   /   " + line.dialogue;
    this.subtitle.hidden = !this.data.subs;
    if (!this.enabled) {
      this.captionsOnly(p);
      return;
    }
    // Only the animation loop starts playback. A decode can finish while
    // paused or after a restart of the very same line.
    void this.load(line).then((buf) => {
      if (this.current !== p || p.ready !== undefined) return;
      if (buf) p.ready = buf;
      else p.remaining = 0; // Try the device voice on the next active frame.
    });
  }

  private captionsOnly(p: Transmission) {
    p.ready = null;
    p.remaining = Math.max(2, p.line.dialogue.length * 0.055 + 0.59);
  }

  private play(p: Transmission) {
    const buffer = p.ready,
      ctx = this.ctx;
    this.captionsOnly(p);
    if (!this.enabled) return;
    if (buffer && ctx && this.output && ctx.state !== "closed") {
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(this.output);
        src.onended = () => {
          if (this.current === p) p.remaining = 0;
        };
        src.start();
        p.source = src;
        p.remaining = buffer.duration + 0.5;
        return;
      } catch {
        /* The OS may have interrupted the audio device. */
      }
    }
    try {
      const speech = deviceVoice(
        p.line,
        this.data.volume * this.data.radioVolume,
      );
      speech.onend = () => {
        if (this.current === p) p.remaining = 0;
      };
      speech.onerror = () => {
        if (this.current === p) p.speech = undefined;
      };
      p.speech = speech;
      p.remaining += 1.6;
      speechSynthesis.speak(speech);
    } catch {
      p.speech = undefined;
    }
  }

  private stopSound(p: Transmission) {
    const src = p.source;
    if (src) {
      src.onended = null;
      src.disconnect();
      src.stop();
      p.source = undefined;
    }
    if (p.speech) {
      p.speech.onend = p.speech.onerror = null;
      p.speech = undefined;
      speechSynthesis.cancel();
    }
  }
  private stop() {
    const p = this.current;
    this.current = undefined;
    this.subtitle.hidden = true;
    if (p) this.stopSound(p);
  }
  reset() {
    this.queue = [];
    this.stop();
  }
  pause() {
    if (this.current?.speech) speechSynthesis.pause();
  }
  resume() {
    this.syncSettings();
    if (this.current?.speech) speechSynthesis.resume();
  }
  syncSettings() {
    if (this.output) this.output.gain.value = this.data.radioVolume;
    const p = this.current;
    if (!p) return;
    this.subtitle.hidden = !this.data.subs;
    if (!this.enabled) {
      if (p.ready !== null) this.captionsOnly(p);
      this.stopSound(p);
    }
  }

  update(dt: number) {
    const p = this.current;
    if (p) {
      p.remaining -= dt;
      if (p.ready !== null && (p.ready || p.remaining <= 0)) this.play(p);
      else if (p.remaining <= 0) this.stop();
    }
    if (!this.current && this.queue.length) this.begin(this.queue.shift()!);
  }
}
