import { test } from "node:test";
import assert from "node:assert/strict";
import { database, HOST, OTHER } from "./db/database.ts";
import { QuizService } from "../worker/quiz/service.ts";
import {
  postgresQuizStore,
  type QuizActor,
  type QuizStore,
} from "../worker/quiz/store.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import {
  defaultQuizSettings,
  quizAdmissionStatus,
  estimateQuizDuration,
  type QuizContent,
  type QuizSnapshot,
} from "../shared/quiz.ts";
import { LocalIdentities } from "../scripts/local-identities.ts";
import {
  validateQuizShape,
  quizLaunchIssues,
} from "../worker/quiz/validation.ts";
import { createApi } from "../worker/api.ts";
const owner: QuizActor = { id: HOST, kind: "organizer" };
const player: QuizActor = {
  id: "20000000-0000-4000-8000-000000000001",
  kind: "participant",
};
function content(n = 2): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: "Quiz",
    description: "",
    settings: { ...defaultQuizSettings, countdownSeconds: 0 },
    questions: Array.from({ length: n }, (_, i) => ({
      id: "q" + i,
      internalTitle: "PRIVATE_INTERNAL_" + i,
      text: "Question " + i,
      media: [],
      choices: [
        {
          id: "a",
          text: "A",
          media: [],
          explanation: "SECRET_A_" + i,
          explanationMedia: [],
        },
        {
          id: "b",
          text: "B",
          media: [],
          explanation: "SECRET_B_" + i,
          explanationMedia: [],
        },
      ],
      correctChoiceId: "a",
      explanation: "SECRET_CORRECT_" + i,
      explanationMedia: [],
      timing: {},
    })),
  };
}
async function fixture(c = content()) {
  const db = await database();
  let now = Date.parse("2026-10-30T10:00:00Z");
  const base = postgresQuizStore(db);
  const store: QuizStore = {
    transaction: (fn) =>
      base.transaction((tx) => {
        tx.now = now;
        return fn(tx);
      }),
  };
  const service = new QuizService(store, quizAccessHooks),
    workspaceId = crypto.randomUUID();
  await db.query("select joumble.quiz_register_identity($1,'organizer')", [
    HOST,
  ]);
  await db.query(
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Quiz tests')",
    [workspaceId, HOST],
  );
  const cmd = (
    action: string,
    p: Record<string, unknown>,
    actor = owner,
    id: string = crypto.randomUUID(),
  ) => service.command(actor, action, p, id);
  const a = await cmd("save_activity", { workspaceId, content: c }),
    g = await cmd("create_session", { activityId: a.activityId });
  const sid = g.sessionId!;
  const snapshot = () => service.snapshot(sid, owner);
  const control = async (
    action: string,
    extra: Record<string, unknown> = {},
    actor = owner,
    id: string = crypto.randomUUID(),
  ) => {
    const s = await snapshot();
    return cmd(
      action,
      {
        sessionId: sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
        ...extra,
      },
      actor,
      id,
    );
  };
  let lease = "";
  const open = async () => {
    await control("open");
    lease = (await control("claim_projection")).projectionToken!;
    await service.presence(sid, lease);
  };
  const start = async () => {
    if ((await snapshot()).session.phase === "draft") await open();
    await control("start");
    await service.tick();
  };
  const move = async (ms: number) => {
    now += ms;
    await service.presence(sid, lease);
    await control("heartbeat");
    await service.tick();
  };
  const join = async (actor = player, name = "Player") => {
    const s = await snapshot();
    return cmd("join", { code: s.session.code, name }, actor);
  };
  const answer = async (
    choiceId: string,
    expectedAnswerRevision = 0,
    actor = player,
    id: string = crypto.randomUUID(),
  ) => {
    const s = await snapshot();
    return cmd(
      "answer",
      {
        sessionId: sid,
        questionId: s.session.currentQuestionId,
        phaseRevision: s.session.phaseRevision,
        choiceId,
        expectedAnswerRevision,
      },
      actor,
      id,
    );
  };
  return {
    db,
    service,
    store,
    workspaceId,
    sid,
    cmd,
    snapshot,
    control,
    start,
    open,
    move,
    join,
    answer,
    setNow: (v: number) => {
      now = v;
    },
    get now() {
      return now;
    },
  };
}
test("quiz estimate excludes final intermission, reports manual waits and inherited overrides", () => {
  const c = content(10);
  c.settings.countdownSeconds = 3;
  assert.deepEqual(estimateQuizDuration(c), {
    untilResultsSeconds: 319,
    totalSeconds: 339,
    manualStops: 10,
  });
  c.questions[0].timing = { answerSeconds: 10, progression: "automatic" };
  assert.equal(estimateQuizDuration(c).totalSeconds, 329);
  assert.equal(estimateQuizDuration(c).manualStops, 9);
});
test("quiz persistent engine: revisioned last choice, retries, pause/deadline and phase privacy", async () => {
  const f = await fixture();
  try {
    await f.open();
    await f.join();
    await f.start();
    const before = await f.service.snapshot(f.sid, null, true);
    assert.equal(before.session.driverId, null);
    assert.equal(before.question?.id, "q0");
    assert.equal(before.correction, null);
    const wire = JSON.stringify(before);
    assert.ok(!wire.includes("SECRET"));
    assert.ok(!wire.includes("Question 1"));
    assert.ok(!wire.includes("PRIVATE_INTERNAL"));
    assert.deepEqual(
      before.leaderboard.map((r) => r.score),
      [0],
    );
    const a = await f.answer("a");
    await f.move(1000);
    const bid = crypto.randomUUID();
    const b = await f.answer("b", 1, player, bid);
    assert.equal(b.answer?.revision, 2);
    await assert.rejects(f.answer("a", 1), /conflict_answer/);
    assert.deepEqual(await f.answer("b", 1, player, bid), b);
    await f.move(1000);
    const end = await f.answer("a", 2);
    assert.equal(end.answer?.elapsedMs, 2000);
    assert.equal(end.answer?.revision, 3);
    await f.move(500);
    const same = await f.answer("a", 3);
    assert.equal(same.answer?.elapsedMs, 2000);
    assert.equal(same.answer?.revision, 3);
    const s = await f.snapshot();
    assert.equal(s.responseCount, 1);
    assert.deepEqual(
      s.leaderboard.map((r) => r.score),
      [0],
    );
    await f.control("pause");
    await assert.rejects(f.answer("b", 3), /closed/);
    f.setNow(f.now + 10000);
    await f.service.presence(
      f.sid,
      (await f.control("claim_projection")).projectionToken!,
    );
    await f.control("resume");
    await f.control("close_question");
    const revealed = await f.service.snapshot(f.sid, player);
    assert.equal(revealed.correction?.correctChoiceId, "a");
    assert.equal(revealed.participant?.answer?.choiceId, "a");
    assert.equal(revealed.leaderboard[0].score, 1);
    assert.equal(revealed.leaderboard[0].correctElapsedMs, 2000);
    await assert.rejects(f.answer("b", 3), /closed/);
    const restored = new QuizService(f.store, quizAccessHooks);
    assert.equal(
      (await restored.snapshot(f.sid, player)).participant?.answer?.choiceId,
      "a",
    );
  } finally {
    await f.db.close();
  }
});
test("quiz draft save/open validation, immutable copy, duplicate next and driver epoch", async () => {
  const draft = content(0),
    f = await fixture(draft);
  try {
    await assert.rejects(f.control("open"), /invalid_content/);
    const c = content();
    await f.cmd("save_session", {
      sessionId: f.sid,
      expectedRevision: 1,
      content: c,
    });
    await f.start();
    await assert.rejects(
      f.cmd("save_session", {
        sessionId: f.sid,
        expectedRevision: 2,
        content: content(3),
      }),
      /invalid_state/,
    );
    const snapshot = await f.snapshot();
    const payload = {
      sessionId: f.sid,
      phaseRevision: snapshot.session.phaseRevision,
      driverEpoch: snapshot.session.driverEpoch,
      questionId: snapshot.session.currentQuestionId,
    };
    await assert.rejects(f.cmd("next", payload), /invalid_state/);
    await f.control("close_question");
    const s = await f.snapshot(),
      p = {
        sessionId: f.sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
      };
    const results = await Promise.allSettled([
      f.cmd("next", p),
      f.cmd("next", p),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await f.snapshot()).session.roundIndex, 0);
    // Explicit permission grant and relay; old driver remains an organizer but is rejected.
    await f.db.query("select joumble.quiz_register_identity($1,'organizer')", [
      OTHER,
    ]);
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3)",
      [
        f.workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: true, results: true }),
      ],
    );
    await f.control("claim_driver", {}, { id: OTHER, kind: "organizer" });
    await assert.rejects(f.control("pause"), /conflict_driver/);
    assert.equal((await f.snapshot()).session.pauseReason, "driver_changed");
  } finally {
    await f.db.close();
  }
});
test("quiz avatars persist across reconnection and follow existing visibility boundaries", async () => {
  const quiz = content(1);
  quiz.settings.showInterimLeaderboard = false;
  const f = await fixture(quiz);
  try {
    await f.open();
    const code = (await f.snapshot()).session.code;
    const avatar = { emoji: "whale", color: "sky" };
    for (const invalid of [
      null,
      { emoji: "unlisted", color: "sky" },
      { emoji: "whale", color: "#fff" },
    ]) {
      await assert.rejects(
        f.cmd("join", { code, name: "Al", avatar: invalid }, player),
        /invalid_avatar/,
      );
    }
    const first = await f.cmd(
      "join",
      { code, name: "Al", avatar: { ...avatar, unused: "discarded" } },
      player,
    );
    const restoredService = new QuizService(f.store, quizAccessHooks);
    const personal = (await restoredService.snapshot(f.sid, player))
      .participant!;
    assert.deepEqual(personal.avatar, avatar);
    assert.deepEqual(personal.result?.avatar, avatar);
    assert.deepEqual(
      (await restoredService.snapshot(f.sid, null, true)).leaderboard,
      [],
    );
    assert.deepEqual(
      (await f.snapshot()).control?.participants[0].avatar,
      avatar,
    );
    const resumed = await f.cmd(
      "join",
      { code, name: "Other", avatar: { emoji: "lion", color: "sun" } },
      player,
    );
    assert.equal(resumed.participantId, first.participantId);
    assert.equal(resumed.snapshot?.participant?.name, "Al");
    assert.deepEqual(resumed.snapshot?.participant?.avatar, avatar);
    const legacy = { id: crypto.randomUUID(), kind: "participant" as const };
    await f.join(legacy, "Un avatar ancien");
    assert.equal(
      (await restoredService.snapshot(f.sid, legacy)).participant?.avatar,
      undefined,
    );
    await f.start();
    await f.control("close_question");
    await f.control("next");
    const publicRanks = (await restoredService.snapshot(f.sid, null, true))
      .leaderboard;
    assert.deepEqual(
      publicRanks.find((r) => r.id === first.participantId)?.avatar,
      avatar,
    );
    const results = await restoredService.results(owner, f.sid);
    assert.deepEqual(
      results.participants.find((p) => p.id === first.participantId)?.avatar,
      avatar,
    );
  } finally {
    await f.db.close();
  }
});
test("quiz automatic progression, no final intermission, cancellation and complete ties", async () => {
  const c = content(1);
  c.settings = {
    ...c.settings,
    progression: "automatic",
    answerSeconds: 5,
    revealSeconds: 2,
    finalSeconds: 1,
  };
  const f = await fixture(c);
  try {
    await f.open();
    await f.join();
    const other = { id: crypto.randomUUID(), kind: "participant" as const };
    await f.join(other, "Second");
    await f.start();
    await f.answer("a");
    await f.answer("a", 0, other);
    await f.move(5000);
    const s = await f.snapshot();
    assert.equal(s.session.phase, "reveal");
    assert.deepEqual(
      s.leaderboard.map((x) => x.rank),
      [1, 1],
    );
    assert.deepEqual(
      s.leaderboard.map((x) => x.score),
      [1, 1],
    );
    await f.control("cancel_question");
    const afterCancel = await f.service.snapshot(f.sid, player);
    assert.deepEqual(afterCancel.correction, {
      correctChoiceId: null,
      explanation: "",
      explanationMedia: [],
      choices: [],
      cancelled: true,
    });
    assert.deepEqual(
      (await f.snapshot()).leaderboard.map((x) => x.score),
      [0, 0],
    );
    await f.move(2000);
    assert.equal((await f.snapshot()).session.phase, "results");
    await f.move(1000);
    assert.equal((await f.snapshot()).session.phase, "finished");
  } finally {
    await f.db.close();
  }
});
test("quiz capacity/admission/reentry/exclusion and restart pause are persisted atomically", async () => {
  const c = content();
  c.settings.capacity = 1;
  const f = await fixture(c);
  try {
    await f.open();
    const actors = [
      player,
      { id: crypto.randomUUID(), kind: "participant" as const },
    ];
    const joined = await Promise.allSettled(
      actors.map((a, i) => f.join(a, "P" + i)),
    );
    assert.equal(joined.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal((await f.snapshot()).participantCount, 1);
    await f.start();
    const admitted = joined[0].status === "fulfilled" ? actors[0] : actors[1];
    await f.control("set_admission", { admissionOpen: false });
    await f.join(admitted);
    const p = (await f.service.snapshot(f.sid, admitted)).participant!;
    await f.control("exclude", { participantId: p.id });
    await assert.rejects(f.join(admitted), /forbidden/);
    assert.deepEqual((await f.snapshot()).leaderboard, []);
    await f.service.restart();
    assert.equal((await f.snapshot()).session.pauseReason, "server_restarted");
  } finally {
    await f.db.close();
  }
});
test("a late player answers only the current round and admissions lock when results begin", async () => {
  const c = content();
  c.settings.capacity = 2;
  const f = await fixture(c);
  const late = { id: crypto.randomUUID(), kind: "participant" as const };
  const extra = { id: crypto.randomUUID(), kind: "participant" as const };
  try {
    await f.open();
    await f.join();
    await f.start();
    assert.equal(quizAdmissionStatus(await f.snapshot()), "open");
    await f.answer("a");
    await f.control("close_question");
    await f.control("next");
    await f.move(c.settings.intermissionSeconds * 1000);
    const second = await f.snapshot();
    assert.equal(second.session.currentQuestionId, "q1");
    await f.control("set_admission", { admissionOpen: false });
    await assert.rejects(f.join(late, "Retardataire"), /closed/);
    await f.control("set_admission", { admissionOpen: true });
    const joined = await f.join(late, "Retardataire");
    assert.equal(joined.snapshot?.question?.id, "q1");
    assert.equal(joined.snapshot?.participant?.answer, null);
    assert.equal(quizAdmissionStatus(await f.snapshot()), "full");
    await assert.rejects(f.join(extra, "Supplémentaire"), /full/);
    await assert.rejects(
      f.cmd(
        "answer",
        {
          sessionId: f.sid,
          questionId: "q0",
          phaseRevision: second.session.phaseRevision,
          expectedAnswerRevision: 0,
          choiceId: "a",
        },
        late,
      ),
      /conflict_revision/,
    );
    await f.answer("a", 0, late);
    assert.equal((await f.snapshot()).responseCount, 1);
    await f.control("close_question");
    await assert.rejects(f.answer("b", 1, late), /closed/);
    await f.control("next");
    const standing = (await f.service.results(owner, f.sid)).participants.find(
      (p) => p.id === joined.participantId,
    )!;
    assert.equal(standing.score, 1);
    assert.deepEqual(
      standing.answers.map((a) => [a.status, a.score]),
      [
        ["unanswered", 0],
        ["correct", 1],
      ],
    );
    assert.equal(quizAdmissionStatus(await f.snapshot()), "closed");
    assert.equal((await f.snapshot()).session.admissionOpen, false);
    await assert.rejects(
      f.control("set_admission", { admissionOpen: true }),
      /invalid_state/,
    );
    await assert.rejects(f.join(extra, "Supplémentaire"), /closed/);
    assert.equal((await f.join(late)).participantId, joined.participantId);
    await assert.rejects(
      f.control("exclude", { participantId: joined.participantId }),
      /invalid_state/,
    );
    await f.move(c.settings.finalSeconds * 1000);
    assert.equal((await f.snapshot()).session.phase, "finished");
    await assert.rejects(f.join(extra, "Supplémentaire"), /closed/);
  } finally {
    await f.db.close();
  }
});
test("quiz unauthorized presence cannot keep scheduler live; overdue recovery never skips", async () => {
  const f = await fixture();
  try {
    await f.start();
    await assert.rejects(f.service.presence(f.sid, "visitor"), /forbidden/);
    f.setNow(f.now + 13000);
    await f.service.tick();
    const s = await f.snapshot();
    assert.equal(s.session.paused, true);
    assert.equal(s.session.phase, "question");
    assert.equal(s.session.roundIndex, 0);
    assert.equal(s.session.pauseReason, "presence_lost");
  } finally {
    await f.db.close();
  }
});
test("quiz HTTP routes preserve API origin/auth and private state boundaries", async () => {
  const f = await fixture();
  try {
    await f.start();
    const api = createApi({
      config: { configured: true, mode: "local" },
      verify: async (t) => t === "owner",
      call: async () => null,
      quiz: {
        service: f.service,
        resolve: async (t) => (t === "owner" ? owner : null),
      },
    });
    assert.equal((await api.request("/api/v1/quiz/activities")).status, 401);
    const projection = await api.request("/api/v1/quiz/projection/" + f.sid);
    assert.equal(projection.status, 200);
    assert.equal(projection.headers.get("Cache-Control"), "no-store");
    assert.ok(!JSON.stringify(await projection.json()).includes("SECRET"));
    const presence = await api.request(
      "https://example.test/api/v1/quiz/presence/" + f.sid,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.test",
        },
        body: '{"lease":"invalid"}',
      },
    );
    assert.equal(presence.status, 403);
  } finally {
    await f.db.close();
  }
});

