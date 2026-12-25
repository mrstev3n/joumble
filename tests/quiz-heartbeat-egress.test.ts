import { test } from "node:test";
import assert from "node:assert/strict";
import { QuizService } from "../worker/quiz/service.ts";
import { emptyQuizState, type QuizActor } from "../worker/quiz/store.ts";
import { defaultQuizSettings, type QuizContent } from "../shared/quiz.ts";

async function fixture() {
  let state = emptyQuizState();
  let now = Date.parse("2026-11-01T08:00:00Z");
  const actor: QuizActor = { id: crypto.randomUUID(), kind: "organizer" };
  const other: QuizActor = { id: crypto.randomUUID(), kind: "organizer" };
  const service = new QuizService(
    {
      transaction: async (fn) => {
        const next = structuredClone(state);
        const result = await fn({ state: next, now });
        state = next;
        return result;
      },
    },
    {
      authorize: async (_tx, a) => {
        if (a.id !== actor.id && a.id !== other.id)
          throw new Error("forbidden");
      },
      validateMedia: async () => {},
    },
  );
  const content: QuizContent = {
    mode: "synchronized-quiz",
    version: 1,
    title: "Heartbeat regression",
    description: "",
    settings: { ...defaultQuizSettings },
    questions: [],
  };
  const saved = await service.command(
    actor,
    "save_activity",
    { workspaceId: crypto.randomUUID(), content },
    crypto.randomUUID(),
  );
  const sessionRequest = crypto.randomUUID();
  const sessionPayload = { activityId: saved.activityId };
  const created = await service.command(
    actor,
    "create_session",
    sessionPayload,
    sessionRequest,
  );
  const snapshot = await service.snapshot(created.sessionId!, actor);
  const payload = {
    sessionId: created.sessionId!,
    phaseRevision: snapshot.session.phaseRevision,
    driverEpoch: snapshot.session.driverEpoch,
    questionId: snapshot.session.currentQuestionId,
  };
  return {
    service,
    actor,
    other,
    payload,
    created,
    sessionRequest,
    sessionPayload,
    advance: () => (now += 3000),
    state: () => state,
  };
}

test("heartbeats refresh presence without growing the durable command journal", async () => {
  const f = await fixture();
  const count = Object.keys(f.state().receipts).length;
  const bytes = JSON.stringify(f.state()).length;
  let previous = f.state().games[0].driverSeenAt!;
  const repeatedId = crypto.randomUUID();
  for (let i = 0; i < 100; i++) {
    const now = f.advance();
    const result = await f.service.command(
      f.actor,
      "heartbeat",
      f.payload,
      i < 50 ? crypto.randomUUID() : repeatedId,
    );
    assert.equal(result.sessionId, f.payload.sessionId);
    assert.equal(result.snapshot?.control?.canDrive, true);
    assert.equal(f.state().games[0].driverSeenAt, now);
    assert.ok(now > previous);
    previous = now;
  }
  assert.equal(Object.keys(f.state().receipts).length, count);
  assert.equal(JSON.stringify(f.state()).length, bytes);
});

test("old heartbeat receipts are preserved but do not replay stale presence", async () => {
  const f = await fixture();
  const id = crypto.randomUUID();
  const legacy = {
    fingerprint: JSON.stringify(["heartbeat", f.payload]),
    result: { sessionId: f.payload.sessionId, legacy: true },
  };
  f.state().receipts[f.actor.id + ":" + id] = legacy;
  const now = f.advance();
  const result = await f.service.command(f.actor, "heartbeat", f.payload, id);
  assert.ok(result.snapshot);
  assert.equal(f.state().games[0].driverSeenAt, now);
  assert.deepEqual(f.state().receipts[f.actor.id + ":" + id], legacy);
});

test("heartbeat still enforces identity, phase and driver ownership", async () => {
  const f = await fixture();
  const heartbeat = (actor: QuizActor, payload = f.payload) =>
    f.service.command(actor, "heartbeat", payload, crypto.randomUUID());
  await assert.rejects(
    heartbeat({ id: crypto.randomUUID(), kind: "organizer" }),
    /forbidden/,
  );
  await assert.rejects(
    heartbeat(f.actor, { ...f.payload, phaseRevision: -1 }),
    /conflict_revision/,
  );
  await f.service.command(
    f.other,
    "claim_driver",
    f.payload,
    crypto.randomUUID(),
  );
  await assert.rejects(heartbeat(f.actor), /conflict_driver/);
});

test("business command receipts still replay the original result exactly once", async () => {
  const f = await fixture();
  const before = JSON.stringify(f.state());
  assert.deepEqual(
    await f.service.command(
      f.actor,
      "create_session",
      f.sessionPayload,
      f.sessionRequest,
    ),
    f.created,
  );
  assert.equal(JSON.stringify(f.state()), before);
  await assert.rejects(
    f.service.command(
      f.actor,
      "create_session",
      { ...f.sessionPayload, unexpected: true },
      f.sessionRequest,
    ),
    /conflict_request/,
  );
});
