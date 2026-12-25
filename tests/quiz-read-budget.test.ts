import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import {
  createBudgetFixture,
  budgetPng,
} from "../scripts/quiz-read-budget-fixture.ts";
import { validateMediaBytes } from "../worker/quiz-media/validation.ts";
import { scopedPostgresQuizStore } from "../worker/quiz/scoped-store.ts";
import { QuizReadCoordinator } from "../worker/quiz/read-coordinator.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";

async function start(fixture: Awaited<ReturnType<typeof createBudgetFixture>>) {
  await fixture.control("start");
  fixture.setTime(5);
  await fixture.coordinator.tick(
    fixture.sessionId,
    null,
    fixture.cachedGame().schedulerEpoch ?? 0,
  );
  assert.equal(fixture.cachedGame().phase, "question");
}

test("budget assets are actual valid PNGs of 100000 bytes", async () => {
  const png = await budgetPng(0);
  assert.equal(png.byteLength, 100_000);
  const value = await validateMediaBytes(png, "image/png");
  assert.equal(value.byteLength, 100_000);
  assert.equal(value.width, 1);
  assert.equal(value.height, 1);
});

test("100 real API snapshots coalesce SQL reads and media cache retains phase and exclusion checks", async () => {
  const f = await createBudgetFixture({ players: 100, questions: 2 });
  try {
    await start(f);
    f.coordinator.invalidate();
    f.meter.reset();
    const values = await Promise.all(
      f.players.map((actor) => f.snapshot(actor, "cold-burst")),
    );
    const bytes = f.meter.snapshot();
    assert.equal(values.length, 100);
    assert.ok(bytes.total.backendBytes < 100_000);
    assert.ok(bytes.families.quiz_scoped_load.statements <= 2);
    assert.equal(
      new Set(values.map((value) => value.participant?.id)).size,
      100,
    );
    assert.ok(
      values.every(
        (value) => value.question?.id === "q0" && value.correction === null,
      ),
    );
    const route = (id: string) =>
      `/media/${id}/1?sessionKey=${f.sessionId}&audience=session`;
    const files = await Promise.all(
      f.players.map((actor) =>
        f.request(route(f.media[0].id), actor, undefined, "media-burst"),
      ),
    );
    assert.ok(
      files.every(
        (file) => file.status === 200 && file.body.byteLength === 100_000,
      ),
    );
    assert.equal(f.mediaLoads(), 1);
    assert.equal(
      (await f.request(route(f.media[1].id), f.players[0])).status,
      404,
    );
    assert.equal(f.mediaLoads(), 1);
    await f.control("exclude", { participantId: f.joined[0].participantId });
    assert.equal(
      (await f.request("/sessions/" + f.sessionId, f.players[0])).status,
      403,
    );
    assert.equal(
      (await f.request(route(f.media[0].id), f.players[0])).status,
      403,
    );
    assert.equal(f.mediaLoads(), 1);
    await f.db.query(
      "select joumble.quiz_register_identity($1::uuid,'organizer')",
      [f.other.id],
    );
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3::jsonb)",
      [
        f.workspaceId,
        f.other.id,
        '{"prepare":false,"animate":true,"results":false}',
      ],
    );
    assert.equal(
      (await f.request("/sessions/" + f.sessionId, f.other)).status,
      200,
    );
    await f.db.query(
      "delete from joumble.quiz_members where workspace_id=$1 and user_id=$2",
      [f.workspaceId, f.other.id],
    );
    assert.equal(
      (await f.request("/sessions/" + f.sessionId, f.other)).status,
      403,
    );
    assert.equal((await f.request(route(f.media[0].id), f.other)).status, 403);
  } finally {
    await f.close();
  }
});