test("quiz persistent database export/reopen preserves answers and restarts into common pause", async () => {
  const f = await fixture();
  let restored: import("@electric-sql/pglite").PGlite | undefined;
  try {
    await f.open();
    await f.join();
    await f.start();
    await f.answer("a");
    const identities = new LocalIdentities(f.db);
    await identities.initialize();
    const localToken = await identities.issue(player);
    const saved = await f.db.dumpDataDir();
    const { PGlite } = await import("@electric-sql/pglite");
    restored = new PGlite({ loadDataDir: saved });
    const reopenedIdentity = await new LocalIdentities(restored).resolve(
      localToken,
    );
    assert.deepEqual(reopenedIdentity, player);
    const reopenedApi = createApi({
      config: { configured: true, mode: "local" },
      verify: async (token) =>
        Boolean(await new LocalIdentities(restored!).resolve(token)),
      call: (name, args) =>
        import("./db/database.ts").then(({ rpc }) =>
          rpc(restored!, player.id, name, args),
        ),
    });
    assert.equal(
      (
        await reopenedApi.request("/api/v1/profile", {
          headers: { Authorization: "Bearer " + localToken },
        })
      ).status,
      200,
    );
    await restored.query(
      "update joumble.local_identity_leases set expires_at=clock_timestamp()-interval '1 second' where actor_id=$1",
      [player.id],
    );
    assert.equal(await new LocalIdentities(restored).resolve(localToken), null);
    const service = new QuizService(
      postgresQuizStore(restored),
      quizAccessHooks,
    );
    await service.restart();
    const s = await service.snapshot(f.sid, player);
    assert.equal(s.session.paused, true);
    assert.equal(s.session.pauseReason, "server_restarted");
    assert.equal(s.session.remainingMs, 20000);
    assert.equal(s.participant?.answer?.choiceId, "a");
    assert.equal(s.participant?.answer?.revision, 1);
  } finally {
    await restored?.close();
    await f.db.close();
  }
});
test("quiz server deadline closes before scheduler tick; pause time excluded from a real changed choice", async () => {
  const f = await fixture();
  try {
    await f.open();
    await f.join();
    await f.start();
    const a = await f.answer("a");
    assert.equal(a.answer?.elapsedMs, 0);
    await f.move(1000);
    await f.control("pause");
    f.setNow(f.now + 10000);
    const lease = (await f.control("claim_projection")).projectionToken!;
    await f.service.presence(f.sid, lease);
    await f.control("resume");
    f.setNow(f.now + 2000);
    const b = await f.answer("b", 1);
    assert.equal(b.answer?.elapsedMs, 3000);
    const deadline = Date.parse((await f.snapshot()).session.deadline!);
    f.setNow(deadline);
    await assert.rejects(f.answer("a", 2), /closed/);
    assert.equal((await f.snapshot()).session.phase, "question");
  } finally {
    await f.db.close();
  }
});
test("quiz driver replay after relay is refused; results hold is durable and history remains", async () => {
  const f = await fixture(content(1));
  try {
    await f.open();
    await f.join();
    await f.start();
    await f.control("close_question");
    const s = await f.snapshot();
    const id = crypto.randomUUID(),
      p = {
        sessionId: f.sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
      };
    await f.cmd("heartbeat", p, owner, id);
    await f.db.query("select joumble.quiz_register_identity($1,'organizer')", [
      OTHER,
    ]);
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3)",
      [
        f.workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: true, results: true }),
      ],
    );
    const other = { id: OTHER, kind: "organizer" as const };
    await f.control("claim_driver", {}, other);
    await assert.rejects(f.cmd("heartbeat", p, owner, id), /conflict_driver/);
    const lease = (await f.control("claim_projection", {}, other))
      .projectionToken!;
    await f.service.presence(f.sid, lease);
    await f.control("resume", {}, other);
    await f.control("next", {}, other);
    await f.control("hold", {}, other);
    assert.equal((await f.snapshot()).session.deadline, null);
    assert.equal((await f.snapshot()).session.hold, true);
    await f.control("release_hold", {}, other);
    assert.ok((await f.snapshot()).session.deadline);
  } finally {
    await f.db.close();
  }
});

