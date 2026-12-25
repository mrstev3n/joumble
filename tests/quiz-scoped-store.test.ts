import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { database, HOST, OTHER } from "./db/database.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import { scopedPostgresQuizStore } from "../worker/quiz/scoped-store.ts";
import type { QuizQuery } from "../worker/quiz/store.ts";
import { defaultQuizSettings, type QuizContent } from "../shared/quiz.ts";

const migration = await readFile(
  new URL("../database/migrations/20261101_quiz_scoped.sql", import.meta.url),
  "utf8",
);
const owner = { id: HOST, kind: "organizer" as const };
async function fixture() {
  const db = await database();
  await db.exec(
    "create role joumble_runtime nologin;grant usage on schema joumble to joumble_runtime;",
  );
  await db.exec(migration);
  let now = Date.parse("2026-11-01T10:00:00Z");
  let failure: "before" | "after" | undefined;
  const queries: { sql: string; bytes: number }[] = [];
  const instrument = (sql: QuizQuery): QuizQuery => ({
    query: async <T>(text: string, params?: unknown[]) => {
      const result = await sql.query<T>(text, params);
      queries.push({ sql: text, bytes: JSON.stringify(result.rows).length });
      return result;
    },
  });
  const wrapped = {
    query: instrument(db).query,
    transaction: async <T>(fn: (sql: QuizQuery) => Promise<T>) => {
      const result = await db.transaction(async (sql) => {
        const result = await fn(instrument(sql));
        if (failure === "before") {
          failure = undefined;
          throw new Error("before_commit");
        }
        return result;
      });
      if (failure === "after") {
        failure = undefined;
        throw new Error("uncertain_commit");
      }
      return result;
    },
  };
  const store = scopedPostgresQuizStore(wrapped, { clock: () => now });
  const service = new QuizService(store, quizAccessHooks);
  const workspaceId = crypto.randomUUID();
  await db.query("select joumble.quiz_register_identity($1,'organizer')", [
    HOST,
  ]);
  await db.query(
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Scoped tests')",
    [workspaceId, HOST],
  );
  const content: QuizContent = {
    mode: "synchronized-quiz",
    version: 1,
    title: "Scoped quiz",
    description: "",
    settings: { ...defaultQuizSettings },
    questions: [
      {
        id: "q1",
        internalTitle: "",
        text: "2 + 2 ?",
        media: [],
        choices: [
          {
            id: "a",
            text: "4",
            media: [],
            explanation: "",
            explanationMedia: [],
          },
          {
            id: "b",
            text: "5",
            media: [],
            explanation: "",
            explanationMedia: [],
          },
        ],
        correctChoiceId: "a",
        explanation: "",
        explanationMedia: [],
        timing: {},
      },
    ],
  };
  const command = (
    action: string,
    payload: Record<string, unknown>,
    id: string = crypto.randomUUID(),
  ) => service.command(owner, action, payload, id);
  const saved = await command("save_activity", { workspaceId, content });
  const created = await command("create_session", {
    activityId: saved.activityId,
  });
  const sid = created.sessionId!;
  const snapshot = () => service.snapshot(sid, owner);
  const heartbeat = async (id = crypto.randomUUID()) => {
    const s = await snapshot();
    now += 3000;
    return command(
      "heartbeat",
      {
        sessionId: sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
      },
      id,
    );
  };
  return {
    db,
    store,
    service,
    command,
    workspaceId,
    sid,
    snapshot,
    heartbeat,
    queries,
    clock: () => now,
    advance: (ms: number) => {
      now += ms;
    },
    fail: (kind: typeof failure) => {
      failure = kind;
    },
  };
}

