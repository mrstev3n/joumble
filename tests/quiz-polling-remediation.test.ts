import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { runtimeLoader, runtimeSnapshot } from "./quiz-runtime-fixture.ts";
import type { QuizSnapshot } from "../shared/quiz.ts";

class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

function harness(
  ctx: TestContext,
  snapshot: () => Promise<QuizSnapshot>,
  role: QuizSnapshot["role"] = "organizer",
  heartbeat: () => Promise<void> = async () => {},
) {
  ctx.mock.timers.enable({
    apis: ["setTimeout", "setInterval", "Date"],
    now: Date.parse("2026-11-01T10:00:00Z"),
  });
  const states: any[] = [],
    refs: any[] = [],
    effects: (() => (() => void) | void)[] = [];
  let stateIndex = 0,
    refIndex = 0,
    reads = 0,
    heartbeats = 0,
    presences = 0;
  const hooks = {
    ...React,
    useState: (initial: any) => {
      const index = stateIndex++;
      if (!(index in states))
        states[index] = typeof initial === "function" ? initial() : initial;
      return [
        states[index],
        (value: any) => {
          states[index] =
            typeof value === "function" ? value(states[index]) : value;
        },
      ];
    },
    useRef: (initial: any) => (refs[refIndex++] ||= { current: initial }),
    useCallback: (fn: any) => fn,
    useEffect: (fn: any) => effects.push(fn),
  };
  const load = runtimeLoader({
    react: hooks,
    "/lib/client.ts": { ApiError },
    "/lib/quiz-client.ts": {
      quizSnapshot: async () => {
        reads++;
        return snapshot();
      },
      quizCommand: async () => {
        heartbeats++;
        await heartbeat();
      },
      quizPresence: async () => {
        presences++;
      },
    },
  });
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  const navigator = { onLine: true };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ window, document, navigator })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { useQuizSession } = load("src/lib/quiz-session.ts");
  const render = () => {
    stateIndex = 0;
    refIndex = 0;
    return useQuizSession(
      "game",
      role,
      role === "projection" ? "lease" : undefined,
    );
  };
  render();
  const cleanups = [effects[0](), effects[1]()];
  ctx.after(() => {
    cleanups.forEach((cleanup) => cleanup?.());
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  return {
    render,
    window,
    document,
    navigator,
    counts: () => ({ reads, heartbeats, presences }),
    tick: async (ms: number) => {
      ctx.mock.timers.tick(ms);
      await settle();
    },
  };
}

test("confirmed terminal sessions stop all automatic reads and presence, including wake events", async (ctx) => {
  for (const role of ["organizer", "projection", "participant"] as const) {
    await ctx.test(role, async (t) => {
      const finished = runtimeSnapshot();
      finished.session.phase = "finished";
      const h = harness(t, async () => finished, role);
      await settle();
      assert.deepEqual(h.counts(), { reads: 1, heartbeats: 0, presences: 0 });
      await h.tick(60000);
      h.document.hidden = true;
      h.document.dispatchEvent(new Event("visibilitychange"));
      h.window.dispatchEvent(new Event("online"));
      await settle();
      assert.deepEqual(h.counts(), { reads: 1, heartbeats: 0, presences: 0 });
      assert.equal(h.render().stale, false);
      assert.equal(h.render().data, finished);
      h.document.hidden = false;
      await h.render().refresh();
      assert.deepEqual(h.counts(), { reads: 2, heartbeats: 0, presences: 0 });
      await h.tick(60000);
      assert.equal(h.counts().reads, 2);
    });
  }
});

test("archived sessions stop automatic recovery even when their phase is not finished", async (ctx) => {
  const archived = runtimeSnapshot();
  archived.session.archivedAt = "2026-11-01T09:59:00Z";
  const h = harness(ctx, async () => archived);
  await settle();
  await h.tick(60000);
  assert.deepEqual(h.counts(), { reads: 1, heartbeats: 0, presences: 0 });
});

test("an active session stops as soon as the next server snapshot confirms its finish", async (ctx) => {
  let finished = false;
  const h = harness(ctx, async () => {
    const value = runtimeSnapshot();
    if (finished) {
      value.session.phase = "finished";
      value.session.revision++;
    }
    return value;
  });
  await settle();
  assert.equal(h.counts().heartbeats, 1);
  finished = true;
  await h.tick(1500);
  await h.tick(60000);
  assert.deepEqual(h.counts(), { reads: 2, heartbeats: 1, presences: 0 });
  assert.equal(h.render().data.session.phase, "finished");
});

test("outages back off from 3 seconds to 60 seconds without wake-event bypass", async (ctx) => {
  const unavailable = new ApiError("service_unavailable", 503);
  const h = harness(ctx, async () => {
    throw unavailable;
  });
  await settle();
  let reads = 1;
  for (const delay of [3000, 6000, 12000, 24000, 48000, 60000, 60000]) {
    await h.tick(delay - 1);
    h.window.dispatchEvent(new Event("online"));
    h.document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    assert.equal(h.counts().reads, reads);
    await h.tick(1);
    assert.equal(h.counts().reads, ++reads);
  }
  assert.equal(h.render().error, unavailable);
});

test("explicit refresh preserves the prior snapshot on failure and restores active cadence on success", async (ctx) => {
  const known = runtimeSnapshot();
  let available = true;
  const h = harness(ctx, async () => {
    if (!available) throw new ApiError("service_unavailable", 503);
    return known;
  });
  await settle();
  assert.equal(h.counts().heartbeats, 1);
  available = false;
  await h.tick(1500);
  assert.equal(h.render().data, known);
  assert.equal(h.render().stale, true);
  available = true;
  await h.render().refresh();
  assert.equal(h.counts().reads, 3);
  assert.equal(h.render().error, undefined);
  await h.tick(1500);
  assert.equal(h.counts().reads, 4);
  assert.equal(h.counts().heartbeats, 2);
});

test("presence failures also back off while retaining the successful snapshot", async (ctx) => {
  const known = runtimeSnapshot();
  const unavailable = new ApiError("service_unavailable", 503);
  const h = harness(
    ctx,
    async () => known,
    "organizer",
    async () => {
      throw unavailable;
    },
  );
  await settle();
  assert.equal(h.render().data, known);
  assert.equal(h.render().presenceError, unavailable);
  await h.tick(2999);
  assert.equal(h.counts().reads, 1);
  await h.tick(1);
  assert.equal(h.counts().reads, 2);
  assert.equal(h.counts().heartbeats, 2);
  await h.tick(5999);
  assert.equal(h.counts().reads, 2);
  await h.tick(1);
  assert.equal(h.counts().reads, 3);
});

test("active hidden driver keeps presence, while concurrent refreshes share one request", async (ctx) => {
  let release: ((value: QuizSnapshot) => void) | undefined;
  const h = harness(
    ctx,
    () => new Promise<QuizSnapshot>((resolve) => (release = resolve)),
  );
  const first = h.render().refresh();
  const second = h.render().refresh();
  assert.equal(first, second);
  assert.equal(h.counts().reads, 1);
  release!(runtimeSnapshot());
  await first;
  h.document.hidden = true;
  await h.tick(3000);
  assert.equal(h.counts().reads, 2);
  release!(runtimeSnapshot());
  await settle();
  assert.equal(h.counts().heartbeats, 2);
});

test("permanent identity errors stop automatic retries but allow explicit recovery", async (ctx) => {
  let authorized = false;
  const h = harness(ctx, async () => {
    if (!authorized) throw new ApiError("unauthenticated", 401);
    return runtimeSnapshot();
  });
  await settle();
  await h.tick(60000);
  assert.equal(h.counts().reads, 1);
  authorized = true;
  await h.render().refresh();
  await h.tick(1500);
  assert.equal(h.counts().reads, 3);
});