test("quiz content rejects inherited dictionary keys before any answer can be acknowledged", () => {
  for (const id of ["constructor", "toString", "__proto__"]) {
    const c = content();
    c.questions[0].id = id;
    assert.throws(() => validateQuizShape(c), /invalid_payload/);
  }
  const normal = content();
  normal.questions[0].id = "q-normal";
  assert.doesNotThrow(() => validateQuizShape(normal));
});

test("quiz animate-only selects a safe catalogue, creates and configures a draft without preparation secrets", async () => {
  const f = await fixture();
  try {
    const animator = { id: OTHER, kind: "organizer" as const };
    await f.db.query("select joumble.quiz_register_identity($1,'organizer')", [
      OTHER,
    ]);
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3)",
      [
        f.workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: true, results: false }),
      ],
    );
    const listing = await f.service.listing(animator);
    assert.deepEqual(listing.activities, []);
    assert.equal(listing.activitySummaries[0].ready, true);
    assert.ok(!JSON.stringify(listing).includes("SECRET"));
    assert.ok(!JSON.stringify(listing).includes("correctChoiceId"));
    const activityId = listing.activitySummaries[0].id;
    await assert.rejects(f.service.activity(animator, activityId), /forbidden/);
    const created = await f.cmd("create_session", { activityId }, animator),
      sid = created.sessionId!;
    assert.equal(created.snapshot?.control?.canDrive, true);
    const setup = await f.service.setup(animator, sid);
    assert.equal(setup.workspaceId, f.workspaceId);
    assert.deepEqual(
      estimateQuizDuration(setup),
      estimateQuizDuration(content()),
    );
    const wire = JSON.stringify(setup);
    assert.ok(!wire.includes("SECRET"));
    assert.ok(!wire.includes("correctChoiceId"));
    assert.ok(!wire.includes('"choices"'));
    assert.ok(!wire.includes("explanation"));
    await assert.rejects(f.service.content(animator, sid), /forbidden/);
    const payload = {
      sessionId: sid,
      expectedRevision: setup.revision,
      title: "Hosted quiz",
      description: setup.description,
      settings: { ...setup.settings, answerSeconds: 15 },
      questions: [...setup.questions].reverse().map((q) => ({
        id: q.id,
        timing: { answerSeconds: 7 },
        correctChoiceId: "b",
        explanation: "INJECTED",
      })),
    };
    const requestId = crypto.randomUUID();
    const configured = await f.cmd(
      "configure_session",
      payload,
      animator,
      requestId,
    );
    assert.equal(configured.revision, 2);
    assert.deepEqual(
      await f.cmd("configure_session", payload, animator, requestId),
      configured,
    );
    const saved = await f.service.content(owner, sid);
    assert.equal(saved.content.questions[0].id, "q1");
    assert.equal(saved.content.questions[0].correctChoiceId, "a");
    assert.equal(saved.content.questions[0].explanation, "SECRET_CORRECT_1");
    assert.equal(saved.content.settings.answerSeconds, 15);
    assert.equal(saved.content.questions[0].timing.answerSeconds, 7);
    await assert.rejects(
      f.cmd(
        "save_session",
        { sessionId: sid, expectedRevision: 2, content: content() },
        animator,
      ),
      /forbidden/,
    );
    const bad = {
      ...payload,
      expectedRevision: 2,
      questions: [payload.questions[0], payload.questions[0]],
    };
    await assert.rejects(
      f.cmd("configure_session", bad, animator),
      /invalid_payload/,
    );
    const s = await f.service.snapshot(sid, animator);
    await f.cmd(
      "open",
      {
        sessionId: sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
      },
      animator,
    );
    await assert.rejects(f.service.setup(animator, sid), /invalid_state/);
    await assert.rejects(
      f.cmd("configure_session", { ...payload, expectedRevision: 2 }, animator),
      /invalid_state/,
    );
    await f.db.query(
      "update joumble.quiz_members set revoked_at=clock_timestamp() where workspace_id=$1 and user_id=$2",
      [f.workspaceId, OTHER],
    );
    await assert.rejects(
      f.cmd("configure_session", payload, animator, requestId),
      /forbidden/,
    );
  } finally {
    await f.db.close();
  }
});

