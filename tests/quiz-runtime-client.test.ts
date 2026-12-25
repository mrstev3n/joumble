import { test } from "node:test";
import assert from "node:assert/strict";
import { runtimeLoader } from "./quiz-runtime-fixture.ts";
import {
  isProjectionMessage,
  projectionReady,
  projectionLease,
} from "../src/features/quiz-control/pair-projection.ts";
class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
test("quiz client preserves operation UUID and frozen body across transport retry", async () => {
  const calls: { path: string; options: RequestInit; actor: string }[] = [];
  const payload = { code: "QUIZ1234", name: "Synthetic" };
  const load = runtimeLoader({
    "/lib/client.ts": {
      ApiError,
      api: async (path: string, options: RequestInit, actor: string) => {
        calls.push({ path, options, actor });
        if (calls.length === 1) {
          payload.name = "Changed";
          throw new TypeError("offline");
        }
        return { sessionId: "game" };
      },
    },
  });
  const { quizCommand, createQuizCommand } = load("src/lib/quiz-client.ts");
  await quizCommand("join", payload, "participant", "fixed-id");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.body, calls[1].options.body);
  assert.equal(JSON.parse(calls[1].options.body as string).name, "Synthetic");
  assert.equal(
    (calls[1].options.headers as Record<string, string>)["Idempotency-Key"],
    "fixed-id",
  );
  assert.equal(calls[1].actor, "participant");
  calls.length = 0;
  const op = createQuizCommand(
    "join",
    { name: "Frozen" },
    "participant",
    "explicit-id",
  );
  await assert.rejects(op.send());
  await op.send();
  assert.equal(
    (calls[1].options.headers as Record<string, string>)["Idempotency-Key"],
    "explicit-id",
  );
});
test("quiz client never replays structured business rejection", async () => {
  let calls = 0;
  const load = runtimeLoader({
    "/lib/client.ts": {
      ApiError,
      api: async () => {
        calls++;
        throw new ApiError("conflict_answer", 409);
      },
    },
  });
  await assert.rejects(
    load("src/lib/quiz-client.ts").quizCommand("answer", {}),
  );
  assert.equal(calls, 1);
});
test("quiz public snapshot and paired presence send no bearer and never put lease in URL", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const load = runtimeLoader({ "/lib/client.ts": { ApiError } });
    const client = load("src/lib/quiz-client.ts");
    await client.quizSnapshot("game code", "projection");
    await client.quizPresence("game code", "synthetic-lease");
    assert.equal(calls[0].url, "/api/v1/quiz/projection/game%20code");
    assert.ok(!new Headers(calls[0].init.headers).has("Authorization"));
    assert.deepEqual(JSON.parse(calls[1].init.body as string), {
      lease: "synthetic-lease",
    });
    assert.ok(!calls[1].url.includes("synthetic-lease"));
  } finally {
    globalThis.fetch = previous;
  }
});
test("quiz media uses protected blob fetch, session scope and type validation", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: {
        "Content-Type": calls.length === 1 ? "image/png" : "text/html",
      },
    });
  }) as typeof fetch;
  try {
    const load = runtimeLoader({
      "/lib/client.ts": { ApiError, token: async () => "synthetic-token" },
    });
    const { quizMediaBlob } = load("src/lib/quiz-client.ts");
    const blob = await quizMediaBlob(
      { id: "media", version: 2 },
      { sessionKey: "game", audience: "session" },
      "participant",
    );
    assert.equal(blob.type, "image/png");
    // Images are versioned and immutable: the browser cache keeps them.
    assert.equal(calls[0].init.cache, undefined);
    assert.equal(
      new Headers(calls[0].init.headers).get("Authorization"),
      "Bearer synthetic-token",
    );
    assert.match(calls[0].url, /sessionKey=game&audience=session/);
    // The same version is served from memory; another one is fetched and checked.
    assert.equal(await quizMediaBlob({ id: "media", version: 2 }), blob);
    await assert.rejects(quizMediaBlob({ id: "media", version: 3 }));
    // A refused image is not kept: the next attempt asks the server again.
    await assert.rejects(quizMediaBlob({ id: "media", version: 3 }));
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = previous;
  }
});
test("projection handshake rejects wrong origin, source, session or event type", () => {
  const source = {} as Window;
  const valid = {
    origin: "http://localhost",
    source,
    data: { type: projectionReady, sessionId: "game" },
  };
  assert.ok(
    isProjectionMessage(
      valid,
      source,
      "http://localhost",
      "game",
      projectionReady,
    ),
  );
  for (const event of [
    { ...valid, origin: "http://attacker.invalid" },
    { ...valid, source: {} as Window },
    { ...valid, data: { ...valid.data, sessionId: "other" } },
    { ...valid, data: { ...valid.data, type: projectionLease } },
    { ...valid, data: null },
  ])
    assert.equal(
      isProjectionMessage(
        event,
        source,
        "http://localhost",
        "game",
        projectionReady,
      ),
      false,
    );
  assert.equal(
    isProjectionMessage(
      valid,
      null,
      "http://localhost",
      "game",
      projectionReady,
    ),
    false,
  );
});

test("projection handshake sends lease after readiness and cleans listeners after acknowledgment", async () => {
  const { pairProjectionWindow, projectionReceived } =
    await import("../src/features/quiz-control/pair-projection.ts");
  const host = new EventTarget();
  const origin = "http://localhost";
  const sent: { data: any; origin: string }[] = [];
  const popup = {
    closed: false,
    postMessage: (data: unknown, target: string) =>
      sent.push({ data, origin: target }),
  } as unknown as Window;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousLocation = Object.getOwnPropertyDescriptor(
    globalThis,
    "location",
  );
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: host,
  });
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { origin },
  });
  const dispatch = (type: string, source: MessageEventSource = popup) => {
    const event = new Event("message");
    Object.defineProperties(event, {
      origin: { value: origin },
      source: { value: source },
      data: { value: { type, sessionId: "game" } },
    });
    host.dispatchEvent(event);
  };
  try {
    const pairing = pairProjectionWindow(
      popup,
      "game",
      async () => "synthetic-lease",
    );
    dispatch(projectionReady);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].origin, origin);
    assert.equal(sent[0].data.type, projectionLease);
    assert.equal(sent[0].data.sessionId, "game");
    let complete = false;
    void pairing.then(() => {
      complete = true;
    });
    dispatch(projectionReceived, {} as Window);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(complete, false);
    dispatch(projectionReceived);
    await pairing;
    dispatch(projectionReady);
    assert.equal(sent.length, 1);
  } finally {
    if (previousWindow)
      Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousLocation)
      Object.defineProperty(globalThis, "location", previousLocation);
    else Reflect.deleteProperty(globalThis, "location");
  }
});
