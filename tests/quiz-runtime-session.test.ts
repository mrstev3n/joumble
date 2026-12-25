import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { runtimeLoader, runtimeSnapshot } from "./quiz-runtime-fixture.ts";
class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
async function exercise(heartbeatError: ApiError, recoveryError?: ApiError) {
  const states: any[] = [],
    refs: any[] = [],
    effects: (() => (() => void) | void)[] = [];
  let stateIndex = 0,
    refIndex = 0;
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
    useEffect: (fn: any) => {
      effects.push(fn);
    },
  };
  const before = runtimeSnapshot();
  before.session.phase = "reveal";
  const after = runtimeSnapshot();
  after.session.phase = "results";
  after.session.phaseRevision++;
  after.session.revision++;
  let reads = 0,
    heartbeats = 0;
  const load = runtimeLoader({
    react: hooks,
    "/lib/client.ts": { ApiError },
    "/lib/quiz-client.ts": {
      quizSnapshot: async () => {
        reads++;
        if (reads === 1) return before;
        if (recoveryError) throw recoveryError;
        return after;
      },
      quizCommand: async (action: string) => {
        assert.equal(action, "heartbeat");
        heartbeats++;
        throw heartbeatError;
      },
    },
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  const document = Object.assign(new EventTarget(), { hidden: false });
  for (const [key, value] of Object.entries({
    navigator: { onLine: true },
    document,
    window: new EventTarget(),
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  let cleanup: (() => void) | void = undefined;
  try {
    const { useQuizSession } = load("src/lib/quiz-session.ts");
    const render = () => {
      stateIndex = 0;
      refIndex = 0;
      return useQuizSession("game", "organizer");
    };
    render();
    cleanup = effects[0]();
    await new Promise<void>((resolve) => setImmediate(resolve));
    return { state: render(), reads, heartbeats };
  } finally {
    cleanup?.();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
test("automatic heartbeat racing next recovers one fresh snapshot without a false user-command conflict", async () => {
  for (const code of ["conflict_revision", "conflict_driver"]) {
    const result = await exercise(new ApiError(code, 409));
    assert.equal(result.reads, 2);
    assert.equal(result.heartbeats, 1);
    assert.equal(result.state.data.session.phase, "results");
    assert.equal(result.state.presenceError, undefined);
    assert.equal(result.state.error, undefined);
  }
});
test("real presence permission failures remain visible and are not replayed", async () => {
  const forbidden = new ApiError("forbidden", 403);
  const result = await exercise(forbidden);
  assert.equal(result.reads, 1);
  assert.equal(result.heartbeats, 1);
  assert.equal(result.state.presenceError, forbidden);
});
test("failed recovery read exposes its real error and stale state", async () => {
  const forbidden = new ApiError("forbidden", 403);
  const result = await exercise(
    new ApiError("conflict_revision", 409),
    forbidden,
  );
  assert.equal(result.reads, 2);
  assert.equal(result.heartbeats, 1);
  assert.equal(result.state.error, forbidden);
  assert.equal(result.state.stale, true);
});
