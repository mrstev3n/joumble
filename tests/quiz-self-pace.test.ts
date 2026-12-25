import { test } from "node:test";
import assert from "node:assert/strict";
import { database, HOST } from "./db/database.ts";
import { QuizService } from "../worker/quiz/service.ts";
import {
  postgresQuizStore,
  type QuizActor,
  type QuizStore,
} from "../worker/quiz/store.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import {
  quizLaunchIssues,
  validateQuizShape,
} from "../worker/quiz/validation.ts";
import { visibleQuizMedia } from "../worker/quiz-media/visibility.ts";
import {
  defaultQuizSettings,
  type QuizContent,
  type QuizSelfPace,
} from "../shared/quiz.ts";

const owner: QuizActor = { id: HOST, kind: "organizer" };
const ana: QuizActor = {
  id: "20000000-0000-4000-8000-000000000011",
  kind: "participant",
};
const ben: QuizActor = {
  id: "20000000-0000-4000-8000-000000000012",
  kind: "participant",
};
const START = Date.parse("2026-12-06T10:00:00Z");
const HOUR = 3_600_000;

function content(selfPace: Partial<QuizSelfPace> = {}, n = 3): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: "Révision",
    description: "",
    settings: {
      ...defaultQuizSettings,
      answerSeconds: 20,
      jokers: ["hint"],
      pace: "self",
      selfPace: { timer: "question", correction: "each", ...selfPace },
    },
    questions: Array.from({ length: n }, (_, i) => ({
      id: "q" + i,
      internalTitle: "",
      text: "Question " + i,
      media: [{ id: "img" + i, version: 1, alt: "" }],
      imageDisplay: "tiles" as const,
      choices: ["a", "b"].map((id) => ({
        id,
        text: id.toUpperCase(),
        media: [],
        explanation: "",
        explanationMedia: [],
      })),
      correctChoiceId: "a",
      explanation: "SECRET_" + i,
      explanationMedia: [],
      timing: {},
    })),
  };
}

async function fixture(c = content()) {
  const db = await database();
  let now = START;
  const base = postgresQuizStore(db);
  const store: QuizStore = {
    transaction: (fn) =>
      base.transaction((tx) => {
        tx.now = now;
        return fn(tx);
      }),
  };
  const service = new QuizService(
    store,
    // Media checks are covered elsewhere; these fictitious refs are not stored.
    { ...quizAccessHooks, validateMedia: async () => {} },
  );
  const workspaceId = crypto.randomUUID();
  await db.query("select joumble.quiz_register_identity($1,'organizer')", [
    HOST,
  ]);
  await db.query(
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Rythme libre')",
    [workspaceId, HOST],
  );
  const cmd = (action: string, p: Record<string, unknown>, actor = owner) =>
    service.command(actor, action, p, crypto.randomUUID());
  const a = await cmd("save_activity", { workspaceId, content: c });
  const sid = (await cmd("create_session", { activityId: a.activityId }))
    .sessionId!;
  const organizer = () => service.snapshot(sid, owner);
  const control = async (
    action: string,
    extra: Record<string, unknown> = {},
  ) => {
    const s = await organizer();
    return cmd(action, {
      sessionId: sid,
      phaseRevision: s.session.phaseRevision,
      driverEpoch: s.session.driverEpoch,
      questionId: s.session.currentQuestionId,
      ...extra,
    });
  };
  const join = async (actor: QuizActor, name: string) => {
    const s = await organizer();
    return cmd("join", { code: s.session.code, name }, actor);
  };
  const mine = (actor: QuizActor) => service.snapshot(sid, actor);
  const self = (actor: QuizActor, action: string, extra = {}) =>
    cmd(action, { sessionId: sid, ...extra }, actor);
  const answer = async (actor: QuizActor, choiceId: string) => {
    const s = await mine(actor);
    return self(actor, "self_answer", { questionId: s.question!.id, choiceId });
  };
  const next = async (actor: QuizActor) => {
    const s = await mine(actor);
    return self(actor, "self_next", { questionId: s.question!.id });
  };
  const openWindow = async (closesAt = START + 2 * HOUR) => {
    await control("set_closes_at", {
      closesAt: new Date(closesAt).toISOString(),
    });
    await control("open");
  };
  return {
    service,
    sid,
    cmd,
    control,
    organizer,
    join,
    mine,
    self,
    answer,
    next,
    openWindow,
    move: (ms: number) => {
      now += ms;
    },
  };
}

