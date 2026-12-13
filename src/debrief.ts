import type { Flight } from "./sim";

// Chrome's Prompt API is optional. Only a resident English text model qualifies.
const english = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};
type Model = {
  availability(options: typeof english): Promise<string>;
  create(options: typeof english & { signal: AbortSignal }): Promise<{
    prompt(
      text: string,
      options: { signal: AbortSignal; responseConstraint: object },
    ): Promise<string>;
    destroy(): void;
  }>;
};
async function installed() {
  if (typeof window === "undefined" || !window.isSecureContext) return;
  const api = (window as Window & { LanguageModel?: Model }).LanguageModel;
  if (api && (await api.availability(english)) === "available") return api;
}

// Availability has no signal, and older implementations may ignore abort.
// Bound the wait even then and release sessions that finish opening late.
async function bounded<T>(
  parent: AbortSignal | undefined,
  fallback: T,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (parent?.aborted) return fallback;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  // An installed model may still need to be loaded into memory on first use.
  const timer = setTimeout(cancel, 10000);
  parent?.addEventListener("abort", cancel, { once: true });
  const stopped = new Promise<T>((resolve) =>
    controller.signal.addEventListener("abort", () => resolve(fallback), {
      once: true,
    }),
  );
  try {
    return await Promise.race([stopped, run(controller.signal)]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
    cancel();
  }
}

export function debriefAvailability() {
  return bounded(undefined, false, async () => !!(await installed()));
}

const advice = {
  tipTurn: "start a turn early and center in the green opening",
  tipSpeed: "gain time with Afterburn on straights",
  tipEcho: "synchronize the blue and amber relays",
  tipClearance: "leave more room above terrain",
  tipClean: "tighten a clean run to beat its time",
  tipFocus: "make smooth corrections toward the next gate",
};
type Tip = keyof typeof advice;

export async function debrief(f: Flight, signal: AbortSignal) {
  const completed = f.ended === "complete";
  const perfect = completed && !f.strikes && !f.misses && !f.retries;
  const deadline = [
    "The train left the valley",
    "The pass collapsed",
    "Time expired",
  ].includes(f.failure);
  const counts: Record<Tip, number> = {
    tipTurn: f.difficulty ? f.missedTurns : 0,
    tipSpeed: (f.difficulty ? f.missedSpeed : 0) + Number(deadline),
    tipEcho: f.mode === 0 ? f.echoRetries : 0,
    tipClearance: f.terrainHits,
    tipClean: Number(perfect),
    tipFocus: 0,
  };
  const allowed = (Object.keys(advice) as Tip[])
    .filter((key) => counts[key] > 0 || key === "tipFocus")
    .sort((a, b) => counts[b] - counts[a]);
  const fallback = { trigger: allowed[0], localAI: false };
  if (allowed.length === 1 || !f.ended || f.mode === 4) return fallback;
  const report = {
    completed,
    failure: f.failure,
    rank: f.rank,
    seconds: Math.round(f.time),
    gates: f.index + f.retired,
    misses: f.misses,
    retries: f.retries,
    hits: f.strikes,
    previousBestSeconds: f.best && Math.round(f.best.time),
    missedTurns: counts.tipTurn,
    missedSpeed: f.missedSpeed,
    relayRetries: counts.tipEcho,
    terrainHits: counts.tipClearance,
  };
  return bounded(signal, fallback, async (request) => {
    const model = await installed();
    if (!model || request.aborted) return fallback;
    const session = await model.create({ ...english, signal: request });
    const close = () => {
      try {
        session.destroy();
      } catch {
        // The browser may already have reclaimed the model during cancellation.
      }
    };
    if (request.aborted) {
      close();
      return fallback;
    }
    request.addEventListener("abort", close, { once: true });
    const answer = await session.prompt(
      "Pick one useful coaching tip for the next run in a helicopter game. " +
        "Prioritize the cause of failure or recurring mistakes, then time improvement. " +
        JSON.stringify(report) +
        "\n" +
        allowed.map((key) => key + " = " + advice[key]).join("\n"),
      {
        signal: request,
        responseConstraint: {
          type: "object",
          properties: { tip: { type: "string", enum: allowed } },
          required: ["tip"],
          additionalProperties: false,
        },
      },
    );
    // The model can only pick an eligible recording. Never display generated text.
    const tip = JSON.parse(answer)?.tip;
    return allowed.includes(tip)
      ? { trigger: tip as Tip, localAI: true }
      : fallback;
  });
}
