import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { Radio, lineFor } from "../src/radio";
import { defaults } from "../src/sim";

function gate() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  return { wait, release };
}

function buffer(channels = 1, length = 2400, sampleRate = 24000) {
  const pcm = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    sampleRate,
    duration: length / sampleRate,
    numberOfChannels: channels,
    getChannelData: (i: number) => pcm[i],
  };
}

function setup(t: TestContext, voices = ["echo"]) {
  const data = defaults();
  const subtitle = { textContent: "", hidden: true } as HTMLElement;
  const versions = Object.fromEntries(
    voices.map((key) => [lineFor(key)!.filename, "v1"]),
  );
  const radio = new Radio(data, subtitle, versions);
  const download = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(""),
  );
  const decode = t.mock.fn(async () => buffer());
  const output = { gain: { value: 0 }, connect() {} };
  class Source {
    onended?: () => void;
    stopped = false;
    connect() {}
    disconnect() {}
    start() {
      started.push(this);
    }
    stop() {
      this.stopped = true;
    }
  }
  const started: Source[] = [];
  const ctx = {
    state: "running",
    createGain: () => output,
    createBuffer: buffer,
    createBufferSource: () => new Source(),
    decodeAudioData: decode,
  };
  const bind = () => radio.bind(ctx as unknown as AudioContext, {} as GainNode);
  function begin(trigger = "echo") {
    radio.event(trigger);
    radio.update(0);
  }
  return {
    data,
    subtitle,
    radio,
    download,
    decode,
    output,
    started,
    bind,
    begin,
  };
}

test("a warmed clip decoded while paused starts once on resume and can be replayed", async (t) => {
  const { radio, begin, bind, download, decode, started, subtitle } = setup(t, [
    "welcome",
  ]);
  const pending = gate();
  decode.mock.mockImplementationOnce(async () => {
    await pending.wait;
    return buffer();
  });
  bind();
  assert.equal(download.mock.callCount(), 1);
  begin("welcome");
  assert.equal(radio.status, "Tuning");
  assert.equal(radio.audible, false);
  assert.match(subtitle.textContent!, /NOVA.*Welcome/);
  radio.pause();
  pending.release();
  await settle();
  assert.equal(started.length, 0);
  radio.resume();
  radio.update(0);
  assert.equal(radio.status, "On air");
  assert.equal(radio.audible, true);
  const oldEnd = started[0].onended!;
  radio.preview("welcome");
  assert.ok(started[0].stopped);
  radio.update(0);
  await settle();
  radio.update(0);
  oldEnd();
  radio.update(0.1);
  assert.equal(radio.status, "On air");
  assert.equal(started.length, 2);
  assert.equal(decode.mock.callCount(), 1);
  started[1].onended!();
  radio.update(0);
  assert.equal(radio.status, "Off");
  assert.ok(subtitle.hidden);
});

test("muted transmissions keep timed captions without downloading or ducking", (t) => {
  const { radio, begin, bind, data, subtitle, download } = setup(t, [
    "welcome",
  ]);
  data.muted = true;
  bind();
  begin("welcome");
  radio.update(1);
  assert.equal(download.mock.callCount(), 0);
  assert.equal(radio.status, "Captions");
  assert.equal(subtitle.hidden, false);
  assert.equal(radio.audible, false);
  radio.update(6);
  assert.ok(subtitle.hidden);
});

test("volume, voice and subtitle changes during a pause apply before resume", async (t) => {
  const { bind, begin, data, radio, output, started, subtitle } = setup(t);
  bind();
  begin();
  await settle();
  radio.update(0);
  radio.pause();
  data.radioVolume = 0.25;
  data.voice = data.subs = false;
  radio.resume();
  assert.equal(output.gain.value, 0.25);
  assert.ok(subtitle.hidden && started[0].stopped);
  assert.equal(radio.audible, false);
});

test("reset and priority changes discard late fetch completions", async (t) => {
  const { bind, begin, radio, download, started } = setup(t, ["jax", "echo"]);
  const pending = gate();
  download.mock.mockImplementationOnce(async () => {
    await pending.wait;
    return new Response("");
  });
  bind();
  begin("jax");
  begin("echo");
  await settle();
  radio.update(0);
  assert.equal(radio.active?.trigger, "echo");
  assert.equal(started.length, 1);
  radio.reset();
  pending.release();
  await settle();
  radio.update(0);
  assert.ok(started[0].stopped);
  assert.equal(radio.status, "Off");
  assert.equal(started.length, 1);
});

test("failed fetch uses device speech and a later replay retries the clip", async (t) => {
  const { radio, begin, download, bind, started } = setup(t);
  const speak = t.mock.fn();
  const speech = { getVoices: () => [], speak, cancel() {} };
  class Utterance {
    constructor(public text: string) {}
  }
  for (const [key, value] of Object.entries({
    speechSynthesis: speech,
    SpeechSynthesisUtterance: Utterance,
  })) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  download.mock.mockImplementationOnce(async () => {
    throw new Error("offline");
  });
  bind();
  begin();
  await settle();
  radio.update(0);
  assert.equal(radio.status, "Device voice");
  assert.equal(speak.mock.callCount(), 1);
  radio.reset();
  begin();
  await settle();
  radio.update(0);
  assert.equal(started.length, 1);
  assert.equal(radio.status, "On air");
});

test("slow decode times out to captions and never starts a late voice", async (t) => {
  const { radio, begin, bind, decode, started } = setup(t);
  const pending = gate();
  decode.mock.mockImplementationOnce(async () => {
    await pending.wait;
    return buffer();
  });
  bind();
  begin();
  await settle();
  radio.update(2.1);
  assert.equal(radio.status, "Captions");
  pending.release();
  await settle();
  radio.update(0.5);
  assert.equal(started.length, 0);
  radio.update(5);
  assert.equal(radio.status, "Off");
});

test("Echo supersedes the recording prompt and retries cancel both", (t) => {
  const { data, radio, begin } = setup(t);
  data.voice = false;
  begin("recorded");
  begin("echo");
  assert.equal(radio.active?.trigger, "echo");
  radio.event("recorded");
  radio.event("retry");
  radio.update(0);
  assert.equal(radio.status, "Off");
});

test("train dialogue follows story order and mission end clears a full queue", (t) => {
  const { data, radio, begin } = setup(t);
  data.voice = false;
  const exchange = ["sync", "double", "quip", "curator"];
  begin("echo");
  for (const trigger of exchange) radio.event(trigger);
  for (const trigger of exchange) {
    radio.update(10);
    assert.equal(radio.active?.trigger, trigger);
  }
  for (const trigger of exchange) radio.event(trigger);
  begin("lost");
  assert.equal(radio.active?.trigger, "lost");
  radio.update(10);
  assert.equal(radio.status, "Off");
});