test("quiz media fit survives the frozen copy and public serialization strips unknown metadata", async () => {
  const mediaId = crypto.randomUUID(),
    c = content(1);
  c.questions[0].media = [
    {
      id: mediaId,
      version: 1,
      alt: "Image",
      fit: "cover",
      privateExtra: "HIDDEN_MEDIA_PROPERTY",
    } as import("../shared/quiz.ts").QuizMediaRef,
  ];
  const f = await fixture(c);
  try {
    const { readFile } = await import("node:fs/promises"),
      { validateMediaBytes } =
        await import("../worker/quiz-media/validation.ts");
    const bytes = await readFile(
      new URL("./fixtures/quiz-media/red.png", import.meta.url),
    );
    const metadata = await validateMediaBytes(bytes, "image/png");
    await f.db.transaction(async (tx) => {
      await tx.query("select set_config('joumble.actor_id',$1,true)", [HOST]);
      await tx.query("select public.joumble_quiz_media('import',$1::jsonb)", [
        JSON.stringify({
          workspaceId: f.workspaceId,
          id: mediaId,
          importId: mediaId,
          name: "red.png",
          base64: bytes.toString("base64"),
          ...metadata,
        }),
      ]);
    });
    await f.start();
    const s = await f.service.snapshot(f.sid, null, true);
    assert.equal(s.question?.media[0].fit, "cover");
    assert.ok(!JSON.stringify(s).includes("HIDDEN_MEDIA_PROPERTY"));
    const activity = (await f.service.listing(owner)).activities[0];
    c.questions[0].media[0].fit = "contain";
    await f.cmd("save_activity", {
      id: activity.id,
      workspaceId: f.workspaceId,
      expectedRevision: activity.revision,
      content: c,
    });
    assert.equal(
      (await f.service.snapshot(f.sid, null, true)).question?.media[0].fit,
      "cover",
    );
    const invalid = content();
    invalid.questions[0].media = [
      {
        id: mediaId,
        version: 1,
        alt: "Image",
        fit: "stretch",
      } as unknown as import("../shared/quiz.ts").QuizMediaRef,
    ];
    assert.throws(() => validateQuizShape(invalid), /invalid_payload/);
  } finally {
    await f.db.close();
  }
});

test("question image display withholds the image until its time and gives every screen the same tile order", async () => {
  const { quizTileOrder } = await import("../worker/quiz/service.ts");
  const { visibleQuizMedia } =
    await import("../worker/quiz-media/visibility.ts");
  const order = quizTileOrder("session:q0", 25);
  assert.deepEqual(order, quizTileOrder("session:q0", 25));
  assert.deepEqual(
    [...order].sort((a, b) => a - b),
    Array.from({ length: 25 }, (_, i) => i),
  );
  assert.notDeepEqual(order, quizTileOrder("session:q1", 25));
  for (const display of ["hidden", "tiles", "blur"] as const) {
    const mediaId = crypto.randomUUID(),
      c = content(1),
      q = c.questions[0];
    q.mediaMode = "images";
    q.imageDisplay = display;
    if (display === "tiles") q.imageTiles = 5;
    q.media = [
      { id: mediaId, version: 1, alt: "Lieu", credit: "A. Kidjo · CC BY 4.0" },
    ];
    validateQuizShape(c);
    const f = await fixture(c);
    try {
      const { readFile } = await import("node:fs/promises"),
        { validateMediaBytes } =
          await import("../worker/quiz-media/validation.ts");
      const bytes = await readFile(
        new URL("./fixtures/quiz-media/red.png", import.meta.url),
      );
      const metadata = await validateMediaBytes(bytes, "image/png");
      await f.db.transaction(async (tx) => {
        await tx.query("select set_config('joumble.actor_id',$1,true)", [HOST]);
        await tx.query("select public.joumble_quiz_media('import',$1::jsonb)", [
          JSON.stringify({
            workspaceId: f.workspaceId,
            id: mediaId,
            importId: mediaId,
            name: "red.png",
            base64: bytes.toString("base64"),
            ...metadata,
          }),
        ]);
      });
      await f.open();
      await f.join();
      await f.start();
      const phone = await f.service.snapshot(f.sid, player);
      const room = await f.service.snapshot(f.sid, null, true);
      const console = await f.snapshot();
      const ref = { id: mediaId, version: 1 };
      assert.equal(phone.question?.imageDisplay, display);
      assert.deepEqual(phone.question?.media, []);
      assert.equal(visibleQuizMedia(phone, ref), false);
      assert.equal(room.question?.media.length, display === "hidden" ? 0 : 1);
      assert.equal(visibleQuizMedia(room, ref), display !== "hidden");
      assert.equal(console.question?.media.length, 1);
      // The credit could name the person to recognise: kept until the close.
      assert.equal(console.question?.media[0].credit, undefined);
      if (display === "tiles") {
        assert.equal(room.question?.imageTiles?.size, 5);
        assert.deepEqual(
          room.question?.imageTiles?.order,
          quizTileOrder(`${f.sid}:q0`, 25),
        );
        assert.deepEqual(phone.question?.imageTiles, room.question?.imageTiles);
      } else assert.equal(room.question?.imageTiles, undefined);
      await f.control("close_question");
      const revealed = await f.service.snapshot(f.sid, player);
      assert.equal(revealed.question?.media.length, 1);
      assert.equal(revealed.question?.media[0].credit, "A. Kidjo · CC BY 4.0");
      assert.equal(visibleQuizMedia(revealed, ref), true);
    } finally {
      await f.db.close();
    }
  }
  const plain = content(1);
  plain.questions[0].imageDisplay = "hidden";
  validateQuizShape(plain);
  for (const invalid of [
    { imageDisplay: "slow" },
    { imageTiles: 4 },
  ] as const) {
    const c = content(1);
    Object.assign(c.questions[0], invalid);
    assert.throws(() => validateQuizShape(c), /invalid_payload/);
  }
});

test("quiz personal rank survives public Top1 truncation and interim hiding without leaking current correctness", async () => {
  const c = content(1);
  c.settings.leaderboardSize = 1;
  c.settings.showInterimLeaderboard = false;
  const f = await fixture(c);
  try {
    await f.open();
    await f.join();
    const winner = { id: crypto.randomUUID(), kind: "participant" as const };
    await f.join(winner, "Winner");
    await f.start();
    await f.answer("b");
    await f.answer("a", 0, winner);
    const hiddenBefore = await f.service.snapshot(f.sid, player);
    assert.equal(hiddenBefore.session.leaderboardVisible, false);
    assert.deepEqual(hiddenBefore.leaderboard, []);
    assert.equal(hiddenBefore.participant?.result?.score, 0);
    assert.equal(hiddenBefore.participant?.result?.rank, 1);
    assert.equal(hiddenBefore.participant?.result?.correctElapsedMs, 0);
    await f.control("close_question");
    const personal = await f.service.snapshot(f.sid, player);
    assert.deepEqual(personal.leaderboard, []);
    assert.equal(personal.participant?.result?.score, 0);
    assert.equal(personal.participant?.result?.rank, 2);
    const projection = await f.service.snapshot(f.sid, null, true);
    assert.deepEqual(projection.leaderboard, []);
    assert.equal(projection.participant, undefined);
    assert.equal((await f.snapshot()).leaderboard[0].score, 1);
    await f.control("next");
    const final = await f.service.snapshot(f.sid, player);
    assert.equal(final.session.phase, "results");
    assert.equal(final.session.leaderboardVisible, true);
    assert.equal(final.leaderboard.length, 1);
    assert.equal(final.leaderboard[0].score, 1);
    assert.equal(final.participant?.result?.rank, 2);
  } finally {
    await f.db.close();
  }
});

