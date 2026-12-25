import { test } from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../worker/api.ts";
import { createNeonBackend } from "../worker/neon.ts";
import {
  issueQuizLiveTicket,
  verifyQuizLiveTicket,
  quizLiveRelevant,
  QuizLiveHub,
  type QuizLiveContext,
} from "../worker/quiz/live.ts";
import { runtimeSnapshot, runtimeLoader } from "./quiz-runtime-fixture.ts";

const secret = "test-only-" + "x".repeat(48);
const sessionId = "10000000-0000-4000-8000-000000000001";
const playerId = "20000000-0000-4000-8000-000000000001";
const context = (now: number): QuizLiveContext => ({
  sessionId,
  actor: { id: playerId, kind: "participant" },
  projection: false,
  expiresAt: now + 300000,
});

test("socket tickets are purpose/session bound, tamper evident and short lived", async () => {
  const now = Date.parse("2026-11-01T10:00:00Z");
  const ticket = await issueQuizLiveTicket(secret, context(now), now);
  assert.deepEqual(
    await verifyQuizLiveTicket(secret, ticket, now + 1000),
    context(now),
  );
  await assert.rejects(
    verifyQuizLiveTicket(secret, ticket, now + 45001),
    /unauthenticated/,
  );
  await assert.rejects(
    verifyQuizLiveTicket(secret + "other", ticket, now),
    /unauthenticated/,
  );
  await assert.rejects(
    verifyQuizLiveTicket(secret, ticket.slice(1), now),
    /unauthenticated/,
  );
  await assert.rejects(
    issueQuizLiveTicket(secret, { ...context(now), projection: true }, now),
    /unauthenticated/,
  );
  await assert.rejects(
    issueQuizLiveTicket(
      secret,
      { ...context(now), expiresAt: now + 300001 },
      now,
    ),
    /unauthenticated/,
  );
});

test("revision fanout isolates personal changes and never sends quiz data", () => {
  const now = Date.now();
  const player = context(now);
  const other = {
    ...player,
    actor: { id: crypto.randomUUID(), kind: "participant" as const },
  };
  const projection = { ...player, actor: null, projection: true };
  const event = {
    kind: "personal" as const,
    sessionId,
    actorId: playerId,
    phaseRevision: 1,
    revision: 2,
    phase: "question" as const,
  };
  assert.equal(quizLiveRelevant(player, event), true);
  assert.equal(quizLiveRelevant(other, event), false);
  assert.equal(quizLiveRelevant(projection, event), false);
  assert.equal(
    quizLiveRelevant(projection, { ...event, kind: "summary" }),
    true,
  );
  assert.equal(quizLiveRelevant(player, { ...event, kind: "summary" }), false);
  assert.equal(quizLiveRelevant(other, { ...event, kind: "phase" }), true);
  const sent: string[] = [];
  let closed = 0;
  const socket = {
    deserializeAttachment: () => player,
    send: (v: string) => sent.push(v),
    close: () => closed++,
  };
  const hub = new QuizLiveHub(
    {
      getWebSockets: () => [socket as unknown as WebSocket],
      acceptWebSocket: () => {},
    },
    async () => runtimeSnapshot(),
  );
  hub.notify(event);
  assert.deepEqual(JSON.parse(sent[0]), {
    type: "invalidate",
    revision: 2,
    phaseRevision: 1,
  });
  hub.message(socket as unknown as WebSocket, "ping");
  assert.equal(sent[1], "pong");
  hub.message(
    socket as unknown as WebSocket,
    JSON.stringify({ action: "answer" }),
  );
  assert.equal(closed, 1);
});