test("scoped store keeps foreign history and receipts off the wire and reuses committed game", async () => {
  const f = await fixture();
  try {
    f.queries.length = 0;
    for (let i = 0; i < 10; i++) await f.heartbeat();
    assert.equal(
      f.queries.filter((q) => q.sql.includes("quiz_scoped_load")).length,
      0,
    );
    assert.ok(!f.queries.some((q) => q.sql.includes("quiz_engine_load")));
    const foreign = {
      id: crypto.randomUUID(),
      code: "FOREIGN1",
      workspaceId: crypto.randomUUID(),
      payload: "x".repeat(500000),
    };
    const old = (
      await f.db.query<any>("select state from joumble.quiz_engine_state")
    ).rows[0].state;
    old.games.push(foreign);
    old.receipts["foreign-history"] = {
      fingerprint: "old",
      result: "y".repeat(500000),
    };
    const head = await f.store.head();
    await f.db.query("update joumble.quiz_engine_state set state=$1::jsonb", [
      JSON.stringify(old),
    ]);
    assert.equal(
      (await f.store.head()).storageRevision,
      head.storageRevision + 1,
    );
    f.queries.length = 0;
    await f.snapshot();
    assert.equal(
      f.queries.filter((q) => q.sql.includes("quiz_scoped_load")).length,
      1,
    );
    assert.ok(f.queries.every((q) => q.bytes < 10000));
    await f.heartbeat();
    const after = (
      await f.db.query<any>("select state from joumble.quiz_engine_state")
    ).rows[0].state;
    assert.deepEqual(
      after.games.find((g: any) => g.id === foreign.id),
      foreign,
    );
    assert.deepEqual(after.receipts, old.receipts);
    assert.deepEqual(Object.keys(f.store.cachedGame(f.sid)!), [
      "game",
      "storageRevision",
      "serverNow",
    ]);
    const mutated = f.store.cachedGame(f.sid)!;
    mutated.game.players.push({
      id: "evil",
      actorId: "evil",
      name: "evil",
      excluded: false,
      answers: {},
    });
    assert.equal(f.store.cachedGame(f.sid)!.game.players.length, 0);
  } finally {
    await f.db.close();
  }
});

test("scoped game persists mutable choices and exact receipts across cache loss and SQL reopen", async () => {
  const f = await fixture();
  try {
    const control = async (action: string) => {
      const s = await f.snapshot();
      return f.command(action, {
        sessionId: f.sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
      });
    };
    await control("open");
    const lease = (await control("claim_projection")).projectionToken!;
    await f.service.presence(f.sid, lease);
    const player = { id: crypto.randomUUID(), kind: "participant" as const };
    await f.service.command(
      player,
      "join",
      { code: (await f.snapshot()).session.code, name: "Player" },
      crypto.randomUUID(),
    );
    await control("start");
    f.advance(3000);
    await f.service.tickSession(
      f.sid,
      null,
      f.store.cachedGame(f.sid)!.game.schedulerEpoch ?? 0,
    );
    const snapshot = await f.service.snapshot(f.sid, player);
    assert.equal(snapshot.session.phase, "question");
    const answer = async (
      choiceId: string,
      revision: number,
      id = crypto.randomUUID(),
    ) => {
      const s = await f.service.snapshot(f.sid, player);
      return f.service.command(
        player,
        "answer",
        {
          sessionId: f.sid,
          phaseRevision: s.session.phaseRevision,
          questionId: s.session.currentQuestionId,
          choiceId,
          expectedAnswerRevision: revision,
        },
        id,
      );
    };
    const retry = crypto.randomUUID();
    const first = await answer("a", 0, retry);
    assert.deepEqual(await answer("a", 0, retry), first);
    await answer("b", 1);
    const last = await answer("a", 2);
    assert.equal(last.answer?.revision, 3);
    f.store.clearCache();
    const cold = await f.store.loadGame(f.sid);
    assert.equal(cold.game.players[0].answers.q1.choiceId, "a");
    assert.equal(cold.game.players[0].answers.q1.revision, 3);
    const reopened = await import("@electric-sql/pglite").then(
      async ({ PGlite }) =>
        new PGlite({ loadDataDir: await f.db.dumpDataDir() }),
    );
    try {
      const restored = new QuizService(
        scopedPostgresQuizStore(reopened, { clock: f.clock }),
        quizAccessHooks,
      );
      assert.equal(
        (await restored.snapshot(f.sid, player)).participant?.answer?.choiceId,
        "a",
      );
      const before = (
        await reopened.query<any>(
          "select count(*) from joumble.quiz_command_receipts",
        )
      ).rows[0].count;
      const s = await restored.snapshot(f.sid, player);
      await assert.rejects(
        restored.command(
          player,
          "answer",
          {
            sessionId: f.sid,
            phaseRevision: s.session.phaseRevision,
            questionId: "q1",
            choiceId: "b",
            expectedAnswerRevision: 0,
          },
          crypto.randomUUID(),
        ),
        /conflict_answer/,
      );
      assert.equal(
        (
          await reopened.query<any>(
            "select count(*) from joumble.quiz_command_receipts",
          )
        ).rows[0].count,
        before,
      );
      f.advance(20001);
      await assert.rejects(
        restored.command(
          player,
          "answer",
          {
            sessionId: f.sid,
            phaseRevision: s.session.phaseRevision,
            questionId: "q1",
            choiceId: "b",
            expectedAnswerRevision: 3,
          },
          crypto.randomUUID(),
        ),
        /closed/,
      );
    } finally {
      await reopened.close();
    }
  } finally {
    await f.db.close();
  }
});