test("quiz detailed results require current results rights, omit unrevealed rounds and preserve excluded history; explicit admission closure survives start", async () => {
  const f = await fixture();
  try {
    const viewer = { id: OTHER, kind: "organizer" as const };
    await f.db.query("select joumble.quiz_register_identity($1,'organizer')", [
      OTHER,
    ]);
    await f.db.query(
      "insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,$3)",
      [
        f.workspaceId,
        OTHER,
        JSON.stringify({ prepare: false, animate: false, results: true }),
      ],
    );
    await f.open();
    await f.join();
    assert.deepEqual((await f.service.results(viewer, f.sid)).rounds, []);
    await assert.rejects(f.service.results(player, f.sid), /forbidden/);
    await f.control("set_admission", { admissionOpen: false });
    await f.start();
    assert.equal((await f.snapshot()).session.admissionOpen, false);
    await assert.rejects(
      f.join({ id: crypto.randomUUID(), kind: "participant" }, "Late"),
      /closed/,
    );
    await f.join();
    await f.control("set_admission", { admissionOpen: true });
    await f.answer("a");
    assert.deepEqual((await f.service.results(viewer, f.sid)).rounds, []);
    await f.control("close_question");
    const results = await f.service.results(viewer, f.sid);
    assert.equal(results.rounds.length, 1);
    assert.equal(results.rounds[0].questionId, "q0");
    assert.equal(results.participants[0].answers[0].status, "correct");
    assert.equal(results.participants[0].score, 1);
    assert.ok(!JSON.stringify(results).includes("SECRET"));
    assert.ok(!JSON.stringify(results).includes("Question 1"));
    const view = await f.service.snapshot(f.sid, viewer);
    assert.equal(view.control?.canViewResults, true);
    assert.equal(view.control?.canDrive, false);
    assert.equal(view.control?.canClaimDriver, false);
    const api = createApi({
      config: { configured: true, mode: "local" },
      verify: async (t) => t === "viewer",
      call: async () => null,
      quiz: {
        service: f.service,
        resolve: async (t) => (t === "viewer" ? viewer : null),
      },
    });
    assert.equal(
      (
        await api.request("/api/v1/quiz/sessions/" + f.sid + "/results", {
          headers: { Authorization: "Bearer viewer" },
        })
      ).status,
      200,
    );
    const pid = (await f.service.snapshot(f.sid, player)).participant!.id;
    await f.control("exclude", { participantId: pid });
    const history = await f.service.results(viewer, f.sid);
    assert.equal(history.participants[0].excluded, true);
    assert.equal(history.participants[0].rank, null);
    assert.equal(history.participants[0].score, 1);
    await f.control("cancel_question");
    const cancelled = await f.service.results(viewer, f.sid);
    assert.equal(cancelled.participants[0].score, 0);
    assert.equal(cancelled.participants[0].correctElapsedMs, 0);
    assert.equal(cancelled.participants[0].answers[0].status, "cancelled");
    await f.db.query(
      "update joumble.quiz_members set revoked_at=clock_timestamp() where workspace_id=$1 and user_id=$2",
      [f.workspaceId, OTHER],
    );
    await assert.rejects(f.service.results(viewer, f.sid), /forbidden/);
  } finally {
    await f.db.close();
  }
});

test("quiz cloud adapter is opt-in and fails unavailable without its scheduler while preserving guest verification", async () => {
  const { createNeonBackend } = await import("../worker/neon.ts"),
    { issueGuest } = await import("../worker/identity.ts");
  const env = {
    NEON_DATABASE_URL: "postgresql://unused.invalid/never-contacted",
    NEON_REALTIME_URL: "wss://unused.invalid",
    NEON_REALTIME_SECRET: "test-only",
    SUPABASE_URL: "https://unused.invalid",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    GUEST_SIGNING_SECRET: "x".repeat(43),
    ENVIRONMENT: "test",
    BLOCKED_ORGANIZER_EMAIL_SHA256: "a".repeat(64),
  };
  for (const e of [
    env,
    { ...env, QUIZ_RUNTIME_ENABLED: "true" },
    {
      ...env,
      QUIZ_RUNTIME_ENABLED: "false",
      QUIZ_SCHEDULER: {
        getByName: () => {
          throw new Error("must not invoke");
        },
      },
    },
  ]) {
    const backend = createNeonBackend(e, true);
    assert.equal(backend.quiz, undefined);
    const api = createApi(backend);
    assert.equal(
      (await api.request("/api/v1/quiz/projection/test")).status,
      503,
    );
    assert.equal((await api.request("/api/v1/health")).status, 200);
  }
  const backend = createNeonBackend(
    {
      ...env,
      QUIZ_RUNTIME_ENABLED: "true",
      QUIZ_SCHEDULER: { getByName: () => ({ ensure: async () => {} }) },
    },
    true,
  );
  assert.ok(backend.quiz);
  assert.ok(backend.quizAccessMedia);
  const token = await issueGuest(env.GUEST_SIGNING_SECRET, env.ENVIRONMENT);
  assert.equal((await backend.quiz.resolve(token))?.kind, "participant");
  assert.equal(await backend.quiz.resolve("jg.invalid"), null);
});

test("resuming an expired countdown opens one full question and fences the late alarm", async () => {
  const c = content();
  c.settings.countdownSeconds = 3;
  c.questions[0].timing = { answerSeconds: 17 };
  const f = await fixture(c);
  try {
    await f.open();
    await f.join();
    const lease = (await f.control("claim_projection")).projectionToken!;
    await f.service.presence(f.sid, lease);
    await f.start();
    const oldEpoch = await f.store.transaction(
      async (tx) => tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch!,
    );
    f.setNow(f.now + 16000);
    await f.service.presence(f.sid, lease);
    await f.control("heartbeat");
    await f.service.tickSession(f.sid, null, oldEpoch);
    const paused = (await f.snapshot()).session;
    assert.equal(paused.phase, "countdown");
    assert.equal(paused.pauseReason, "scheduler_delayed");
    assert.equal(paused.remainingMs, 0);

    f.setNow(f.now + 13000);
    await assert.rejects(f.control("resume"), /conflict_projection/);
    await f.service.presence(f.sid, lease);
    const before = (await f.snapshot()).session;
    const requestId = crypto.randomUUID();
    const payload = {
      sessionId: f.sid,
      phaseRevision: before.phaseRevision,
      driverEpoch: before.driverEpoch,
      questionId: before.currentQuestionId,
    };
    const result = await f.cmd("resume", payload, owner, requestId);
    const resumed = result.snapshot!.session;
    assert.equal(resumed.phase, "question");
    assert.equal(resumed.roundIndex, 0);
    assert.equal(resumed.paused, false);
    assert.equal(resumed.phaseRevision, before.phaseRevision + 1);
    assert.equal(Date.parse(resumed.deadline!), f.now + 17000);
    assert.deepEqual(await f.cmd("resume", payload, owner, requestId), result);
    assert.equal(
      (await f.service.tickSession(f.sid, null, oldEpoch)).stale,
      true,
    );
    assert.deepEqual((await f.snapshot()).session, resumed);
    assert.equal((await f.answer("a")).answer?.choiceId, "a");
  } finally {
    await f.db.close();
  }
});

test("ordinary alarm latency keeps a live question open and never extends its answer deadline", async () => {
  const c = content(2);
  c.settings.countdownSeconds = 3;
  c.questions[0].timing = { answerSeconds: 90, progression: "manual" };
  const f = await fixture(c);
  try {
    await f.open();
    await f.join();
    const lease = (await f.control("claim_projection")).projectionToken!;
    await f.service.presence(f.sid, lease);
    await f.start();
    const epoch = await f.store.transaction(
      async (tx) => tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch!,
    );
    let checkpoint = f.now;
    const tickAfter = async (ms: number) => {
      f.setNow(f.now + ms);
      await f.service.presence(f.sid, lease);
      await f.control("heartbeat");
      const tick = await f.service.tickSession(f.sid, checkpoint, epoch);
      assert.equal(tick.continue, true);
      checkpoint = tick.now;
    };
    await tickAfter(6000);
    const question = (await f.snapshot()).session;
    assert.equal(question.phase, "question");
    assert.equal(Date.parse(question.deadline!), f.now + 90000);
    for (let i = 0; i < 9; i++) await tickAfter(9500);
    assert.equal((await f.snapshot()).session.deadline, question.deadline);
    await f.answer("a");
    f.setNow(Date.parse(question.deadline!));
    await assert.rejects(f.answer("b", 1), /closed/);
    await tickAfter(4000);
    const reveal = (await f.snapshot()).session;
    assert.equal(reveal.phase, "reveal");
    assert.equal(reveal.deadline, null);
    assert.equal(reveal.roundIndex, 0);
  } finally {
    await f.db.close();
  }
});

test("quiz session scheduler detects a missed alarm and scheduling failure persists a common pause", async () => {
  const f = await fixture();
  try {
    await f.open();
    await f.join();
    await f.start();
    const epoch = await f.store.transaction(
      async (tx) =>
        tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch ?? 0,
    );
    const first = await f.service.tickSession(f.sid, null, epoch);
    assert.equal(first.continue, true);
    f.setNow(f.now + 12001);
    const recovery = await f.service.tickSession(f.sid, first.now, epoch);
    assert.equal(recovery.continue, false);
    const paused = await f.snapshot();
    assert.equal(paused.session.pauseReason, "scheduler_delayed");
    assert.equal(paused.session.remainingMs, 20000);
    assert.equal(paused.session.roundIndex, 0);
    const lease = (await f.control("claim_projection")).projectionToken!;
    await f.service.presence(f.sid, lease);
    await f.control("resume");
    const resumedEpoch = await f.store.transaction(
      async (tx) =>
        tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch ?? 0,
    );
    assert.equal(
      (await f.service.tickSession(f.sid, null, resumedEpoch)).continue,
      true,
    );
    await f.control("pause");
    const service = new QuizService(f.store, {
        ...quizAccessHooks,
        schedule: async () => {
          throw new Error("scheduler failed");
        },
      }),
      s = await f.snapshot();
    await assert.rejects(
      service.command(
        owner,
        "resume",
        {
          sessionId: f.sid,
          phaseRevision: s.session.phaseRevision,
          driverEpoch: s.session.driverEpoch,
          questionId: s.session.currentQuestionId,
        },
        crypto.randomUUID(),
      ),
      /service_unavailable/,
    );
    assert.equal(
      (await f.snapshot()).session.pauseReason,
      "scheduler_unavailable",
    );
  } finally {
    await f.db.close();
  }
});