test("socket endpoint enforces Origin and opaque ticket before private DO upgrade", async () => {
  let upgraded = 0;
  const backend = createNeonBackend(
    {
      NEON_DATABASE_URL: "postgresql://unused.invalid/never-contacted",
      NEON_REALTIME_URL: "wss://unused.invalid",
      NEON_REALTIME_SECRET: "test-only",
      SUPABASE_URL: "https://unused.invalid",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
      GUEST_SIGNING_SECRET: secret,
      ENVIRONMENT: "test",
      BLOCKED_ORGANIZER_EMAIL_SHA256: "a".repeat(64),
      QUIZ_RUNTIME_ENABLED: "true",
      QUIZ_READ_OPTIMIZED_ENABLED: "true",
      QUIZ_SCHEDULER: {
        getByName: () => ({
          ensure: async () => {},
          snapshot: async () => {
            const snap = runtimeSnapshot();
            snap.session.id = sessionId;
            return snap;
          },
          fetch: async (request) => {
            upgraded++;
            const internal = JSON.parse(
              request.headers.get("X-Joumble-Quiz-LiveContext")!,
            );
            assert.equal(internal.sessionId, sessionId);
            assert.equal(internal.projection, true);
            assert.equal(internal.actor, null);
            assert.equal(request.headers.has("Authorization"), false);
            assert.equal(request.url.includes("ticket"), false);
            return new Response("test upgrade accepted");
          },
        }),
      },
    },
    true,
  );
  const app = createApi(backend);
  const path = "/api/v1/quiz/live/" + sessionId;
  const ticketResponse = await app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projection: true }),
  });
  assert.equal(ticketResponse.status, 200);
  const { ticket } = (await ticketResponse.json()) as { ticket: string };
  const headers = {
    Upgrade: "websocket",
    Origin: "http://localhost",
    "Sec-WebSocket-Protocol": "joumble-quiz-v1, ticket." + ticket,
  };
  assert.equal(
    (
      await app.request(path, {
        headers: { ...headers, Origin: "https://foreign.invalid" },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await app.request(path, {
        headers: { ...headers, "Sec-WebSocket-Protocol": "joumble-quiz-v1" },
      })
    ).status,
    401,
  );
  assert.equal((await app.request(path, { headers })).status, 200);
  assert.equal(upgraded, 1);
  assert.equal(
    (
      await app.request(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projection: false }),
      })
    ).status,
    401,
  );
});

test("client keeps ticket outside URLs and cleans up its notification socket", async (t) => {
  t.mock.timers.enable({
    apis: ["setTimeout", "setInterval", "Date"],
    now: Date.parse("2026-11-01T10:00:00Z"),
  });
  let socket: any;
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    onopen?: () => void;
    onclose?: () => void;
    onerror?: () => void;
    onmessage?: (event: { data: string }) => void;
    sent: string[] = [];
    url: string;
    protocols: string[];
    constructor(url: string, protocols: string[]) {
      this.url = url;
      this.protocols = protocols;
      socket = this;
    }
    send(v: string) {
      this.sent.push(v);
    }
    close() {
      this.onclose?.();
    }
  }
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({
    WebSocket: FakeSocket,
    location: { protocol: "https:", host: "joumble.example" },
  })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  let requests = 0;
  const load = runtimeLoader({
    "/lib/client.ts": {
      appConfig: () => ({ quizLive: true }),
      api: async () => {
        requests++;
        return { ticket: "opaque-test-ticket", sessionId };
      },
    },
  });
  const client = load("src/lib/quiz-live-client.ts");
  const changes: number[] = [];
  const states: boolean[] = [];
  const stop = client.watchQuizSession(sessionId, "participant", {
    connected: (v: boolean) => states.push(v),
    invalidate: (v: number) => changes.push(v),
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(
    socket.url,
    "wss://joumble.example/api/v1/quiz/live/" + sessionId,
  );
  assert.deepEqual(socket.protocols, [
    "joumble-quiz-v1",
    "ticket.opaque-test-ticket",
  ]);
  socket.onopen();
  socket.onmessage({
    data: JSON.stringify({ type: "invalidate", revision: 42 }),
  });
  assert.deepEqual(changes, [42]);
  t.mock.timers.tick(30000);
  assert.deepEqual(socket.sent, ["ping"]);
  stop();
  t.mock.timers.tick(120000);
  assert.equal(requests, 1);
  assert.deepEqual(states, [true]);

  // A handshake that never opens is closed and retried with bounded backoff.
  const stopConnecting = client.watchQuizSession(sessionId, "participant", {
    connected: () => {},
    invalidate: () => {},
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(requests, 2);
  t.mock.timers.tick(10000);
  t.mock.timers.tick(1999);
  assert.equal(requests, 2);
  t.mock.timers.tick(1);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(requests, 3);
  stopConnecting();

  // An open but silent channel marks degradation immediately, before retry.
  const health: boolean[] = [];
  const stopSilent = client.watchQuizSession(sessionId, "participant", {
    connected: (value: boolean) => health.push(value),
    invalidate: () => {},
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  socket.onopen();
  t.mock.timers.tick(30000);
  assert.deepEqual(health, [true]);
  t.mock.timers.tick(30000);
  assert.deepEqual(health, [true, false]);
  stopSilent();
});