test("self-paced settings are validated with the rest of the content", () => {
  validateQuizShape(content());
  validateQuizShape(content({ closesAt: "2026-12-07T18:00:00.000Z" }));
  for (const bad of [
    { timer: "always" },
    { correction: "never" },
    { closesAt: "tomorrow" },
  ])
    assert.throws(
      () => validateQuizShape(content(bad as Partial<QuizSelfPace>)),
      /invalid_payload/,
    );
  const unknownPace = content();
  (unknownPace.settings as { pace: string }).pace = "turbo";
  assert.throws(() => validateQuizShape(unknownPace), /invalid_payload/);
});

test("a self-paced game opens only with a window end and refuses conducting", async () => {
  const f = await fixture();
  await assert.rejects(f.control("open"), /invalid_content/);
  await assert.rejects(
    f.control("set_closes_at", {
      closesAt: new Date(START + 30_000).toISOString(),
    }),
    /invalid_payload/,
  );
  await f.openWindow();
  const s = await f.organizer();
  assert.equal(s.session.phase, "lobby");
  assert.equal(s.session.deadline, null);
  assert.equal(
    s.session.selfPace?.closesAt,
    new Date(START + 2 * HOUR).toISOString(),
  );
  for (const action of ["start", "pause", "next", "close_question", "stage"])
    await assert.rejects(f.control(action), /invalid_state/);
  await f.join(ana, "Ana");
  await assert.rejects(
    f.cmd(
      "answer",
      {
        sessionId: f.sid,
        questionId: "q0",
        phaseRevision: s.session.phaseRevision,
        choiceId: "a",
        expectedAnswerRevision: 0,
      },
      ana,
    ),
    /closed/,
  );
});

test("each participant runs alone, with the correction after each answer", async () => {
  const f = await fixture();
  await f.openWindow();
  await f.join(ana, "Ana");
  await f.join(ben, "Ben");

  let s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "intro");
  assert.equal(s.question, null);

  await f.self(ana, "self_start");
  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "question");
  assert.equal(s.question?.id, "q0");
  assert.equal(s.correction, null);
  assert.equal(
    s.participant?.self?.questionDeadline,
    new Date(START + 20_000).toISOString(),
  );
  // The phone sees the image plainly: no room animates its tiles.
  assert.equal(s.question?.imageDisplay, undefined);
  assert.equal(s.question?.media.length, 1);
  assert.ok(visibleQuizMedia(s, { id: "img0", version: 1 }));
  assert.ok(!visibleQuizMedia(s, { id: "img1", version: 1 }));
  assert.doesNotMatch(JSON.stringify(s), /SECRET_|correctChoiceId":"a/);
  assert.equal(s.participant?.jokers, undefined);

  f.move(4000);
  const a = await f.answer(ana, "a");
  assert.equal(a.answer?.elapsedMs, 4000);
  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "feedback");
  assert.equal(s.correction?.correctChoiceId, "a");
  assert.equal(s.correction?.explanation, "SECRET_0");
  await assert.rejects(f.answer(ana, "b"), /conflict_answer/);

  await f.next(ana);
  s = await f.mine(ana);
  assert.equal(s.question?.id, "q1");
  assert.equal(s.participant?.self?.index, 1);

  // Ben has not started: his phone still shows the introduction.
  assert.equal((await f.mine(ben)).participant?.self?.status, "intro");

  await f.answer(ana, "b");
  await f.next(ana);
  await f.answer(ana, "a");
  await f.next(ana);
  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "done");
  assert.equal(s.participant?.self?.score, 2);
  assert.equal(s.participant?.self?.maxScore, 3);
  assert.equal(s.participant?.self?.rank, undefined);
  assert.equal(s.participant?.result, null);
  assert.equal(s.leaderboard.length, 0);
  assert.deepEqual(
    s.participant?.self?.review?.map((item) => item.status),
    ["correct", "incorrect", "correct"],
  );

  const o = await f.organizer();
  assert.deepEqual(
    o.control?.selfProgress?.map((row) => [row.status, row.index, row.score]),
    [
      ["done", 3, 2],
      ["waiting", 0, 0],
    ],
  );
  assert.equal(o.leaderboard[0].name, "Ana");
  assert.deepEqual(o.selfCounts, { started: 1, finished: 1 });
});