test("stale cloud alarm waiting for SQL cannot pause a resumed phase or overwrite its clock", async () => {
  const f = await fixture();
  try {
    await f.open();
    await f.join();
    await f.start();
    const oldEpoch = await f.store.transaction(
      async (tx) =>
        tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch ?? 0,
    );
    const checkpoint = await f.service.tickSession(f.sid, null, oldEpoch);
    let release!: () => void, waiting!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
      }),
      entered = new Promise<void>((resolve) => {
        waiting = resolve;
      });
    // The old DO alarm already captured its generation/checkpoint, but has no SQL lock yet.
    const delayedStore: QuizStore = {
      transaction: async (fn) => {
        waiting();
        await gate;
        return f.store.transaction(fn);
      },
    };
    const oldAlarm = new QuizService(delayedStore, quizAccessHooks).tickSession(
      f.sid,
      checkpoint.now,
      oldEpoch,
    );
    await entered;
    f.setNow(f.now + 1000);
    await f.control("pause");
    f.setNow(f.now + 10000);
    await f.control("resume");
    const resumed = await f.snapshot();
    assert.equal(resumed.session.paused, false);
    assert.equal(Date.parse(resumed.session.deadline!) - f.now, 19000);
    release();
    const stale = await oldAlarm;
    assert.equal(stale.stale, true);
    assert.equal(stale.continue, false);
    assert.deepEqual(await f.snapshot(), resumed);
    const newEpoch = await f.store.transaction(
      async (tx) =>
        tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch ?? 0,
    );
    assert.ok(newEpoch > oldEpoch);
    assert.equal(
      (await f.service.tickSession(f.sid, null, newEpoch)).continue,
      true,
    );
    // Reentry is not a new manual phase boundary and must not invalidate the new alarm fence.
    await f.join();
    assert.equal(
      await f.store.transaction(
        async (tx) =>
          tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch ?? 0,
      ),
      newEpoch,
    );
  } finally {
    await f.db.close();
  }
});

test("stale cloud scheduling failure cannot pause a later successful resume", async () => {
  const f = await fixture();
  try {
    await f.open();
    await f.join();
    await f.start();
    await f.control("pause");
    let release!: () => void, waiting!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
      }),
      entered = new Promise<void>((resolve) => {
        waiting = resolve;
      });
    let capturedEpoch = 0;
    const service = new QuizService(f.store, {
      ...quizAccessHooks,
      schedule: async (_id, _action, epoch) => {
        capturedEpoch = epoch;
        waiting();
        await gate;
        throw new Error("delayed scheduler failure");
      },
    });
    const s = await f.snapshot(),
      pending = service.command(
        owner,
        "resume",
        {
          sessionId: f.sid,
          phaseRevision: s.session.phaseRevision,
          driverEpoch: s.session.driverEpoch,
          questionId: s.session.currentQuestionId,
        },
        crypto.randomUUID(),
      );
    const rejection = assert.rejects(pending, /service_unavailable/);
    await entered;
    await f.control("pause");
    await f.control("resume");
    const resumed = await f.snapshot();
    assert.ok(
      (await f.store.transaction(
        async (tx) =>
          tx.state.games.find((g) => g.id === f.sid)!.schedulerEpoch ?? 0,
      )) > capturedEpoch,
    );
    release();
    await rejection;
    assert.deepEqual(await f.snapshot(), resumed);
  } finally {
    await f.db.close();
  }
});

test("multiple-choice drafts remain editable and require valid distinct answer keys at launch", () => {
  const c = content(1),
    q = c.questions[0];
  q.selectionMode = "multiple";
  q.mediaMode = "images";
  q.correctChoiceId = null;
  q.correctChoiceIds = [];
  validateQuizShape(c);
  assert.ok(
    quizLaunchIssues(c).some((i) => i.path === "questions.0.correctChoiceIds"),
  );
  q.correctChoiceIds = ["a"];
  assert.ok(
    quizLaunchIssues(c).some((i) => i.path === "questions.0.correctChoiceIds"),
  );
  for (const invalid of [
    ["a", "a"],
    ["a", "z"],
  ]) {
    q.correctChoiceIds = invalid;
    assert.throws(() => validateQuizShape(c), /invalid_payload/);
  }
  q.correctChoiceIds = ["a", "b"];
  validateQuizShape(c);
  assert.deepEqual(quizLaunchIssues(c), [
    { path: "questions.0.correctChoiceIds", code: "missing_incorrect_choice" },
  ]);
  q.choices.push({ ...q.choices[0], id: "c", text: "C" });
  assert.deepEqual(quizLaunchIssues(c), []);
  q.correctChoiceId = "a";
  assert.throws(() => validateQuizShape(c), /invalid_payload/);
  q.selectionMode = "single";
  assert.throws(() => validateQuizShape(c), /invalid_payload/);
  delete q.correctChoiceIds;
  validateQuizShape(c);
  q.mediaMode = "text";
  q.choices[0].media = [{ id: "image", version: 1, alt: "" }];
  assert.throws(() => validateQuizShape(c), /invalid_payload/);
  delete q.mediaMode;
  validateQuizShape(c);
});

test("a saved all-correct draft can be repaired before opening, and an already open legacy lobby can finish", async () => {
  const draft = content(1);
  const q = draft.questions[0];
  q.selectionMode = "multiple";
  q.correctChoiceId = null;
  q.correctChoiceIds = ["a", "b"];
  const f = await fixture(draft);
  try {
    await assert.rejects(f.control("open"), /invalid_content/);
    assert.equal((await f.snapshot()).session.phase, "draft");
    q.choices.push({ ...q.choices[0], id: "c", text: "C" });
    await f.cmd("save_session", {
      sessionId: f.sid,
      expectedRevision: 1,
      content: draft,
    });
    await f.open();
    // Recreate a lobby frozen under the former rule before resuming normal commands.
    await f.store.transaction(async (tx) => {
      const game = tx.state.games.find((g) => g.id === f.sid)!;
      game.content.questions[0].choices.pop();
    });
    await f.join();
    await f.start();
    const question = (await f.snapshot()).session;
    assert.equal(question.phase, "question");
    await f.cmd(
      "answer",
      {
        sessionId: f.sid,
        questionId: question.currentQuestionId,
        phaseRevision: question.phaseRevision,
        expectedAnswerRevision: 0,
        choiceIds: ["a", "b"],
      },
      player,
    );
    await f.control("close_question");
    assert.equal((await f.snapshot()).leaderboard[0].score, 1);
    await f.control("next");
    assert.equal((await f.snapshot()).session.phase, "results");
  } finally {
    await f.db.close();
  }
});