test("scope resolver returns a UUID only and private SQL functions/tables deny clients", async () => {
  const f = await fixture();
  try {
    const g = f.store.cachedGame(f.sid)!.game;
    for (const input of [f.sid, g.code, g.code.toLowerCase()]) {
      const row = (
        await f.db.query<any>(
          "select joumble.quiz_scope_resolve($1::text) as id",
          [input],
        )
      ).rows[0];
      assert.deepEqual(row, { id: f.sid });
      assert.ok(JSON.stringify(row).length < 60);
    }
    assert.equal(
      (
        await f.db.query<any>(
          "select joumble.quiz_scope_resolve('not-found') as id",
        )
      ).rows[0].id,
      null,
    );
    const rights = (
      await f.db.query<any>(
        "select has_table_privilege('joumble_runtime','joumble.quiz_command_receipts','SELECT') as direct,has_function_privilege('authenticated','joumble.quiz_scope_resolve(text)','EXECUTE') as client,has_function_privilege('joumble_runtime','joumble.quiz_scope_resolve(text)','EXECUTE') as runtime,(select relrowsecurity from pg_class where oid='joumble.quiz_command_receipts'::regclass) as rls",
      )
    ).rows[0];
    assert.deepEqual(rights, {
      direct: false,
      client: false,
      runtime: true,
      rls: true,
    });
    await f.db.exec(migration);
  } finally {
    await f.db.close();
  }
});

test("scoped store never publishes rollback or uncertain commit cache; exact UUID recovers", async () => {
  const f = await fixture();
  try {
    const prior = await f.store.loadGame(f.sid);
    f.fail("before");
    await assert.rejects(f.heartbeat(), /before_commit/);
    assert.equal(f.store.cachedGame(f.sid), undefined);
    assert.equal(
      (await f.store.loadGame(f.sid)).game.driverSeenAt,
      prior.game.driverSeenAt,
    );
    const id = crypto.randomUUID().toUpperCase();
    const payload = { activityId: prior.game.activityId };
    f.fail("after");
    await assert.rejects(
      f.command("create_session", payload, id),
      /uncertain_commit/,
    );
    assert.equal(f.store.cachedGame(f.sid), undefined);
    const replay = await f.command("create_session", payload, id);
    assert.ok(replay.sessionId);
    assert.equal(
      Number(
        (
          await f.db.query<any>(
            "select jsonb_array_length(state->'games') as n from joumble.quiz_engine_state",
          )
        ).rows[0].n,
      ),
      2,
    );
    assert.deepEqual(await f.command("create_session", payload, id), replay);
  } finally {
    await f.db.close();
  }
});

