import assert from "node:assert/strict";
import { test } from "node:test";
import { processRadio } from "../src/radio-dsp";

const speakers = ["NOVA", "COMMANDER REYES", "JAX", "THE CURATOR"];

function rms(buffer: Float32Array, rate: number, start: number, end: number) {
  const frame = buffer.subarray(
    Math.round(start * rate),
    Math.round(end * rate),
  );
  return Math.sqrt(frame.reduce((sum, x) => sum + x * x, 0) / frame.length);
}

function tone(rate: number, hz: number, amplitude = 0.1) {
  return Float32Array.from(
    { length: rate / 2 },
    (_, i) => amplitude * Math.sin((2 * Math.PI * i * hz) / rate),
  );
}

test("radio squelches briefly at both ends and fades to silence", () => {
  const rate = 44100;
  for (const speaker of speakers) {
    const silent = new Float32Array(rate / 2);
    const clip = processRadio(silent, rate, speaker);
    assert.ok(Math.abs((clip.length - silent.length) / rate - 0.22) < 1 / rate);
    const carrier = rms(clip, rate, 0.16, 0.45);
    const opening = rms(clip, rate, 0, 0.035);
    const closing = rms(clip, rate, 0.58, 0.62);
    assert.ok(carrier > 0.0005 && carrier < 0.005);
    assert.ok(opening > carrier * 7 && opening < 0.06);
    assert.ok(closing > carrier * 7 && closing < 0.06);
    assert.ok(clip[0] === 0 && clip[clip.length - 1] === 0);
  }
});

test("speech band stays prominent at studio and device sample rates", () => {
  for (const rate of [24000, 44100, 48000]) {
    const level = (hz: number, speaker: string) =>
      rms(processRadio(tone(rate, hz), rate, speaker), rate, 0.2, 0.5);
    for (const speaker of speakers) {
      const mid = level(1300, speaker);
      assert.ok(mid > 0.15 && mid < 0.26);
      assert.ok(level(65, speaker) < mid / 7);
      assert.ok(level(8800, speaker) < mid / 8);
    }
    assert.ok(level(4500, "NOVA") > 1.6 * level(4500, "COMMANDER REYES"));
  }
});

test("transmissions preserve headroom under load and do not affect later calls", () => {
  const rate = 48000;
  const voice = tone(rate, 900);
  const original = voice.slice();
  const first = processRadio(voice, rate, "JAX");
  const loud = processRadio(tone(rate, 900, 1), rate, "JAX");
  assert.ok(loud.every((x) => Math.abs(x) < 0.95));
  const ratio = rms(loud, rate, 0.2, 0.5) / rms(first, rate, 0.2, 0.5);
  assert.ok(ratio > 1 && ratio < 3);
  assert.deepEqual(voice, original);
  assert.deepEqual(processRadio(voice, rate, "JAX"), first);
  assert.equal(processRadio(new Float32Array(0), rate, "JAX").length, 0);
});