test("the personal clock survives a reload and refuses a late answer", async () => {
  const f = await fixture();
  await f.openWindow();
  await f.join(ana, "Ana");
  await f.self(ana, "self_start");
  f.move(15_000);
  // A repeated start is harmless and never restarts the question.
  await f.self(ana, "self_start");
  let s = await f.mine(ana);
  assert.equal(
    s.participant?.self?.questionDeadline,
    new Date(START + 20_000).toISOString(),
  );
  f.move(6_100);
  await assert.rejects(f.answer(ana, "a"), /closed/);
  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "feedback");
  assert.equal(s.participant?.self?.expired, true);
  await f.next(ana);
  assert.equal((await f.mine(ana)).question?.id, "q1");
});

test("with the correction at closing, answers move on at once and the recap waits", async () => {
  const f = await fixture(content({ correction: "closed" }, 2));
  await f.openWindow();
  await f.join(ana, "Ana");
  await f.self(ana, "self_start");
  await f.answer(ana, "a");
  let s = await f.mine(ana);
  assert.equal(s.question?.id, "q1");
  assert.equal(s.correction, null);
  await f.answer(ana, "a");
  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "done");
  assert.equal(s.participant?.self?.review, undefined);
  assert.doesNotMatch(JSON.stringify(s), /SECRET_/);

  await f.control("stop");
  s = await f.mine(ana);
  assert.equal(s.session.phase, "finished");
  assert.equal(s.participant?.self?.rank, 1);
  assert.equal(s.participant?.self?.review?.length, 2);
  assert.equal(s.leaderboard[0].score, 2);
});

test("the window end closes the game and freezes runs in progress", async () => {
  const f = await fixture();
  await f.openWindow(START + HOUR);
  await f.join(ana, "Ana");
  await f.join(ben, "Ben");
  await f.self(ana, "self_start");
  await f.answer(ana, "a");
  await f.control("set_closes_at", {
    closesAt: new Date(START + 2 * HOUR).toISOString(),
  });
  f.move(HOUR + 1000);
  await f.service.tick();
  assert.equal((await f.organizer()).session.phase, "lobby");
  f.move(HOUR);
  await f.service.tick();
  const o = await f.organizer();
  assert.equal(o.session.phase, "finished");
  assert.deepEqual(
    o.control?.selfProgress?.map((row) => row.status),
    // Ana is stopped where she was; Ben never started.
    ["done", "waiting"],
  );
  await assert.rejects(f.self(ben, "self_start"), /closed/);
  const results = await f.service.results(owner, f.sid);
  assert.equal(results.rounds.length, 3);
  assert.deepEqual(
    results.participants.map((p) => [p.name, p.score, p.rank]),
    [
      ["Ana", 1, 1],
      ["Ben", 0, 2],
    ],
  );
});

test("an answer after the window end is refused even before the alarm runs", async () => {
  const f = await fixture(content({ timer: "none" }));
  await f.openWindow(START + HOUR);
  await f.join(ana, "Ana");
  await f.self(ana, "self_start");
  f.move(HOUR);
  await assert.rejects(f.answer(ana, "a"), /closed/);
  await f.service.tick();
  assert.equal((await f.organizer()).session.phase, "finished");
});

test("without a clock, equal scores share their rank", async () => {
  const f = await fixture(content({ timer: "none", correction: "end" }, 1));
  await f.openWindow();
  await f.join(ana, "Ana");
  await f.join(ben, "Ben");
  await f.self(ana, "self_start");
  await f.self(ben, "self_start");
  assert.equal((await f.mine(ana)).participant?.self?.questionDeadline, null);
  f.move(5000);
  await f.answer(ana, "a");
  f.move(60_000);
  await f.answer(ben, "a");
  await f.control("stop");
  const o = await f.organizer();
  assert.deepEqual(
    o.leaderboard.map((r) => r.rank),
    [1, 1],
  );
});