test("quiz participation recovery serializes duplicate names and preserves the same scored seat", async () => {
  const f = await fixture(content(1));
  const challenger: QuizActor = {
    id: crypto.randomUUID(),
    kind: "participant",
  };
  const other: QuizActor = { id: crypto.randomUUID(), kind: "participant" };
  try {
    await f.open();
    const [original, blocked] = await Promise.all([
      f.join(player, "Léa A."),
      f.join(challenger, "  LEA a. "),
    ]);
    assert.ok(original.participantId);
    assert.equal(blocked.participantId, undefined);
    assert.equal(blocked.recovery?.state, "name_taken");
    assert.equal((await f.snapshot()).participantCount, 1);
    const code = original.snapshot?.participant?.returnCode;
    assert.ok(code);
    assert.ok(!JSON.stringify(await f.snapshot()).includes(code));
    assert.ok(
      !JSON.stringify(await f.service.snapshot(f.sid, null, true)).includes(
        code,
      ),
    );

    await f.start();
    await f.answer("a");
    const login = (returnCode: string, actor = challenger) =>
      f.cmd(
        "recover_participation",
        { sessionId: f.sid, name: "léa a.", returnCode },
        actor,
      );
    assert.equal((await login("WRONG123")).recovery?.state, "invalid_code");
    assert.equal((await login(code)).participantId, original.participantId);
    await assert.rejects(f.service.snapshot(f.sid, player), /forbidden/);
    await assert.rejects(f.answer("b", 1, player), /forbidden/);
    const carried = await f.service.snapshot(f.sid, challenger);
    assert.equal(carried.participant?.answer?.choiceId, "a");
    assert.notEqual(carried.participant?.returnCode, code);
    assert.equal((await f.snapshot()).participantCount, 1);

    for (let i = 0; i < 5; i++)
      assert.equal((await login(code, other)).recovery?.state, "invalid_code");
    assert.equal(
      (await login(carried.participant!.returnCode!, other)).recovery?.state,
      "rate_limited",
    );

    const request = () =>
      f.cmd(
        "request_participation",
        { sessionId: f.sid, name: "Lea A." },
        other,
      );
    const first = (await request()).recovery!;
    assert.equal(first.state, "pending");
    assert.equal(
      (await f.snapshot()).control?.participationRequests?.[0].connected,
      true,
    );
    await assert.rejects(
      f.control("resolve_participation_request", {
        requestId: first.requestId,
        approve: true,
      }),
      /conflict_participant_active/,
    );
    await f.control("resolve_participation_request", {
      requestId: first.requestId,
      approve: false,
    });
    assert.equal(
      (
        await f.cmd(
          "request_participation",
          { sessionId: f.sid, requestId: first.requestId },
          other,
        )
      ).recovery?.state,
      "refused",
    );
    const cancelled = (await request()).recovery!;
    assert.equal(
      (
        await f.cmd(
          "cancel_participation_request",
          { sessionId: f.sid, requestId: cancelled.requestId },
          other,
        )
      ).recovery?.state,
      "cancelled",
    );
    const approved = (await request()).recovery!;
    await f.control("resolve_participation_request", {
      requestId: approved.requestId,
      approve: true,
      confirmActive: true,
    });
    assert.equal(
      (
        await f.cmd(
          "request_participation",
          { sessionId: f.sid, requestId: approved.requestId },
          other,
        )
      ).participantId,
      original.participantId,
    );
    await assert.rejects(f.service.snapshot(f.sid, challenger), /forbidden/);
    await f.control("close_question");
    assert.equal(
      (await f.service.snapshot(f.sid, other)).participant?.result?.score,
      1,
    );
  } finally {
    await f.db.close();
  }
});

test("quiz participant merge keeps the best response and can restore the prior results", async () => {
  const f = await fixture(content(1));
  const newcomer: QuizActor = { id: crypto.randomUUID(), kind: "participant" };
  try {
    await f.open();
    const keepId = (await f.join(player, "Léa")).participantId!;
    const removeId = (await f.join(newcomer, "Léa B.")).participantId!;
    await f.start();
    await f.answer("b", 0, player);
    await f.answer("a", 0, newcomer);
    await f.control("close_question");
    const { mergePreview } = await f.control("preview_participant_merge", {
      keepId,
      removeId,
    });
    assert.equal(mergePreview?.retained[0]?.points, 1);
    assert.equal(mergePreview?.totalPoints, 1);
    await f.control("merge_participants", {
      keepId,
      removeId,
      token: mergePreview?.token,
    });
    const merged = await f.snapshot();
    assert.deepEqual(
      merged.leaderboard.map((p) => [p.id, p.score]),
      [[keepId, 1]],
    );
    assert.deepEqual(
      (await f.service.results(owner, f.sid)).participants.map((p) => p.id),
      [keepId],
    );
    await assert.rejects(f.service.snapshot(f.sid, newcomer), /forbidden/);
    await f.control("undo_participant_merge", {
      mergeId: merged.control?.latestMergeId,
    });
    assert.deepEqual(
      (await f.snapshot()).leaderboard.map((p) => [p.id, p.score]),
      [
        [removeId, 1],
        [keepId, 0],
      ],
    );
    assert.equal(
      (await f.service.snapshot(f.sid, newcomer)).participant?.id,
      removeId,
    );
  } finally {
    await f.db.close();
  }
});

test("a borrowed quiz device joins a new seat without regaining the transferred seat", async () => {
  const f = await fixture(content(1));
  const successor: QuizActor = { id: crypto.randomUUID(), kind: "participant" };
  const excluded: QuizActor = { id: crypto.randomUUID(), kind: "participant" };
  try {
    await f.open();
    const joinPayload = {
      code: (await f.snapshot()).session.code,
      name: "Léa",
    };
    const oldJoinId = crypto.randomUUID();
    const original = await f.cmd("join", joinPayload, player, oldJoinId);
    const removed = await f.join(excluded, "Mina");
    await f.control("exclude", { participantId: removed.participantId });
    await assert.rejects(
      f.join(successor, " MINA "),
      /conflict_participant_name/,
    );

    await f.start();
    const staleAnswerId = crypto.randomUUID();
    await f.answer("a", 0, player, staleAnswerId);
    await f.cmd(
      "recover_participation",
      {
        sessionId: f.sid,
        name: joinPayload.name,
        returnCode: original.snapshot?.participant?.returnCode,
      },
      successor,
    );
    await assert.rejects(f.service.snapshot(f.sid, player), /forbidden/);
    const borrowed = await f.join(player, "Nino");
    assert.ok(borrowed.participantId);
    assert.notEqual(borrowed.participantId, original.participantId);
    await assert.rejects(
      f.cmd("join", joinPayload, player, oldJoinId),
      /forbidden/,
    );
    await assert.rejects(f.answer("a", 0, player, staleAnswerId), /forbidden/);

    const game = (await f.snapshot()).session;
    const response = {
      sessionId: f.sid,
      questionId: game.currentQuestionId,
      phaseRevision: game.phaseRevision,
      expectedAnswerRevision: 0,
      choiceId: "b",
    };
    await assert.rejects(
      f.cmd(
        "answer",
        { ...response, participantId: original.participantId },
        player,
      ),
      /forbidden/,
    );
    await f.cmd(
      "answer",
      { ...response, participantId: borrowed.participantId },
      player,
    );
    assert.equal(
      (await f.service.snapshot(f.sid, player)).participant?.answer?.choiceId,
      "b",
    );
    assert.equal(
      (await f.service.snapshot(f.sid, successor)).participant?.answer
        ?.choiceId,
      "a",
    );
  } finally {
    await f.db.close();
  }
});

test("a streak of three earns a joker played privately, once per question, and a cancelled question gives it back", async () => {
  const c = content(6);
  c.settings = { ...c.settings, jokers: ["hint", "fifty", "peek"] };
  for (const q of c.questions)
    q.choices.push({
      id: "c",
      text: "C",
      media: [],
      explanation: "",
      explanationMedia: [],
    });
  c.questions[4].hint = "Pensez à la première lettre";
  validateQuizShape(c);
  const f = await fixture(c);
  const other = { id: crypto.randomUUID(), kind: "participant" as const };
  const joker = async (kind: string, actor = player) => {
    const s = await f.snapshot();
    return f.cmd(
      "joker",
      {
        sessionId: f.sid,
        questionId: s.session.currentQuestionId,
        phaseRevision: s.session.phaseRevision,
        kind,
      },
      actor,
    );
  };
  const nextQuestion = async () => {
    await f.control("close_question");
    await f.control("next");
    await f.move(4000);
  };
  const mine = async (actor = player) =>
    (await f.service.snapshot(f.sid, actor)).participant?.jokers;
  try {
    await f.open();
    await f.join();
    await f.join(other, "Second");
    await f.start();
    assert.deepEqual(await mine(), {
      enabled: ["hint", "fifty", "peek"],
      reserve: 0,
      streak: 0,
      unavailable: ["hint", "peek"],
      played: null,
    });
    await assert.rejects(joker("fifty"), /joker_empty/);
    for (let i = 0; i < 3; i++) {
      await f.answer("a");
      await nextQuestion();
    }
    let state = await mine();
    assert.equal(state?.streak, 3);
    assert.equal(state?.reserve, 1);
    assert.equal((await mine(other))?.reserve, 0);
    await assert.rejects(joker("peek"), /joker_unavailable/);
    await assert.rejects(joker("double"), /joker_unavailable/);
    await joker("fifty");
    state = await mine();
    assert.equal(state?.played, "fifty");
    assert.equal(state?.reserve, 0);
    assert.equal(state?.removedChoiceIds?.length, 1);
    assert.ok(!state?.removedChoiceIds?.includes("a"));
    await assert.rejects(joker("hint"), /joker_used/);
    const room = await f.service.snapshot(f.sid, null, true);
    assert.equal(room.jokersPlayed, 1);
    assert.equal(room.participant, undefined);
    assert.equal((await mine(other))?.played, null);
    assert.equal(
      JSON.stringify(await f.service.snapshot(f.sid, other)).includes(
        state!.removedChoiceIds![0],
      ),
      true,
      "choice ids are public; only the removal is private",
    );
    assert.equal(
      (await f.service.snapshot(f.sid, other)).participant?.jokers
        ?.removedChoiceIds,
      undefined,
    );
    await f.control("cancel_question");
    state = await mine();
    assert.equal(
      state?.reserve,
      1,
      "a cancelled question gives the joker back",
    );
    assert.equal(state?.played, null);
    assert.equal(state?.streak, 3, "and leaves the streak as it was");
    await f.control("next");
    await f.move(4000);
    assert.deepEqual((await mine())?.unavailable, ["peek"]);
    await joker("hint");
    state = await mine();
    assert.equal(state?.hint, "Pensez à la première lettre");
    assert.equal(state?.reserve, 0);
    await f.answer("b");
    await nextQuestion();
    state = await mine();
    assert.equal(state?.streak, 0, "a wrong answer resets the streak");
    await f.control("close_question");
    const results = await f.service.results(owner, f.sid);
    const row = results.participants.find((p) => p.name === "Player")!;
    assert.equal(row.bestStreak, 3);
    assert.deepEqual(
      row.answers.map((a) => a.joker ?? null),
      [null, null, null, null, "hint", null],
    );
  } finally {
    await f.db.close();
  }
});

