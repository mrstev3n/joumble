import { test } from "node:test";
import assert from "node:assert/strict";
import { createBudgetFixture } from "../scripts/quiz-read-budget-fixture.ts";

test("partitioned API answers touch only their row/header/meta/receipt and replay performs no writes", async () => {
  const f = await createBudgetFixture({
    players: 2,
    questions: 2,
    media: false,
    partitioned: true,
  });
  try {
    await f.control("start");
    f.setTime(5);
    await f.coordinator.tick(
      f.sessionId,
      null,
      f.cachedGame().schedulerEpoch ?? 0,
    );
    const before = await f.writeAudit();
    const count = (rows: NonNullable<typeof before>, table: string) =>
      rows
        .filter((row) => row.table_name === table)
        .reduce((n, row) => n + row.writes, 0);
    let lastRequest = "";
    let lastPayload: Record<string, unknown> = {};
    let lastResult: unknown;
    for (let index = 0; index < 20; index++) {
      lastRequest = crypto.randomUUID();
      lastPayload = {
        sessionId: f.sessionId,
        questionId: "q0",
        phaseRevision: f.cachedGame().phaseRevision,
        choiceId: index % 2 ? "b" : "a",
        expectedAnswerRevision: index,
      };
      lastResult = await f.command(
        "answer",
        lastPayload,
        f.players[0],
        "a2-answer",
        lastRequest,
      );
    }
    const after = (await f.writeAudit())!;
    const delta = (table: string) =>
      count(after, table) - count(before!, table);
    assert.equal(delta("quiz_partitioned_games"), 20);
    assert.equal(delta("quiz_partitioned_answers"), 20);
    assert.equal(delta("quiz_partitioned_meta"), 40);
    assert.equal(delta("quiz_command_receipts"), 20);
    for (const table of [
      "quiz_engine_state",
      "quiz_partitioned_content",
      "quiz_partitioned_players",
      "quiz_partitioned_activities",
    ])
      assert.equal(delta(table), 0, table);
    assert.deepEqual(
      await f.command(
        "answer",
        lastPayload,
        f.players[0],
        "a2-retry",
        lastRequest,
      ),
      lastResult,
    );
    assert.deepEqual(await f.writeAudit(), after);
    assert.deepEqual(await f.archiveDigest(), f.archiveBefore);
    assert.equal((await f.snapshot(f.players[1])).participant?.answer, null);
    await assert.rejects(
      f.db.query(
        "update joumble.quiz_engine_state set revision=revision+1 where id=1",
      ),
      /partitioned_legacy_read_only/,
    );
    assert.deepEqual(await f.archiveDigest(), f.archiveBefore);
  } finally {
    await f.close();
  }
});