function typedContent(): QuizContent {
  const base = content({}, 0);
  const item = (id: string, text: string, pair?: string) => ({
    id,
    text,
    media: [],
    explanation: "",
    explanationMedia: [],
    ...(pair ? { pair: { id: "p-" + id, text: pair } } : {}),
  });
  const q = (id: string, extra: Partial<QuizContent["questions"][number]>) => ({
    id,
    internalTitle: "",
    text: "Question " + id,
    media: [],
    choices: [],
    correctChoiceId: null,
    explanation: "",
    explanationMedia: [],
    timing: {},
    ...extra,
  });
  return {
    ...base,
    settings: { ...base.settings, jokers: [] },
    questions: [
      q("order", {
        questionType: "order",
        choices: [item("r", "Rouge"), item("v", "Vert"), item("b", "Bleu")],
      }),
      q("match", {
        questionType: "match",
        choices: [
          item("chat", "Chat", "Chaton"),
          item("lion", "Lion", "Lionceau"),
        ],
      }),
      q("short", { questionType: "short", acceptedAnswers: ["Lyon"] }),
    ],
  };
}

test("orderings, matchings and short answers run at each participant's pace", async () => {
  const f = await fixture(typedContent());
  await f.openWindow();
  await f.join(ana, "Ana");
  await f.self(ana, "self_start");

  let s = await f.mine(ana);
  assert.equal(s.question?.questionType, "order");
  assert.equal(s.correction, null);
  await assert.rejects(
    f.self(ana, "self_answer", { questionId: "order", choiceId: "r" }),
    /invalid_choice/,
  );
  // R, B, V: one item in place out of three.
  await f.self(ana, "self_answer", {
    questionId: "order",
    order: ["r", "b", "v"],
  });
  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "feedback");
  assert.deepEqual(s.correction?.correctOrder, ["r", "v", "b"]);
  assert.equal(s.correction?.placedCounts, undefined, "no shares of others");
  await assert.rejects(
    f.self(ana, "self_answer", { questionId: "order", order: ["r", "v", "b"] }),
    /conflict_answer/,
  );
  await f.next(ana);

  s = await f.mine(ana);
  assert.equal(s.question?.questionType, "match");
  assert.equal(s.question?.pairs?.length, 2);
  await f.self(ana, "self_answer", {
    questionId: "match",
    order: ["p-chat", "p-lion"],
  });
  await f.next(ana);

  s = await f.mine(ana);
  assert.equal(s.question?.questionType, "short");
  assert.doesNotMatch(JSON.stringify(s), /Lyon/);
  await f.self(ana, "self_answer", { questionId: "short", text: " lyôn " });
  s = await f.mine(ana);
  assert.deepEqual(s.correction?.acceptedAnswers, ["Lyon"]);
  assert.equal(s.correction?.acceptedCount, undefined);
  await f.next(ana);

  s = await f.mine(ana);
  assert.equal(s.participant?.self?.status, "done");
  // One placed item, two pairs, the short answer: 4 points out of 6.
  assert.equal(s.participant?.self?.score, 4);
  assert.equal(s.participant?.self?.maxScore, 6);
  assert.deepEqual(
    s.participant?.self?.review?.map((r) => [r.status, r.points]),
    [
      ["partial", 1],
      ["correct", 2],
      ["correct", 1],
    ],
  );
});

test("a word cloud cannot open at each participant's pace", () => {
  const c = typedContent();
  c.questions.push({
    ...c.questions[2],
    id: "cloud",
    questionType: "wordcloud",
    acceptedAnswers: undefined,
  });
  assert.ok(
    quizLaunchIssues(c).some(
      (i) => i.path === "questions.3.questionType" && i.code === "self_pace",
    ),
  );
  c.settings = { ...c.settings, pace: "synchronized" };
  assert.ok(!quizLaunchIssues(c).some((i) => i.code === "self_pace"));
});
