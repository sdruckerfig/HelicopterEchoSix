// Each channel is mono. The intercom preserves more consonants, while distant
// transmitters have a narrower passband and a little more receiver noise.
const channels = {
  NOVA: { low: 230, high: 4850, presence: 0.43, grain: 0.6 },
  "COMMANDER REYES": { low: 335, high: 3450, presence: 0.69, grain: 1.3 },
  JAX: { low: 280, high: 4110, presence: 0.53, grain: 0.85 },
  "THE CURATOR": { low: 260, high: 3280, presence: 0.5, grain: 1.1 },
};

// Second-order filter with two samples of history, local to one transmission.
function filter(rate: number, hz: number, mode: "high" | "low" | "band") {
  const w = 2 * Math.PI * Math.min(0.45, hz / rate);
  const cos = Math.cos(w),
    alpha = Math.sin(w) * Math.SQRT1_2;
  const scale = 1 / (1 + alpha);
  const a1 = -2 * cos * scale,
    a2 = (1 - alpha) * scale;
  const b0 =
    scale *
    (mode === "band" ? alpha : (1 + (mode === "high" ? cos : -cos)) / 2);
  const b1 = mode === "band" ? 0 : (mode === "high" ? -2 : 2) * b0;
  const b2 = mode === "band" ? -b0 : b0;
  let z1 = 0,
    z2 = 0;
  return (x: number) => {
    const y = x * b0 + z1;
    z1 = x * b1 - y * a1 + z2;
    z2 = x * b2 - y * a2;
    return y;
  };
}

/** Render once at decode time, with the receiver opening and closing in the
 * same buffer as the voice. Stopping the source cuts all three together. */
export function processRadio(
  samples: Float32Array,
  rate: number,
  character: string,
): Float32Array {
  if (!samples.length) return new Float32Array(0);
  const { low, high, presence, grain } = Object.hasOwn(channels, character)
    ? channels[character as keyof typeof channels]
    : channels.JAX;
  const highPass = filter(rate, low, "high");
  const focus = filter(rate, 1850, "band");
  const lowPass = filter(rate, high, "low");
  const speaker = filter(rate, high * 1.1, "low");
  const staticBand = filter(rate, 2100, "band");
  const at = (seconds: number) => Math.round(rate * seconds);
  const start = at(0.068),
    end = start + samples.length;
  const output = new Float32Array(end + at(0.152));
  const delay = character === "THE CURATOR" ? at(0.044) : 0;
  const attack = 1 / (rate * 0.008),
    release = 1 / (rate * 0.094);
  const open = at(0.006),
    close = end + at(0.021);
  const decay = Math.exp(-1 / (rate * 0.021));
  const noiseGain = (Math.sqrt(rate / 48000) * grain) / 2147483648;
  const drive = 3.05;
  const saturation = (1.6 + grain) * drive ** 2;
  let seed = samples.length | 1,
    energy = 0,
    burst = 0;

  for (let i = 0; i < output.length; i++) {
    const input = i >= start && i < end ? samples[i - start] : 0;
    const speech = highPass(input);
    const x = speech + presence * focus(speech);
    // Fast attack, slow recovery. Avoid pumping up silences between words.
    const square = x * x;
    energy += (square - energy) * (square > energy ? attack : release);
    // Energy controls the compressor. Instantaneous peaks round off softly.
    const saturated =
      (drive * x) / Math.sqrt(1 + 49 * energy + saturation * square);

    // A contact click and short burst of squelch, then a quieter carrier.
    const key = i === open ? 1 : i === close ? -1 : 0;
    burst = key ? (key > 0 ? 0.3 : 0.42) / Math.sqrt(grain) : burst * decay;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    const noise = staticBand(seed * noiseGain * (0.013 + burst));
    const voice = speaker(lowPass(saturated + noise + 0.56 * key));
    const echo = delay && i >= delay ? 0.14 * output[i - delay] : 0;
    output[i] = voice + echo;
  }
  for (let i = 0; i < open; i++) output[i] *= i / open;
  const fade = at(0.018);
  for (let i = 0; i < fade; i++) output[output.length - 1 - i] *= i / fade;
  return output;
}
