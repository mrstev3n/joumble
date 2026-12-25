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
import { validateQuizShape } from "../worker/quiz/validation.ts";
import {
  defaultQuizSettings,
  quizLaunchSettings,
  type QuizContent,
  type QuizSettings,
} from "../shared/quiz.ts";

const owner: QuizActor = { id: HOST, kind: "organizer" };
const player: QuizActor = {
  id: "20000000-0000-4000-8000-000000000001",
  kind: "participant",
};

function content(settings: Partial<QuizSettings> = {}, n = 2): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: "Quiz",
    description: "",
    settings: {
      ...defaultQuizSettings,
      countdownSeconds: 0,
      jokers: ["hint"],
      ...settings,
    },
    questions: Array.from({ length: n }, (_, i) => ({
      id: "q" + i,
      internalTitle: "",
      text: "Question " + i,
      hint: "Indice",
      media: [],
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

async function fixture(c: QuizContent) {
  const db = await database();
  let now = Date.parse("2026-12-06T10:00:00Z");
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
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Launch tests')",
    [workspaceId, HOST],
  );
  const cmd = (action: string, p: Record<string, unknown>, actor = owner) =>
    service.command(actor, action, p, crypto.randomUUID());
  const a = await cmd("save_activity", { workspaceId, content: c });
  const sid = (await cmd("create_session", { activityId: a.activityId }))
    .sessionId!;
  const snapshot = (actor: QuizActor | null = owner) =>
    actor ? service.snapshot(sid, actor) : service.snapshot(sid, null, true);
  const control = async (
    action: string,
    extra: Record<string, unknown> = {},
  ) => {
    const s = await snapshot();
    return cmd(action, {
      sessionId: sid,
      phaseRevision: s.session.phaseRevision,
      driverEpoch: s.session.driverEpoch,
      questionId: s.session.currentQuestionId,
      ...extra,
    });
  };
  const join = async () =>
    cmd(
      "join",
      { code: (await snapshot()).session.code, name: "Player" },
      player,
    );
  const answer = async (choiceId: string) => {
    const s = await snapshot();
    return cmd(
      "answer",
      {
        sessionId: sid,
        questionId: s.session.currentQuestionId,
        phaseRevision: s.session.phaseRevision,
        choiceId,
        expectedAnswerRevision: 0,
      },
      player,
    );
  };
  return {
    db,
    service,
    sid,
    cmd,
    snapshot,
    control,
    join,
    answer,
    move: async (ms: number) => {
      now += ms;
      await control("heartbeat");
      await service.tick();
    },
  };
}

test("launch settings are validated and applied over the prepared game", () => {
  const c = content();
  c.settings = quizLaunchSettings(c.settings, {
    delivery: "remote",
    assessment: true,
  });
  assert.equal(c.settings.delivery, "remote");
  assert.equal(c.settings.assessment, true);
  validateQuizShape(c);
  const room = quizLaunchSettings(c.settings, {
    delivery: "room",
    assessment: false,
  });
  assert.equal("delivery" in room, false, "in the room stays the default");
  assert.equal("assessment" in room, false);
  for (const invalid of [{ delivery: "paper" }, { assessment: "yes" }]) {
    const bad = content();
    Object.assign(bad.settings, invalid);
    assert.throws(() => validateQuizShape(bad), /invalid_payload/);
  }
});

test("a remote game starts and runs without a room screen and has no player on stage", async () => {
  const f = await fixture(content({ delivery: "remote" }));
  try {
    await f.control("open");
    const me = await f.join();
    assert.equal((await f.snapshot(player)).session.delivery, "remote");
    await assert.rejects(
      f.control("stage", { participantId: me.participantId }),
      /invalid_state/,
    );
    await f.control("start");
    await f.service.tick();
    assert.equal((await f.snapshot()).session.phase, "question");
    // No projection heartbeat at all: the game keeps running.
    await f.move(5_000);
    await f.move(5_000);
    await f.move(5_000);
    const s = await f.snapshot();
    assert.equal(s.session.paused, false);
    await f.control("pause");
    await f.control("resume");
    assert.equal((await f.snapshot()).session.paused, false);
  } finally {
    await f.db.close();
  }
});

test("a game in the room still waits for its room screen", async () => {
  const f = await fixture(content());
  try {
    await f.control("open");
    await assert.rejects(f.control("start"), /conflict_projection/);
  } finally {
    await f.db.close();
  }
});

test("an assessment withholds corrections, ranks and jokers until the results, and counts page leaves", async () => {
  const f = await fixture(content({ delivery: "remote", assessment: true }, 1));
  try {
    await f.control("open");
    const me = await f.join();
    await assert.rejects(
      f.control("stage", { participantId: me.participantId }),
      /invalid_state/,
    );
    const leave = () => f.cmd("page_left", { sessionId: f.sid }, player);
    await leave();
    await f.control("start");
    await f.service.tick();
    let phone = await f.snapshot(player);
    assert.equal(phone.session.assessment, true);
    assert.equal(phone.session.leaderboardVisible, false);
    assert.equal(phone.participant?.jokers, undefined, "no joker");
    await leave();
    await leave();
    await f.answer("a");
    await f.control("close_question");
    phone = await f.snapshot(player);
    const room = await f.snapshot(null);
    const console = await f.snapshot();
    assert.equal(phone.session.phase, "reveal");
    assert.equal(phone.correction, null);
    assert.equal(room.correction, null);
    assert.equal(JSON.stringify(phone).includes("SECRET_"), false);
    assert.equal(phone.participant?.result, null);
    assert.deepEqual(phone.leaderboard, []);
    assert.deepEqual(room.leaderboard, []);
    assert.equal(console.correction?.correctChoiceId, "a");
    assert.equal(console.leaderboard.length, 1);
    await f.control("next");
    phone = await f.snapshot(player);
    assert.equal(phone.session.phase, "results");
    assert.equal(phone.participant?.result?.score, 1, "score at the results");
    assert.deepEqual(phone.leaderboard, [], "never a shared ranking");
    await leave();
    const results = await f.service.results(owner, f.sid);
    // Leaves in the lobby or at the results are not counted: only open questions are.
    assert.equal(results.participants[0].pageLeaves, 2);
  } finally {
    await f.db.close();
  }
});

test("page leaves are refused outside an assessment", async () => {
  const f = await fixture(content({ delivery: "remote" }));
  try {
    await f.control("open");
    await f.join();
    await assert.rejects(
      f.cmd("page_left", { sessionId: f.sid }, player),
      /invalid_state/,
    );
  } finally {
    await f.db.close();
  }
});

test("a phone played remotely also plays the room screen's sounds", async () => {
  const { createQuizCueTracker } =
    await import("../src/features/quiz-play/quiz-audio.ts");
  const frame = {
    surface: "participant" as const,
    roundIndex: 0,
    receipt: 0,
    paused: false,
  };
  const remote = createQuizCueTracker();
  remote({ ...frame, phase: "countdown", seconds: 3, remote: true });
  assert.deepEqual(
    remote({ ...frame, phase: "question", seconds: 20, remote: true }).map(
      (c) => c.cue,
    ),
    ["launch"],
  );
  const room = createQuizCueTracker();
  room({ ...frame, phase: "countdown", seconds: 3 });
  assert.deepEqual(room({ ...frame, phase: "question", seconds: 20 }), []);
});

test("the results export adds page leaves only for an assessment", async () => {
  const { quizResultsCsv } =
    await import("../src/features/quiz-control/results.ts");
  const data = {
    serverNow: "2026-12-06T10:00:00Z",
    session: {
      id: "s",
      title: "Quiz",
      phase: "finished" as const,
      interrupted: false,
      contentRevision: 1,
    },
    rounds: [],
    participants: [
      {
        id: "p",
        name: "P",
        excluded: false,
        score: 1,
        correctElapsedMs: 10,
        rank: 1,
        answers: [],
      },
    ],
  };
  assert.equal(quizResultsCsv(data).includes("sorties_de_page"), false);
  data.participants[0] = { ...data.participants[0], pageLeaves: 3 } as never;
  const csv = quizResultsCsv(data);
  assert.match(csv, /sorties_de_page/);
  assert.match(csv, /,"3"\r?\n?$/);
});
