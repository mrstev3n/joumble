import { test } from "node:test";
import assert from "node:assert/strict";
import { createNeonBackend } from "../worker/neon.ts";
import { createApi } from "../worker/api.ts";
import { runtimeSnapshot } from "./quiz-runtime-fixture.ts";

test("optimized Neon routing verifies the guest and resolves only the join ID before session RPC", async (t) => {
  const sessionId = "10000000-0000-4000-8000-000000000001";
  const secret = "test-only-" + "x".repeat(48);
  const projection = runtimeSnapshot({ role: "projection" });
  const calls: { action: string; actorId: string; requestId: string }[] = [];
  let aliases = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    if (Array.isArray(request.queries)) {
      assert.match(request.queries.at(-1).query, /joumble_projection/);
      return Response.json(
        { message: "not_found", code: "P0001" },
        { status: 400 },
      );
    }
    assert.match(request.query, /select joumble\.quiz_scope_resolve/);
    assert.deepEqual(request.params, ["QUIZ1234"]);
    aliases++;
    return new Response(
      JSON.stringify({
        fields: [{ name: "id", dataTypeID: 2950 }],
        rows: [[sessionId]],
        command: "SELECT",
        rowCount: 1,
        rowAsArray: true,
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const backend = createNeonBackend(
    {
      NEON_DATABASE_URL:
        "postgresql://test-only:test-only@unused.invalid/never-contacted",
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
        getByName: (id) => {
          assert.equal(id, sessionId);
          return {
            ensure: async () => {},
            snapshot: async (_id, actor, publicView) => {
              if (publicView) {
                assert.equal(actor, null);
                return projection;
              }
              assert.equal(actor?.kind, "participant");
              const s = runtimeSnapshot({ role: "participant" });
              s.session.id = sessionId;
              return s;
            },
            command: async (_id, actor, action, payload, requestId) => {
              assert.notEqual(actor.id, payload.actorId);
              calls.push({ action, actorId: actor.id, requestId });
              return { sessionId };
            },
          };
        },
      },
    },
    true,
  );
  const app = createApi(backend);
  const requestGuest = () =>
    app.request("/api/v1/guest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "QUIZ1234" }),
    });
  const minted = await requestGuest();
  assert.equal(minted.status, 200, await minted.clone().text());
  const { token } = (await minted.json()) as { token: string };
  // A guest identity does not grant a seat. Recovery must be possible even
  // when the game would decline an ordinary new admission.
  projection.session.admissionOpen = false;
  assert.equal((await requestGuest()).status, 200);
  projection.session.admissionOpen = true;
  projection.participantCount = projection.session.capacity;
  assert.equal((await requestGuest()).status, 200);
  projection.session.phase = "results";
  assert.deepEqual(await (await requestGuest()).json(), { error: "closed" });
  const guestLookups = aliases;
  const operation = crypto.randomUUID();
  const headers = {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
    "Idempotency-Key": operation,
  };
  const joined = await app.request("/api/v1/quiz/commands/join", {
    method: "POST",
    headers,
    body: JSON.stringify({
      code: "QUIZ1234",
      name: "Test",
      actorId: sessionId,
    }),
  });
  assert.equal(joined.status, 200);
  assert.equal(aliases, guestLookups + 1);
  assert.equal(calls[0].action, "join");
  assert.equal(calls[0].requestId, operation);
  const answerOperation = crypto.randomUUID();
  const answer = await app.request("/api/v1/quiz/commands/answer", {
    method: "POST",
    headers: { ...headers, "Idempotency-Key": answerOperation },
    body: JSON.stringify({
      sessionId,
      choiceId: "a",
      questionId: runtimeSnapshot().session.currentQuestionId,
      phaseRevision: 3,
      expectedAnswerRevision: 0,
      actorId: sessionId,
    }),
  });
  assert.equal(answer.status, 200);
  assert.equal(aliases, guestLookups + 1);
  assert.equal(calls[1].action, "answer");
  assert.equal(calls[1].actorId, calls[0].actorId);
  assert.equal(calls[1].requestId, answerOperation);
  assert.equal(
    (await app.request("/api/v1/quiz/sessions/" + sessionId, { headers }))
      .status,
    200,
  );
  assert.equal(
    (await app.request("/api/v1/quiz/sessions/" + sessionId)).status,
    401,
  );
});