test("joker settings and hints are validated", () => {
  for (const jokers of [["hint", "hint"], ["double"], "hint"]) {
    const c = content(1);
    (c.settings as unknown as Record<string, unknown>).jokers = jokers;
    assert.throws(() => validateQuizShape(c), /invalid_payload/);
  }
  const c = content(1);
  c.questions[0].hint = "x".repeat(201);
  assert.throws(() => validateQuizShape(c), /invalid_payload/);
  c.questions[0].hint = "x".repeat(200);
  c.settings.jokers = ["peek"];
  validateQuizShape(c);
});

test("a player goes on stage only with their consent, and the room sees their choice after the reveal", async () => {
  const f = await fixture(content(2));
  const other = { id: crypto.randomUUID(), kind: "participant" as const };
  const reply = (accept: boolean, actor = player) =>
    f.cmd("stage_reply", { sessionId: f.sid, accept }, actor);
  try {
    await f.open();
    const me = await f.join();
    await f.join(other, "Second");
    await assert.rejects(reply(true), /invalid_state/);
    await f.control("stage", { participantId: me.participantId });
    assert.equal(
      (await f.service.snapshot(f.sid, null, true)).stage,
      undefined,
    );
    assert.equal((await f.snapshot()).stage?.status, "pending");
    assert.equal(
      (await f.service.snapshot(f.sid, player)).participant?.stage,
      "pending",
    );
    assert.equal(
      (await f.service.snapshot(f.sid, other)).participant?.stage,
      undefined,
    );
    await assert.rejects(reply(true, other), /invalid_state/);
    await reply(true);
    await f.start();
    let room = await f.service.snapshot(f.sid, null, true);
    assert.equal(room.stage?.status, "accepted");
    assert.equal(room.stage?.participant.name, "Player");
    assert.equal(room.stage?.answered, false);
    await f.answer("a");
    room = await f.service.snapshot(f.sid, null, true);
    assert.equal(room.stage?.answered, true);
    assert.equal(
      room.stage?.choiceIds,
      null,
      "hidden while the question is open",
    );
    assert.equal(room.stage?.points, null);
    assert.equal(
      (await f.service.snapshot(f.sid, other)).stage,
      undefined,
      "phones never receive the stage view",
    );
    await f.control("close_question");
    room = await f.service.snapshot(f.sid, null, true);
    assert.deepEqual(room.stage?.choiceIds, ["a"]);
    assert.equal(room.stage?.correct, true);
    assert.equal(room.stage?.points, 1);
    assert.equal(room.stage?.score, 1);
    assert.equal(room.stage?.rank, 1);
    assert.equal(room.stage?.streak, null);
    await reply(false);
    assert.equal(
      (await f.service.snapshot(f.sid, null, true)).stage,
      undefined,
    );
    await f.control("stage", { participantId: me.participantId });
    await reply(true);
    await f.control("exclude", { participantId: me.participantId });
    assert.equal(
      (await f.snapshot()).stage,
      undefined,
      "an excluded player leaves the stage",
    );
  } finally {
    await f.db.close();
  }
});

test("in a practice game the staged choice shows live and scores still count", async () => {
  const c = content(1);
  c.settings = { ...c.settings, practice: true };
  validateQuizShape(c);
  const f = await fixture(c);
  try {
    await f.open();
    const me = await f.join();
    await f.control("stage", { participantId: me.participantId });
    await f.cmd("stage_reply", { sessionId: f.sid, accept: true }, player);
    await f.start();
    await f.answer("a");
    let room = await f.service.snapshot(f.sid, null, true);
    assert.equal(room.stage?.practice, true);
    assert.deepEqual(room.stage?.choiceIds, ["a"]);
    await f.control("close_question");
    room = await f.service.snapshot(f.sid, null, true);
    assert.equal(room.stage?.correct, true);
    assert.equal(room.stage?.points, 1);
    assert.deepEqual(
      (await f.snapshot()).leaderboard.map((r) => r.score),
      [1],
    );
  } finally {
    await f.db.close();
  }
  const bad = content(1);
  (bad.settings as unknown as Record<string, unknown>).practice = "yes";
  assert.throws(() => validateQuizShape(bad), /invalid_payload/);
});

test("a question worth several points scores them, shows them and rejects out-of-range values", async () => {
  const c = content(1);
  c.questions[0].points = 3;
  validateQuizShape(c);
  for (const points of [0, 11, 2.5]) {
    const bad = content(1);
    bad.questions[0].points = points;
    assert.throws(() => validateQuizShape(bad));
  }
  const f = await fixture(c);
  try {
    await f.open();
    await f.join();
    await f.start();
    const open = await f.service.snapshot(f.sid, player);
    assert.equal(open.question?.points, 3);
    await f.answer("a");
    await f.control("close_question");
    const revealed = await f.service.snapshot(f.sid, player);
    assert.equal(revealed.leaderboard[0].score, 3);
  } finally {
    await f.db.close();
  }
});

test("a poll counts the votes, scores nothing and refuses a correct answer", async () => {
  const c = content(2);
  c.questions[0].questionType = "poll";
  c.questions[0].correctChoiceId = null;
  validateQuizShape(c);
  assert.deepEqual(quizLaunchIssues(c), []);
  const keyed = content(1);
  keyed.questions[0].questionType = "poll";
  assert.throws(() => validateQuizShape(keyed), /invalid_payload/);
  const multiple = content(1);
  multiple.questions[0].questionType = "truefalse";
  multiple.questions[0].selectionMode = "multiple";
  multiple.questions[0].correctChoiceId = null;
  multiple.questions[0].correctChoiceIds = ["a"];
  assert.throws(() => validateQuizShape(multiple), /invalid_payload/);
  const three = content(1);
  three.questions[0].questionType = "truefalse";
  three.questions[0].choices.push({
    ...three.questions[0].choices[1],
    id: "c",
  });
  assert.throws(() => validateQuizShape(three), /invalid_payload/);
  const f = await fixture(c);
  try {
    await f.open();
    await f.join();
    await f.start();
    const open = await f.service.snapshot(f.sid, player);
    assert.equal(open.question?.questionType, "poll");
    await f.answer("b");
    await f.control("close_question");
    const revealed = await f.service.snapshot(f.sid, player);
    assert.deepEqual(revealed.correction?.counts, { a: 0, b: 1 });
    assert.equal(revealed.correction?.correctChoiceId, null);
    assert.equal(revealed.leaderboard[0].score, 0);
  } finally {
    await f.db.close();
  }
});

test("music settings accept the three lobby tracks and a game switch only", () => {
  const c = content(1);
  c.settings.lobbyMusic = "guitar";
  c.settings.gameMusic = true;
  validateQuizShape(c);
  const bad = content(1);
  (bad.settings as { lobbyMusic?: string }).lobbyMusic = "techno";
  assert.throws(() => validateQuizShape(bad), /invalid_payload/);
  const flag = content(1);
  (flag.settings as { gameMusic?: unknown }).gameMusic = "yes";
  assert.throws(() => validateQuizShape(flag), /invalid_payload/);
});

test("the organizer's sound advice is on, off or absent", () => {
  for (const advice of ["on", "off"] as const) {
    const c = content(1);
    c.settings.soundAdvice = advice;
    validateQuizShape(c);
  }
  const bad = content(1);
  (bad.settings as { soundAdvice?: string }).soundAdvice = "loud";
  assert.throws(() => validateQuizShape(bad), /invalid_payload/);
});