test("scoped legacy receipt replay is exact and permissions remain fresh despite game cache", async () => {
  const f = await fixture();
  try {
    const id = crypto.randomUUID().toUpperCase();
    const g = f.store.cachedGame(f.sid)!.game;
    const payload = { activityId: g.activityId };
    const result = { sessionId: f.sid, snapshot: { historic: true } };
    await f.db.query(
      "update joumble.quiz_engine_state set state=jsonb_set(state,array['receipts',$1],$2::jsonb)",
      [
        HOST + ":" + id,
        JSON.stringify({
          fingerprint: JSON.stringify(["create_session", payload]),
          result,
        }),
      ],
    );
    assert.deepEqual(await f.command("create_session", payload, id), result);
    await f.db.query("select joumble.quiz_register_identity($1,'organizer')", [
      OTHER,
    ]);
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3::jsonb)",
      [
        f.workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: true, results: false }),
      ],
    );
    const other = { id: OTHER, kind: "organizer" as const };
    assert.equal((await f.service.snapshot(f.sid, other)).role, "organizer");
    await f.db.query(
      "update joumble.quiz_members set revoked_at=clock_timestamp() where workspace_id=$1 and user_id=$2",
      [f.workspaceId, OTHER],
    );
    await assert.rejects(f.service.snapshot(f.sid, other), /forbidden/);
    await assert.rejects(
      f.store.transaction(async () => {}),
      /scoped_storage_required/,
    );
    await assert.rejects(f.service.tick(), /scoped_storage_required/);
  } finally {
    await f.db.close();
  }
});

test("scoped catalogue excludes foreign workspaces and unique code is checked in SQL", async () => {
  const f = await fixture();
  try {
    const g = f.store.cachedGame(f.sid)!.game;
    const before = (
      await f.db.query<any>("select state from joumble.quiz_engine_state")
    ).rows[0].state;
    before.games.push({
      ...g,
      id: crypto.randomUUID(),
      workspaceId: crypto.randomUUID(),
      code: "OTHER001",
    });
    await f.db.query("update joumble.quiz_engine_state set state=$1::jsonb", [
      JSON.stringify(before),
    ]);
    const listed = await f.service.listing(owner);
    assert.equal(listed.sessions.length, 1);
    assert.equal(listed.activities.length, 1);
    await assert.rejects(
      f.db.query(
        "select joumble.quiz_scoped_commit($1::jsonb,$2::jsonb,$3::bigint)",
        [
          JSON.stringify({ kind: "createSession", activityId: g.activityId }),
          JSON.stringify({
            activities: before.activities,
            games: [{ ...g, id: crypto.randomUUID() }],
          }),
          (await f.store.head()).storageRevision,
        ],
      ),
      /conflict_code/,
    );
  } finally {
    await f.db.close();
  }
});

test("scoped catalogue exposes every authorized page without silent history truncation", async () => {
  const f = await fixture();
  try {
    const g = f.store.cachedGame(f.sid)!.game;
    const state = (
      await f.db.query<any>("select state from joumble.quiz_engine_state")
    ).rows[0].state;
    for (let i = 0; i < 102; i++)
      state.games.push({
        ...g,
        id: crypto.randomUUID(),
        code: i.toString(16).toUpperCase().padStart(8, "0"),
      });
    const activity = state.activities[0];
    for (let i = 0; i < 101; i++)
      state.activities.push({ ...activity, id: crypto.randomUUID() });
    await f.db.query("update joumble.quiz_engine_state set state=$1::jsonb", [
      JSON.stringify(state),
    ]);
    const first = await f.service.listing(owner);
    assert.equal(first.sessions.length, 100);
    assert.equal(first.activitySummaries.length, 100);
    assert.equal(first.activities.length, 100);
    assert.equal(first.nextCursor, "100");
    const second = await f.service.listing(owner, { cursor: first.nextCursor });
    assert.equal(second.sessions.length, 3);
    assert.equal(second.activitySummaries.length, 2);
    assert.equal(second.activities.length, 2);
    assert.equal(second.nextCursor, undefined);
    assert.equal(
      new Set([...first.sessions, ...second.sessions].map((s) => s.id)).size,
      103,
    );
    assert.equal(
      new Set([...first.activities, ...second.activities].map((a) => a.id))
        .size,
      102,
    );
    await assert.rejects(
      f.service.listing(owner, { cursor: "-1" }),
      /invalid_cursor/,
    );
    await assert.rejects(
      f.service.listing(owner, { cursor: "1.5" }),
      /invalid_cursor/,
    );
  } finally {
    await f.db.close();
  }
});
