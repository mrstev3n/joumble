import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { runtimeLoader, runtimeSnapshot } from "./quiz-runtime-fixture.ts";

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
function session(t: TestContext, role = "participant") {
  t.mock.timers.enable({
    apis: ["setTimeout", "setInterval", "Date"],
    now: Date.parse("2026-11-01T10:00:00Z"),
  });
  const states: any[] = [],
    refs: any[] = [],
    effects: (() => (() => void) | void)[] = [];
  let si = 0,
    ri = 0,
    reads = 0,
    presence = 0,
    closes = 0;
  let snapshot = runtimeSnapshot({ role: role as any });
  let callbacks: { connected(v: boolean): void; invalidate(n: number): void };
  const document = Object.assign(new EventTarget(), { hidden: false });
  const window = new EventTarget();
  const navigator = { onLine: true };
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({ document, window, navigator })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  const load = runtimeLoader({
    react: {
      ...React,
      useState: (initial: any) => {
        const i = si++;
        if (!(i in states))
          states[i] = typeof initial === "function" ? initial() : initial;
        return [
          states[i],
          (v: any) => {
            states[i] = typeof v === "function" ? v(states[i]) : v;
          },
        ];
      },
      useRef: (v: any) => (refs[ri++] ||= { current: v }),
      useEffect: (fn: any) => effects.push(fn),
      useCallback: (fn: any) => fn,
    },
    "/lib/client.ts": { ApiError: class extends Error {} },
    "/lib/quiz-client.ts": {
      quizSnapshot: async () => {
        reads++;
        return structuredClone(snapshot);
      },
      quizCommand: async () => {
        presence++;
      },
      quizPresence: async () => {
        presence++;
      },
    },
    "/lib/quiz-live-client.ts": {
      quizLiveEnabled: () => true,
      watchQuizSession: (_key: any, _role: any, cb: any) => {
        callbacks = cb;
        return () => closes++;
      },
    },
  });
  const { useQuizSession } = load("src/lib/quiz-session.ts");
  const render = () => {
    si = 0;
    ri = 0;
    return useQuizSession(
      "game",
      role,
      role === "projection" ? "lease" : undefined,
    );
  };
  render();
  const cleanups = [effects[0](), effects[1]()];
  t.after(() => {
    cleanups.forEach((c) => c?.());
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  return {
    render,
    document,
    window,
    navigator,
    counts: () => ({ reads, presence, closes }),
    get callbacks() {
      return callbacks!;
    },
    update: (value: typeof snapshot) => {
      snapshot = value;
    },
    tick: async (ms: number) => {
      t.mock.timers.tick(ms);
      await settle();
    },
  };
}
test("connected players recover every minute and refresh promptly on a phase notification", async (t) => {
  const h = session(t);
  await settle();
  h.callbacks.connected(true);
  await h.tick(59999);
  assert.equal(h.counts().reads, 1);
  await h.tick(1);
  assert.equal(h.counts().reads, 2);
  const next = runtimeSnapshot();
  next.session.revision++;
  h.update(next);
  h.callbacks.invalidate(next.session.revision);
  await h.tick(249);
  assert.equal(h.counts().reads, 2);
  await h.tick(1);
  assert.equal(h.counts().reads, 3);
});
test("hidden or offline player notifications do not create zero-delay timer loops", async (t) => {
  const h = session(t);
  await settle();
  h.callbacks.connected(true);
  h.document.hidden = true;
  const next = runtimeSnapshot();
  next.session.revision++;
  h.update(next);
  h.callbacks.invalidate(next.session.revision);
  await h.tick(60000);
  assert.equal(h.counts().reads, 1);
  h.document.hidden = false;
  h.navigator.onLine = false;
  h.callbacks.invalidate(next.session.revision);
  await h.tick(60000);
  assert.equal(h.counts().reads, 1);
  h.navigator.onLine = true;
  h.window.dispatchEvent(new Event("online"));
  await settle();
  assert.equal(h.counts().reads, 2);
});
test("connected staff retain three-second presence and a confirmed finish closes the channel", async (t) => {
  const h = session(t, "organizer");
  await settle();
  h.callbacks.connected(true);
  await h.tick(3000);
  assert.equal(h.counts().presence, 2);
  assert.equal(h.counts().reads, 2);
  const done = runtimeSnapshot();
  done.session.revision++;
  done.session.phase = "finished";
  h.update(done);
  h.callbacks.invalidate(done.session.revision);
  await h.tick(1000);
  assert.equal(h.counts().closes, 1);
  const count = h.counts();
  await h.tick(8 * 3600000);
  assert.deepEqual(h.counts(), count);
});
test("an archived optimized session never starts notifications or periodic reads", async (t) => {
  const h = session(t);
  await settle();
  h.callbacks.connected(true);
  const archived = runtimeSnapshot();
  archived.session.revision++;
  archived.session.archivedAt = "2026-11-01T10:00:01Z";
  h.update(archived);
  h.callbacks.invalidate(archived.session.revision);
  await h.tick(250);
  const count = h.counts();
  assert.equal(count.closes, 1);
  await h.tick(8 * 3600000);
  assert.deepEqual(h.counts(), count);
});
