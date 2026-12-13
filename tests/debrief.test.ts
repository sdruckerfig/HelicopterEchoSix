import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { debrief, debriefAvailability } from "../src/debrief";
import { defaults, Flight } from "../src/sim";
import dialogue from "../src/dialogue.json";

function run(fields: Partial<Flight> = {}) {
  return Object.assign(new Flight(defaults(), 0, 0, () => {}), {
    ended: "complete",
    rank: "Gold",
    time: 201,
    ...fields,
  });
}
const ask = (f: Flight) => debrief(f, new AbortController().signal);
function stub(t: TestContext, api: object, secure = true) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  const value = { isSecureContext: secure, LanguageModel: api };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return value;
}

test("offline coaching uses recorded tips supported by the actual run", async () => {
  const scenarios: [Partial<Flight>, string][] = [
    [{}, "tipClean"],
    [{ misses: 1, missedTurns: 1 }, "tipTurn"],
    [{ misses: 3, missedTurns: 1, missedSpeed: 2 }, "tipSpeed"],
    [{ ended: "lost", failure: "The train left the valley" }, "tipSpeed"],
    [{ retries: 2, echoRetries: 1 }, "tipEcho"],
    [{ retries: 2 }, "tipFocus"],
    [{ mode: 1, retries: 3, echoRetries: 2 }, "tipFocus"],
    [{ difficulty: 0, misses: 1, missedTurns: 1 }, "tipFocus"],
    [{ mode: 4, ended: "lost", strikes: 1, terrainHits: 1 }, "tipClearance"],
    [{ ended: "lost" }, "tipFocus"],
    [{ ended: "" }, "tipFocus"],
  ];
  for (const [fields, trigger] of scenarios) {
    assert.ok(
      dialogue.some(
        (line) => line.trigger === trigger && line.character === "NOVA",
      ),
    );
    assert.deepEqual(await ask(run(fields)), { trigger, localAI: false });
  }
});

test("no model is opened in insecure contexts or if installation is required", async (t) => {
  let checks = 0,
    starts = 0,
    state = "available";
  const api = {
    async availability() {
      checks++;
      return state;
    },
    async create() {
      starts++;
    },
  };
  const page = stub(t, api, false);
  assert.equal(await debriefAvailability(), false);
  assert.equal(checks, 0);
  page.isSecureContext = true;
  for (state of ["unavailable", "downloading", "downloadable"]) {
    assert.equal(await debriefAvailability(), false);
    assert.deepEqual(await ask(run()), { trigger: "tipClean", localAI: false });
  }
  assert.equal(starts, 0);
});

test("a stalled availability check times out without starting a late model", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let release!: (value: string) => void;
  let starts = 0;
  stub(t, {
    availability: () =>
      new Promise<string>((resolve) => {
        release = resolve;
      }),
    create: () => {
      starts++;
    },
  });
  const result = ask(run({ retries: 1, echoRetries: 1 }));
  t.mock.timers.tick(10001);
  assert.deepEqual(await result, { trigger: "tipEcho", localAI: false });
  release("available");
  await new Promise((r) => setImmediate(r));
  assert.equal(starts, 0);
});

test("an installed model gets only eligible choices and a small flight summary", async (t) => {
  const seen: string[] = [];
  let released = 0;
  let response = '{"tip":"tipClearance"}';
  stub(t, {
    async availability() {
      return "available";
    },
    async create() {
      return {
        async prompt(text: string, constraints: object) {
          seen.push(text, JSON.stringify(constraints));
          return response;
        },
        destroy() {
          released++;
        },
      };
    },
  });
  const f = run({ missedTurns: 3, strikes: 4, terrainHits: 1, misses: 3 });
  assert.equal(await debriefAvailability(), true);
  assert.deepEqual(await ask(f), { trigger: "tipClearance", localAI: true });
  assert.match(seen[0], /"missedTurns":3/);
  assert.doesNotMatch(seen[0], /"path"|"data"/);
  assert.match(seen[1], /"enum":\["tipTurn","tipClearance","tipFocus"\]/);
  for (response of [
    '{"tip":"tipClean"}',
    '{"tip":"unexpected"}',
    "unstructured",
  ]) {
    assert.deepEqual(await ask(f), { trigger: "tipTurn", localAI: false });
  }
  assert.equal(released, 4);
});

test("leaving results cancels inference and releases late sessions", async (t) => {
  const page = stub(t, {});
  for (const late of [true, false]) {
    const owner = new AbortController();
    let opened!: () => void;
    const ready = new Promise<void>((resolve) => {
      opened = resolve;
    });
    let prompts = 0,
      released = 0;
    page.LanguageModel = {
      async availability() {
        return "available";
      },
      async create() {
        if (late) {
          opened();
          await new Promise((r) => setImmediate(r));
        }
        return {
          prompt() {
            prompts++;
            opened();
            return new Promise(() => {});
          },
          destroy() {
            released++;
          },
        };
      },
    };
    const choice = debrief(run(), owner.signal);
    await ready;
    owner.abort();
    assert.equal((await choice).localAI, false);
    await new Promise((r) => setImmediate(r));
    assert.equal(prompts, late ? 0 : 1);
    assert.equal(released, 1);
  }
});
