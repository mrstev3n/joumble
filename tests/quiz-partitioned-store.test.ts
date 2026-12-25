import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { database, HOST, OTHER } from "./db/database.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import { scopedPostgresQuizStore } from "../worker/quiz/scoped-store.ts";
import { defaultQuizSettings, type QuizContent } from "../shared/quiz.ts";
import { quizResultsCsv } from "../src/features/quiz-control/results.ts";

const scoped = await readFile(
  new URL("../database/migrations/20261101_quiz_scoped.sql", import.meta.url),
  "utf8",
);
const partitioned = await readFile(
  new URL(
    "../database/migrations/20261102_quiz_partitioned.sql",
    import.meta.url,
  ),
  "utf8",
);
const host = { id: HOST, kind: "organizer" as const };
async function exported(db: PGlite) {
  return (
    await db.query<any>("select joumble.quiz_partitioned_export() as state")
  ).rows[0].state;
}
async function fixture(multiple = false) {
  const db = await database();
  await db.exec(
    "create role joumble_runtime nologin;grant usage on schema joumble to joumble_runtime;",
  );
  await db.exec(scoped);
  let now = Date.parse("2026-11-02T10:00:00Z");
  const clock = () => now;
  let store = scopedPostgresQuizStore(db, { clock });
  let service = new QuizService(store, quizAccessHooks);
  const workspaceId = crypto.randomUUID();
  await db.query("select joumble.quiz_register_identity($1,'organizer')", [
    HOST,
  ]);
  await db.query(
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Partitioned tests')",
    [workspaceId, HOST],
  );
  const content: QuizContent = {
    mode: "synchronized-quiz",
    version: 1,
    title: "Partitioned quiz",
    description: "",
    settings: {
      ...defaultQuizSettings,
      countdownSeconds: 0,
      answerSeconds: 120,
    },
    questions: [
      {
        id: "q1",
        internalTitle: "private",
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
  if (multiple) {
    const q = content.questions[0];
    q.selectionMode = "multiple";
    q.mediaMode = "text";
    q.correctChoiceId = null;
    q.correctChoiceIds = ["a", "b"];
    q.explanation = "Shared reason";
    q.choices.push({
      ...q.choices[1],
      id: "c",
      text: "other",
      explanation: "Hidden distractor",
    });
  }
  const command = (
    action: string,
    payload: Record<string, unknown>,
    id: string = crypto.randomUUID(),
  ) => service.command(host, action, payload, id);
  const activity = await command("save_activity", { workspaceId, content });
  const created = await command("create_session", {
    activityId: activity.activityId,
  });
  const sid = created.sessionId!;
  const control = async (action: string) => {
    const s = await service.snapshot(sid, host);
    return command(action, {
      sessionId: sid,
      phaseRevision: s.session.phaseRevision,
      driverEpoch: s.session.driverEpoch,
      questionId: s.session.currentQuestionId,
    });
  };
  await control("open");
  const lease = (await control("claim_projection")).projectionToken!;
  await service.presence(sid, lease);
  const players = [
    { id: crypto.randomUUID(), kind: "participant" as const },
    { id: crypto.randomUUID(), kind: "participant" as const },
  ];
  if (multiple) players.push({ id: crypto.randomUUID(), kind: "participant" });
  for (const [i, p] of players.entries())
    await service.command(
      p,
      "join",
      {
        code: (await service.snapshot(sid, host)).session.code,
        name: "Player " + i,
      },
      crypto.randomUUID(),
    );
  await control("start");
  await service.tickSession(
    sid,
    null,
    store.cachedGame(sid)!.game.schedulerEpoch ?? 0,
  );
  const answer = async (
    choice: string | string[],
    revision: number,
    id: string = crypto.randomUUID(),
  ) => {
    const s = await service.snapshot(sid, players[0]);
    return service.command(
      players[0],
      "answer",
      {
        sessionId: sid,
        phaseRevision: s.session.phaseRevision,
        questionId: s.session.currentQuestionId,
        ...(Array.isArray(choice)
          ? { choiceIds: choice }
          : { choiceId: choice }),
        expectedAnswerRevision: revision,
      },
      id,
    );
  };
  await answer(multiple ? ["a"] : "a", 0);
  const raw = (
    await db.query<any>(
      "select state,revision::text as revision from joumble.quiz_engine_state",
    )
  ).rows[0];
  raw.state.futureRoot = { keep: [null, { nested: [1, 2] }] };
  raw.state.activities[0].futureActivity = ["keep", { value: true }];
  const g = raw.state.games[0];
  g.futureHeader = { keep: [1, "two", null] };
  g.content.futureContent = { keep: true };
  g.players[0].futurePlayer = { keep: [false, 0] };
  g.players[0].answers.q1.futureAnswer = { keep: true };
  g.players[1].answers["unmapped-history"] = { futureOnly: [1, 2, 3] };
  const legacyId = crypto.randomUUID().toUpperCase();
  const legacyPayload = { activityId: activity.activityId };
  const legacyResult = { sessionId: sid, historical: true };
  raw.state.receipts[HOST + ":" + legacyId] = {
    fingerprint: JSON.stringify(["create_session", legacyPayload]),
    result: legacyResult,
  };
  await db.query("update joumble.quiz_engine_state set state=$1::jsonb", [
    JSON.stringify(raw.state),
  ]);
  const archive = (
    await db.query<any>(
      "select state,revision::text as revision from joumble.quiz_engine_state",
    )
  ).rows[0];
  await db.exec(partitioned);
  await db.exec(
    await readFile(
      new URL(
        "../database/migrations/20261202_quiz_participation_recovery.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  store = scopedPostgresQuizStore(db, { clock });
  service = new QuizService(store, quizAccessHooks);
  return {
    db,
    store,
    service,
    sid,
    players,
    activity,
    command,
    control,
    answer,
    archive,
    legacyId,
    legacyPayload,
    legacyResult,
    clock,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

async function audit(db: PGlite) {
  await db.exec(`
  create table joumble.a2_write_audit(table_name text,operation text,row_bytes integer);
  create function joumble.a2_audit() returns trigger language plpgsql as $$begin insert into joumble.a2_write_audit values(tg_table_name,tg_op,octet_length(to_jsonb(new)::text));return null;end$$;
  do $$declare n text;begin foreach n in array array['quiz_partitioned_meta','quiz_partitioned_activities','quiz_partitioned_games','quiz_partitioned_content','quiz_partitioned_players','quiz_partitioned_answers','quiz_command_receipts'] loop execute format('create trigger a2_audit after insert or update on joumble.%I for each row execute function joumble.a2_audit()',n);end loop;end$$;
 `);
}
async function counts(db: PGlite) {
  return Object.fromEntries(
    (
      await db.query<any>(
        "select table_name,count(*)::integer n from joumble.a2_write_audit group by table_name",
      )
    ).rows.map((r) => [r.table_name, r.n]),
  );
}

test("partitioned backfill preserves unknown fields, player order, source archive and exact old receipts", async () => {
  const f = await fixture();
  try {
    const current = await exported(f.db);
    assert.deepEqual(
      { ...current, receipts: {} },
      { ...f.archive.state, receipts: {} },
    );
    assert.deepEqual(
      (
        await f.db.query<any>(
          "select state,revision::text as revision from joumble.quiz_engine_state",
        )
      ).rows[0],
      f.archive,
    );
    assert.deepEqual(
      (await f.store.loadGame(f.sid)).game,
      f.archive.state.games[0],
    );
    assert.deepEqual(
      await f.command("create_session", f.legacyPayload, f.legacyId),
      f.legacyResult,
    );
    const metadata = (
      await f.db.query<any>(
        "select legacy_revision::text as legacy_revision,bootstrapped,source_counts,legacy_sha256=encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') as digest from joumble.quiz_partitioned_meta",
        [JSON.stringify(f.archive.state)],
      )
    ).rows[0];
    assert.equal(metadata.legacy_revision, f.archive.revision);
    assert.equal(metadata.bootstrapped, true);
    assert.equal(metadata.digest, true);
    assert.deepEqual(metadata.source_counts, {
      activities: 1,
      games: 1,
      players: 2,
      answers: 2,
    });
  } finally {
    await f.db.close();
  }
});

test("partitioned answer writes only one answer/header and no immutable content or other players", async () => {
  const f = await fixture();
  try {
    await audit(f.db);
    const id = crypto.randomUUID();
    const changed = await f.answer("b", 1, id);
    assert.equal(changed.answer?.revision, 2);
    assert.deepEqual(await counts(f.db), {
      quiz_partitioned_games: 1,
      quiz_partitioned_answers: 1,
      quiz_partitioned_meta: 2,
      quiz_command_receipts: 1,
    });
    await f.db.exec("truncate joumble.a2_write_audit");
    assert.deepEqual(await f.answer("b", 1, id), changed);
    assert.deepEqual(await counts(f.db), {});
    const head = (await f.store.head()).storageRevision;
    await f.answer("b", 2);
    assert.deepEqual(await counts(f.db), { quiz_command_receipts: 1 });
    assert.equal((await f.store.head()).storageRevision, head);
    await f.db.exec("truncate joumble.a2_write_audit");
    for (let i = 0; i < 20; i++) await f.answer(i % 2 === 0 ? "a" : "b", 2 + i);
    assert.deepEqual(await counts(f.db), {
      quiz_partitioned_games: 20,
      quiz_partitioned_answers: 20,
      quiz_partitioned_meta: 40,
      quiz_command_receipts: 20,
    });
    assert.ok(
      Number(
        (
          await f.db.query<any>(
            "select max(row_bytes) as max_bytes from joumble.a2_write_audit",
          )
        ).rows[0].max_bytes,
      ) < 4096,
    );
    assert.deepEqual(
      (
        await f.db.query<any>(
          "select state,revision::text as revision from joumble.quiz_engine_state",
        )
      ).rows[0],
      f.archive,
    );
  } finally {
    await f.db.close();
  }
});

test("partitioned invalid bootstrap aborts the entire migration without modifying the source", async () => {
  const db = await database();
  try {
    await db.exec(scoped);
    const malformed = {
      activities: [],
      games: [
        {
          id: crypto.randomUUID(),
          code: "INVALID1",
          workspaceId: crypto.randomUUID(),
          activityId: crypto.randomUUID(),
          players: [],
        },
      ],
      receipts: {},
      futureRoot: { keep: true },
    };
    await db.query("update joumble.quiz_engine_state set state=$1::jsonb", [
      JSON.stringify(malformed),
    ]);
    const before = (
      await db.query<any>(
        "select state,revision::text as revision from joumble.quiz_engine_state",
      )
    ).rows[0];
    await assert.rejects(db.exec(partitioned), /partitioned_invalid_game/);
    await db.exec("rollback");
    assert.deepEqual(
      (
        await db.query<any>(
          "select state,revision::text as revision from joumble.quiz_engine_state",
        )
      ).rows[0],
      before,
    );
    assert.equal(
      (
        await db.query<any>(
          "select to_regclass('joumble.quiz_partitioned_meta') as relation",
        )
      ).rows[0].relation,
      null,
    );
  } finally {
    await db.close();
  }
});

test("partitioned migration rerun never reimports stale archive and export/reopen preserves new commands", async () => {
  const f = await fixture();
  let reopened: PGlite | undefined;
  try {
    const id = crypto.randomUUID().toUpperCase();
    const receipt = await f.answer("b", 1, id);
    await f.command("create_session", { activityId: f.activity.activityId });
    const before = await exported(f.db),
      head = await f.store.head();
    await audit(f.db);
    await f.db.exec(partitioned);
    assert.deepEqual(await exported(f.db), before);
    assert.equal((await f.store.head()).storageRevision, head.storageRevision);
    assert.deepEqual(await counts(f.db), {});
    reopened = new PGlite({ loadDataDir: await f.db.dumpDataDir() });
    assert.deepEqual(await exported(reopened), before);
    const restored = new QuizService(
      scopedPostgresQuizStore(reopened, { clock: f.clock }),
      quizAccessHooks,
    );
    const s = await restored.snapshot(f.sid, f.players[0]);
    assert.equal(s.participant?.answer?.choiceId, "b");
    assert.deepEqual(
      await restored.command(
        f.players[0],
        "answer",
        {
          sessionId: f.sid,
          phaseRevision: s.session.phaseRevision,
          questionId: s.session.currentQuestionId,
          choiceId: "b",
          expectedAnswerRevision: 1,
        },
        id,
      ),
      receipt,
    );
  } finally {
    await reopened?.close();
    await f.db.close();
  }
});

test("partitioned runtime denies legacy/global writes and physical/export privileges", async () => {
  const f = await fixture();
  try {
    const rights = (
      await f.db.query<any>(`select
   has_function_privilege('joumble_runtime','joumble.quiz_engine_load()','EXECUTE') legacy_load,
   has_function_privilege('joumble_runtime','joumble.quiz_engine_save(jsonb)','EXECUTE') legacy_save,
   has_function_privilege('joumble_runtime','joumble.quiz_partitioned_export()','EXECUTE') export,
   has_function_privilege('joumble_runtime','joumble.quiz_partitioned_write_game(jsonb,boolean)','EXECUTE') physical_write,
   has_function_privilege('joumble_runtime','joumble.quiz_scoped_head(boolean)','EXECUTE') head,
   has_function_privilege('authenticated','joumble.quiz_scoped_load(jsonb)','EXECUTE') client_load,
   has_table_privilege('joumble_runtime','joumble.quiz_partitioned_answers','SELECT') direct
  `)
    ).rows[0];
    assert.deepEqual(rights, {
      legacy_load: false,
      legacy_save: false,
      export: false,
      physical_write: false,
      head: true,
      client_load: false,
      direct: false,
    });
    const rls = (
      await f.db.query<any>(
        "select count(*)::integer n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='joumble' and c.relname like 'quiz_partitioned_%' and c.relkind='r' and c.relrowsecurity",
      )
    ).rows[0].n;
    assert.equal(rls, 6);
    await assert.rejects(
      f.db.query("update joumble.quiz_engine_state set state=state"),
      /partitioned_legacy_read_only/,
    );
    await assert.rejects(
      f.db.exec("truncate joumble.quiz_engine_state"),
      /partitioned_legacy_read_only/,
    );
    await assert.rejects(
      f.db.exec("truncate joumble.quiz_partitioned_answers"),
      /partitioned_maintenance_required/,
    );
    assert.deepEqual(
      (
        await f.db.query<any>(
          "select state,revision::text as revision from joumble.quiz_engine_state",
        )
      ).rows[0],
      f.archive,
    );
  } finally {
    await f.db.close();
  }
});

test("partitioned scoped commit refuses a partial player/answer view without losing durable history", async () => {
  const f = await fixture();
  try {
    const before = await exported(f.db);
    const loaded = await f.store.loadGame(f.sid);
    const game = structuredClone(loaded.game);
    game.players.pop();
    const commit = (g: unknown) =>
      f.db.query(
        "select joumble.quiz_scoped_commit($1::jsonb,$2::jsonb,$3::bigint)",
        [
          JSON.stringify({ kind: "game", key: f.sid }),
          JSON.stringify({ activities: [], games: [g] }),
          loaded.storageRevision,
        ],
      );
    await assert.rejects(commit(game), /invalid_scope/);
    const game2 = structuredClone(loaded.game);
    delete game2.players[1].answers["unmapped-history"];
    await assert.rejects(commit(game2), /invalid_scope/);
    assert.deepEqual(await exported(f.db), before);
    assert.equal(
      (await f.store.head()).storageRevision,
      loaded.storageRevision,
    );
  } finally {
    await f.db.close();
  }
});

test("partitioned direct small-row change bumps storage head and invalidates cached reads", async () => {
  const f = await fixture();
  try {
    const before = await f.store.loadGame(f.sid);
    await f.db.query(
      "update joumble.quiz_partitioned_answers set body=jsonb_set(body,'{choiceId}','\"b\"') where game_id=$1 and player_id=$2 and question_id='q1'",
      [f.sid, before.game.players[0].id],
    );
    assert.equal(
      (await f.store.head()).storageRevision,
      before.storageRevision + 1,
    );
    assert.equal(
      (await f.store.loadGame(f.sid)).game.players[0].answers.q1.choiceId,
      "b",
    );
  } finally {
    await f.db.close();
  }
});

test("multiple selections survive the partitioned migration, retries, clearing, reveal and scoring", async () => {
  const f = await fixture(true);
  try {
    const player = f.players[0];
    const initial = await f.service.snapshot(f.sid, player);
    assert.equal(initial.question?.selectionMode, "multiple");
    assert.equal(initial.correction, null);
    assert.deepEqual(initial.participant?.answer?.choiceIds, ["a"]);
    assert.doesNotMatch(
      JSON.stringify(initial),
      /correctChoice|explanation|Shared reason|Hidden distractor/,
    );
    const projection = await f.service.snapshot(f.sid, null, true);
    assert.doesNotMatch(
      JSON.stringify(projection),
      /correctChoice|choiceIds|Shared reason|Hidden distractor/,
    );
    await assert.rejects(f.answer("a", 1), /invalid_choice/);
    await assert.rejects(f.answer(["a", "a"], 1), /invalid_choice/);
    await assert.rejects(f.answer(["unknown"], 1), /invalid_choice/);
    const emptied = await f.answer([], 1);
    assert.equal(emptied.answer?.revision, 2);
    assert.equal((await f.service.snapshot(f.sid, host)).responseCount, 0);
    f.advance(500);
    const id = crypto.randomUUID();
    const exact = await f.answer(["b", "a"], 2, id);
    assert.deepEqual(exact.answer?.choiceIds, ["a", "b"]);
    assert.deepEqual(await f.answer(["b", "a"], 2, id), exact);
    f.advance(400);
    assert.deepEqual((await f.answer(["a", "b"], 3)).answer, exact.answer);
    await assert.rejects(f.answer(["a"], 2), /conflict_answer/);
    for (const [actor, choiceIds] of [
      [f.players[1], ["a"]],
      [f.players[2], ["a", "b", "c"]],
    ] as const) {
      await f.service.command(
        actor,
        "answer",
        {
          sessionId: f.sid,
          questionId: "q1",
          phaseRevision: initial.session.phaseRevision,
          expectedAnswerRevision: 0,
          choiceIds,
        },
        crypto.randomUUID(),
      );
    }
    f.store.clearCache();
    assert.deepEqual(
      (await f.service.snapshot(f.sid, player)).participant?.answer,
      exact.answer,
    );
    await f.control("close_question");
    await assert.rejects(f.answer(["a"], 3), /closed/);
    const reveal = await f.service.snapshot(f.sid, player);
    assert.deepEqual(reveal.correction?.correctChoiceIds, ["a", "b"]);
    assert.equal(reveal.correction?.explanation, "Shared reason");
    assert.doesNotMatch(JSON.stringify(reveal), /Hidden distractor/);
    assert.equal(reveal.participant?.result?.score, 1);
    assert.equal(reveal.participant?.result?.correctElapsedMs, 500);
    const { participants } = await f.service.results(host, f.sid);
    assert.deepEqual(
      participants.map((p) => p.score),
      [1, 0, 0],
    );
    assert.deepEqual(participants[0].answers[0].choiceIds, ["a", "b"]);
    assert.equal(participants[0].answers[0].choiceLabel, "A: 4 · B: 5");
    assert.equal(participants[0].answers[0].choiceText, "4 · 5");
  } finally {
    await f.db.close();
  }
});

test("partitioned quiz stores and invalidates participant recovery across read coordination", async () => {
  const f = await fixture();
  try {
    const previous = f.players[0];
    const next = { id: crypto.randomUUID(), kind: "participant" as const };
    const personal = await f.service.snapshot(f.sid, previous);
    const returnCode = personal.participant!.returnCode!;
    assert.ok(returnCode);
    await assert.rejects(
      f.store.transaction(
        async ({ state }) => {
          state.games[0].players[0].actorId = next.id;
        },
        { scope: { kind: "game", key: f.sid } },
      ),
      /invalid_scope/,
    );
    const outcome = await f.service.command(
      next,
      "recover_participation",
      {
        sessionId: f.sid,
        name: personal.participant!.name,
        returnCode,
      },
      crypto.randomUUID(),
    );
    assert.equal(outcome.participantId, personal.participant?.id);
    f.store.clearCache();
    await assert.rejects(f.service.snapshot(f.sid, previous), /forbidden/);
    const successor = await f.service.snapshot(f.sid, next);
    assert.equal(
      successor.participant?.answer?.choiceId,
      personal.participant?.answer?.choiceId,
    );
    assert.notEqual(successor.participant?.returnCode, returnCode);
    const stored = (await f.store.loadGame(f.sid)).game;
    assert.equal(stored.participationTransfers?.[0].from, previous.id);
    assert.equal(stored.participationTransfers?.[0].to, next.id);
  } finally {
    await f.db.close();
  }
});

test("a finished partitioned quiz corrects the podium and CSV with private audit and undo", async () => {
  const f = await fixture();
  try {
    const [ranked, duplicate] = f.players;
    const publicView = () => f.service.snapshot(f.sid, null, true);
    const initial = await publicView();
    const keepId = (await f.service.snapshot(f.sid, duplicate)).participant!.id;
    const removeId = (await f.service.snapshot(f.sid, ranked)).participant!.id;
    const pair = { keepId, removeId };
    const act = async (
      action: string,
      payload = {},
      actor = host,
      requestId = crypto.randomUUID(),
    ) => {
      const s = (await f.service.snapshot(f.sid, host)).session;
      return f.service.command(
        actor,
        action,
        {
          sessionId: f.sid,
          phaseRevision: s.phaseRevision,
          driverEpoch: s.driverEpoch,
          questionId: s.currentQuestionId,
          ...payload,
        },
        requestId,
      );
    };
    await f.control("close_question");
    const provisional = (await act("preview_participant_merge", pair))
      .mergePreview!;
    await f.control("next");
    const current = (await f.store.loadGame(f.sid)).game;
    f.advance(20_000);
    await f.service.presence(f.sid, current.projectionLease!);
    await f.control("heartbeat");
    await f.service.tickSession(f.sid, null, current.schedulerEpoch ?? 0);
    const before = await publicView();
    assert.equal(before.session.phase, "finished");
    assert.equal(
      (await f.service.results(host, f.sid)).participants[0].score,
      1,
    );
    const viewer = { id: OTHER, kind: "organizer" as const };
    const { workspaceId } = current;
    await f.db.query("select joumble.quiz_register_identity($1,'organizer')", [
      OTHER,
    ]);
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3)",
      [
        workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: false, results: true }),
      ],
    );
    const viewerSnapshot = await f.service.snapshot(f.sid, viewer);
    assert.equal(viewerSnapshot.control?.canMergeParticipants, false);
    await assert.rejects(
      act("preview_participant_merge", pair, viewer),
      /forbidden/,
    );
    await assert.rejects(
      act("merge_participants", { ...pair, token: provisional.token }),
      /conflict_participant/,
    );
    const outsider = { id: crypto.randomUUID(), kind: "participant" as const };
    for (const action of ["request_participation", "recover_participation"])
      await assert.rejects(
        f.service.command(
          outsider,
          action,
          { sessionId: f.sid, name: "Player 0" },
          crypto.randomUUID(),
        ),
        /closed/,
      );
    await assert.rejects(
      f.service.command(
        outsider,
        "join",
        { code: initial.session.code, name: "Late" },
        crypto.randomUUID(),
      ),
      /closed/,
    );
    await assert.rejects(f.answer("b", 1), /closed/);
    await f.db.query(
      "update joumble.quiz_members set permissions=$3 where workspace_id=$1 and user_id=$2",
      [
        workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: true, results: false }),
      ],
    );
    await act("claim_driver", {}, viewer);
    const ownerConsole = (await f.service.snapshot(f.sid, host)).control;
    assert.equal(ownerConsole?.canDrive, false);
    assert.equal(ownerConsole?.canMergeParticipants, true);
    const preview = (await act("preview_participant_merge", pair))
      .mergePreview!;
    assert.equal(preview.totalPoints, 1);
    const mergePayload = { ...pair, token: preview.token };
    const requestId = crypto.randomUUID();
    const mergedResult = await act(
      "merge_participants",
      mergePayload,
      host,
      requestId,
    );
    assert.deepEqual(
      await act("merge_participants", mergePayload, host, requestId),
      mergedResult,
    );
    const merged = await publicView();
    assert.equal(merged.session.revision, before.session.revision + 2);
    assert.deepEqual(
      merged.leaderboard.map(({ id, score, rank }) => [id, score, rank]),
      [[keepId, 1, 1]],
    );
    const detail = await f.service.results(host, f.sid);
    const csv = quizResultsCsv(detail);
    assert.match(csv, /"Player 1","false","1","1"/);
    assert.doesNotMatch(csv, /Player 0/);
    assert.doesNotMatch(
      JSON.stringify(merged) + JSON.stringify(detail),
      /rankingBefore/,
    );
    const mergeId = (await f.service.snapshot(f.sid, host)).control
      ?.latestMergeId;
    const undoRequest = crypto.randomUUID();
    const undo = await act(
      "undo_participant_merge",
      { mergeId },
      viewer,
      undoRequest,
    );
    assert.deepEqual(
      await act("undo_participant_merge", { mergeId }, viewer, undoRequest),
      undo,
    );
    assert.deepEqual((await publicView()).leaderboard, before.leaderboard);
    assert.match(
      quizResultsCsv(await f.service.results(host, f.sid)),
      /"Player 0","false","1","1"/,
    );
    f.store.clearCache();
    const audit = (await f.store.loadGame(f.sid)).game.participationMerges!;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].actorId, HOST);
    assert.equal(audit[0].undoneBy, OTHER);
    assert.deepEqual(audit[0].rankingBefore, before.leaderboard);
    assert.deepEqual(audit[0].rankingBeforeUndo, merged.leaderboard);
    await act("archive_session", { expectedRevision: undo.revision });
    await assert.rejects(act("preview_participant_merge", pair), /closed/);
  } finally {
    await f.db.close();
  }
});