test("uncertain COMMIT retries exactly once and a failed COMMIT never publishes an answer", async () => {
  const f = await createBudgetFixture({
    players: 1,
    questions: 1,
    media: false,
  });
  const original = f.db.transaction;
  try {
    await start(f);
    const game = f.cachedGame();
    const payload = {
      sessionId: f.sessionId,
      questionId: "q0",
      phaseRevision: game.phaseRevision,
      choiceId: "a",
      expectedAnswerRevision: 0,
    };
    const requestId = crypto.randomUUID();
    let failAfterCommit = true;
    f.db.transaction = async <T>(
      fn: (tx: Transaction) => Promise<T>,
    ): Promise<T> => {
      const result = (await original.call(f.db, fn)) as T;
      if (failAfterCommit) {
        failAfterCommit = false;
        throw new Error("synthetic_uncertain_commit");
      }
      return result;
    };
    const uncertain = await f.request(
      "/commands/answer",
      f.players[0],
      payload,
      "uncertain-commit",
      requestId,
    );
    assert.equal(uncertain.status, 503);
    const retry = await f.command(
      "answer",
      payload,
      f.players[0],
      "uncertain-retry",
      requestId,
    );
    assert.equal(retry.answer?.revision, 1);
    assert.equal(
      (await f.snapshot(f.players[0])).participant?.answer?.revision,
      1,
    );
    let failBeforeCommit = true;
    f.db.transaction = async <T>(
      fn: (tx: Transaction) => Promise<T>,
    ): Promise<T> =>
      original.call(f.db, async (tx) => {
        const value = await fn(tx);
        if (failBeforeCommit) {
          failBeforeCommit = false;
          throw new Error("synthetic_rollback");
        }
        return value;
      }) as Promise<T>;
    const failed = await f.request(
      "/commands/answer",
      f.players[0],
      { ...payload, choiceId: "b", expectedAnswerRevision: 1 },
      "rolled-back-answer",
    );
    assert.equal(failed.status, 503);
    const stable = await f.snapshot(f.players[0]);
    assert.equal(stable.participant?.answer?.choiceId, "a");
    assert.equal(stable.participant?.answer?.revision, 1);
  } finally {
    f.db.transaction = original;
    await f.close();
  }
});

test("cache loss and a real local database reopen recover the last durable answer", async () => {
  const f = await createBudgetFixture({
    players: 1,
    questions: 1,
    media: false,
  });
  let reopened: PGlite | undefined;
  try {
    await start(f);
    const game = f.cachedGame();
    await f.command(
      "answer",
      {
        sessionId: f.sessionId,
        questionId: "q0",
        phaseRevision: game.phaseRevision,
        choiceId: "b",
        expectedAnswerRevision: 0,
      },
      f.players[0],
    );
    const dump = await f.db.dumpDataDir();
    reopened = new PGlite({ loadDataDir: dump });
    const store = scopedPostgresQuizStore(reopened, { clock: f.clock });
    const service = new QuizService(store, quizAccessHooks);
    const coordinator = new QuizReadCoordinator(store, service, {
      now: f.clock,
    });
    const recovered = await coordinator.snapshot(f.sessionId, f.players[0]);
    assert.equal(recovered.participant?.answer?.choiceId, "b");
    assert.equal(recovered.participant?.answer?.revision, 1);
  } finally {
    await reopened?.close();
    await f.close();
  }
});

test("manual correction waits for the organizer while answer durations stay server-controlled", async () => {
  const f = await createBudgetFixture({
    players: 1,
    questions: 2,
    media: false,
    manual: true,
  });
  try {
    await start(f);
    f.setTime(125);
    await f.control("heartbeat");
    await f.coordinator.presence(f.sessionId, f.projectionLease);
    await f.coordinator.tick(
      f.sessionId,
      null,
      f.cachedGame().schedulerEpoch ?? 0,
    );
    assert.equal(f.cachedGame().phase, "reveal");
    f.setTime(170);
    await f.control("heartbeat");
    await f.coordinator.presence(f.sessionId, f.projectionLease);
    await f.coordinator.tick(
      f.sessionId,
      null,
      f.cachedGame().schedulerEpoch ?? 0,
    );
    assert.equal(f.cachedGame().phase, "reveal");
    assert.equal(f.cachedGame().deadline, null);
    await f.control("next");
    assert.equal(f.cachedGame().phase, "intermission");
    f.setTime(185);
    await f.control("heartbeat");
    await f.coordinator.presence(f.sessionId, f.projectionLease);
    await f.coordinator.tick(
      f.sessionId,
      null,
      f.cachedGame().schedulerEpoch ?? 0,
    );
    assert.equal(f.cachedGame().phase, "question");
    assert.equal(f.cachedGame().roundIndex, 1);
    assert.equal(f.cachedGame().deadline, f.clock() + 120_000);
  } finally {
    await f.close();
  }
});
