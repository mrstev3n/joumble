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
  defaultQuizSettings,
  type QuizChoice,
  type QuizContent,
  type QuizQuestion,
} from "../shared/quiz.ts";
import {
  normalizeQuizText,
  quizShuffledIds,
  quizWordCloud,
  quizWordBlocked,
} from "../shared/quiz-question-types.ts";
import {
  quizLaunchIssues,
  validateQuizShape,
} from "../worker/quiz/validation.ts";
import {
  CLOUD_HEIGHT,
  CLOUD_WIDTH,
  cloudImageMask,
  cloudShapeMask,
  layoutCloud,
} from "../src/features/quiz-play/quiz-cloud-layout.ts";

const owner: QuizActor = { id: HOST, kind: "organizer" };
const players: QuizActor[] = [1, 2, 3].map((n) => ({
  id: `20000000-0000-4000-8000-00000000000${n}`,
  kind: "participant",
}));

function choice(id: string, text: string, pair?: string): QuizChoice {
  return {
    id,
    text,
    media: [],
    explanation: "",
    explanationMedia: [],
    ...(pair ? { pair: { id: "p-" + id, text: pair } } : {}),
  };
}
function question(extra: Partial<QuizQuestion>): QuizQuestion {
  return {
    id: "q",
    internalTitle: "",
    text: "Question",
    media: [],
    choices: [],
    correctChoiceId: null,
    explanation: "",
    explanationMedia: [],
    timing: {},
    ...extra,
  };
}
const order = () =>
  question({
    id: "order",
    questionType: "order",
    choices: [choice("r", "Rouge"), choice("v", "Vert"), choice("b", "Bleu")],
  });
const match = () =>
  question({
    id: "match",
    questionType: "match",
    choices: [
      choice("chat", "Chat", "Chaton"),
      choice("lion", "Lion", "Lionceau"),
      choice("elephant", "Éléphant", "Éléphanteau"),
    ],
  });
const short = () =>
  question({
    id: "short",
    questionType: "short",
    acceptedAnswers: ["Lyon", "Lugdunum"],
  });
const cloud = () => question({ id: "cloud", questionType: "wordcloud" });

function content(...questions: QuizQuestion[]): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: "Types",
    description: "",
    settings: { ...defaultQuizSettings, countdownSeconds: 0 },
    questions,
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
  const service = new QuizService(store, quizAccessHooks);
  const workspaceId = crypto.randomUUID();
  await db.query("select joumble.quiz_register_identity($1,'organizer')", [
    HOST,
  ]);
  await db.query(
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Types')",
    [workspaceId, HOST],
  );
  const cmd = (action: string, p: Record<string, unknown>, actor = owner) =>
    service.command(actor, action, p, crypto.randomUUID());
  const a = await cmd("save_activity", { workspaceId, content: c });
  const sid = (await cmd("create_session", { activityId: a.activityId }))
    .sessionId!;
  const snapshot = (actor = owner) => service.snapshot(sid, actor);
  const control = async (action: string) => {
    const s = await snapshot();
    return cmd(action, {
      sessionId: sid,
      phaseRevision: s.session.phaseRevision,
      driverEpoch: s.session.driverEpoch,
      questionId: s.session.currentQuestionId,
    });
  };
  let lease = "";
  await control("open");
  lease = (await control("claim_projection")).projectionToken!;
  await service.presence(sid, lease);
  for (const [i, p] of players.entries())
    await cmd(
      "join",
      { code: (await snapshot()).session.code, name: "Joueur " + i },
      p,
    );
  const answer = async (actor: QuizActor, value: Record<string, unknown>) => {
    const s = await snapshot(actor);
    return cmd(
      "answer",
      {
        sessionId: sid,
        questionId: s.session.currentQuestionId,
        phaseRevision: s.session.phaseRevision,
        expectedAnswerRevision: s.participant?.answer?.revision ?? 0,
        ...value,
      },
      actor,
    );
  };
  const next = async () => {
    await control("next");
    now += 10;
    await service.presence(sid, lease);
    await control("heartbeat");
    await service.tick();
  };
  return { db, service, snapshot, control, answer, next, cmd, sid };
}

test("typed answers ignore case, accents, punctuation and spacing", () => {
  assert.equal(normalizeQuizText("  LYÔN "), "lyon");
  assert.equal(normalizeQuizText("L'Haÿ-les-Roses"), "l hay les roses");
  assert.equal(normalizeQuizText("Œuvre"), "oeuvre");
  assert.equal(normalizeQuizText("!!!"), "");
});

test("the first order is shuffled the same everywhere and never the answer", () => {
  const ids = ["a", "b"];
  for (let i = 0; i < 20; i++) {
    const shuffled = quizShuffledIds("seed" + i, ids);
    assert.notDeepEqual(shuffled, ids);
    assert.deepEqual(shuffled, quizShuffledIds("seed" + i, ids));
  }
  assert.deepEqual(quizShuffledIds("x", ["a"]), ["a"]);
});

test("the word cloud groups spellings and leaves out blocked words", () => {
  assert.deepEqual(
    quizWordCloud(["Paris", "Paris ", "paris", "Lyon", "merde", "Pâris"]),
    [
      { text: "Paris", count: 4 },
      { text: "Lyon", count: 1 },
    ],
  );
  assert.equal(quizWordBlocked("Quelle MERDE"), true);
  assert.equal(quizWordBlocked("Concert"), false);
});

test("question types validate their shape and launch rules", () => {
  validateQuizShape(content(order(), match(), short(), cloud()));
  assert.deepEqual(
    quizLaunchIssues(content(order(), match(), short(), cloud())),
    [],
  );
  const keyed = order();
  keyed.correctChoiceId = "r";
  assert.throws(() => validateQuizShape(content(keyed)), /invalid_payload/);
  const tooMany = order();
  tooMany.choices = "abcdefg".split("").map((id) => choice(id, id));
  assert.throws(() => validateQuizShape(content(tooMany)), /invalid_payload/);
  const missingPair = match();
  delete missingPair.choices[1].pair;
  assert.throws(
    () => validateQuizShape(content(missingPair)),
    /invalid_payload/,
  );
  const strayPair = order();
  strayPair.choices[0].pair = { id: "x", text: "x" };
  assert.throws(() => validateQuizShape(content(strayPair)), /invalid_payload/);
  const shortChoices = short();
  shortChoices.choices = [choice("a", "A")];
  assert.throws(
    () => validateQuizShape(content(shortChoices)),
    /invalid_payload/,
  );
  const strayAccepted = cloud();
  strayAccepted.acceptedAnswers = ["x"];
  assert.throws(
    () => validateQuizShape(content(strayAccepted)),
    /invalid_payload/,
  );
  const shaped = cloud();
  shaped.cloudShape = "butterfly";
  shaped.cloudMask = { id: "m", version: 1, alt: "" };
  validateQuizShape(content(shaped));
  const strayShape = short();
  strayShape.cloudShape = "heart";
  assert.throws(
    () => validateQuizShape(content(strayShape)),
    /invalid_payload/,
  );
  const unknownShape = cloud();
  unknownShape.cloudShape = "star" as QuizQuestion["cloudShape"];
  assert.throws(
    () => validateQuizShape(content(unknownShape)),
    /invalid_payload/,
  );
  const empty = short();
  empty.acceptedAnswers = ["  ", "?"];
  assert.deepEqual(quizLaunchIssues(content(empty)), [
    { path: "questions.0.acceptedAnswers", code: "required" },
  ]);
  const blankPair = match();
  blankPair.choices[2].pair!.text = " ";
  assert.deepEqual(quizLaunchIssues(content(blankPair)), [
    { path: "questions.0.choices.2.pair", code: "required" },
  ]);
});

test("an ordering earns a point per item in place and keeps its key private", async () => {
  const f = await fixture(content(order()));
  try {
    await f.control("start");
    await f.service.tick();
    const open = await f.snapshot(players[0]);
    assert.equal(open.question?.questionType, "order");
    const shown = open.question!.choices.map((c) => c.id);
    assert.notDeepEqual(shown, ["r", "v", "b"]);
    assert.deepEqual([...shown].sort(), ["b", "r", "v"]);
    assert.equal(open.correction, null);
    // RVB answered as R, B, V: one item in place out of three.
    await f.answer(players[0], { order: ["r", "b", "v"] });
    await f.answer(players[1], { order: ["r", "v", "b"] });
    await assert.rejects(
      f.answer(players[2], { order: ["r", "v"] }),
      /invalid_choice/,
    );
    await assert.rejects(
      f.answer(players[2], { choiceId: "r" }),
      /invalid_choice/,
    );
    await f.control("close_question");
    const revealed = await f.snapshot(players[0]);
    assert.deepEqual(revealed.correction?.correctOrder, ["r", "v", "b"]);
    assert.deepEqual(revealed.correction?.placedCounts, [2, 1, 1]);
    assert.equal(revealed.participant?.result?.score, 1);
    const scores = Object.fromEntries(
      revealed.leaderboard.map((r) => [r.name, r.score]),
    );
    assert.deepEqual(scores, { "Joueur 0": 1, "Joueur 1": 3, "Joueur 2": 0 });
    const results = await f.service.results(owner, f.sid);
    const statuses = results.participants
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => p.answers[0].status);
    assert.deepEqual(statuses, ["partial", "correct", "unanswered"]);
    assert.equal(
      results.participants[0].answers[0].choiceText,
      "Rouge > Bleu > Vert",
    );
  } finally {
    await f.db.close();
  }
});

test("a matching scores each right pair and never sends the key while open", async () => {
  const f = await fixture(content(match()));
  try {
    await f.control("start");
    await f.service.tick();
    const open = await f.snapshot(players[0]);
    assert.deepEqual(
      open.question!.choices.map((c) => c.id),
      ["chat", "lion", "elephant"],
    );
    assert.equal(JSON.stringify(open.question).includes('pair"'), false);
    const pairIds = open.question!.pairs!.map((p) => p.id);
    assert.deepEqual([...pairIds].sort(), ["p-chat", "p-elephant", "p-lion"]);
    await f.answer(players[0], {
      order: ["p-chat", "p-lion", "p-elephant"],
    });
    await f.answer(players[1], {
      order: ["p-chat", "p-elephant", "p-lion"],
    });
    await assert.rejects(
      f.answer(players[2], { order: ["chat", "lion", "elephant"] }),
      /invalid_choice/,
    );
    await f.control("close_question");
    const revealed = await f.snapshot(owner);
    assert.deepEqual(revealed.correction?.correctOrder, [
      "p-chat",
      "p-lion",
      "p-elephant",
    ]);
    assert.deepEqual(revealed.correction?.placedCounts, [2, 1, 1]);
    const scores = Object.fromEntries(
      revealed.leaderboard.map((r) => [r.name, r.score]),
    );
    assert.deepEqual(scores, { "Joueur 0": 3, "Joueur 1": 1, "Joueur 2": 0 });
  } finally {
    await f.db.close();
  }
});

test("a short answer accepts any listed spelling and hides the list until the reveal", async () => {
  const q = short();
  q.points = 2;
  const f = await fixture(content(q));
  try {
    await f.control("start");
    await f.service.tick();
    const open = await f.snapshot(players[0]);
    assert.deepEqual(open.question?.choices, []);
    assert.equal(JSON.stringify(open).includes("Lugdunum"), false);
    await f.answer(players[0], { text: "  lyôn " });
    await f.answer(players[1], { text: "Marseille" });
    await assert.rejects(
      f.answer(players[2], { text: "   " }),
      /invalid_choice/,
    );
    await assert.rejects(
      f.answer(players[2], { text: "x".repeat(81) }),
      /invalid_choice/,
    );
    const again = await f.answer(players[0], { text: "lyôn" });
    assert.equal(again.answer?.revision, 1);
    await f.control("close_question");
    const revealed = await f.snapshot(players[0]);
    assert.deepEqual(revealed.correction?.acceptedAnswers, [
      "Lyon",
      "Lugdunum",
    ]);
    assert.equal(revealed.correction?.acceptedCount, 1);
    assert.equal(revealed.participant?.result?.score, 2);
    assert.equal(revealed.participant?.answer?.text, "lyôn");
  } finally {
    await f.db.close();
  }
});

test("a word cloud gathers words, scores nothing and filters before projection", async () => {
  const f = await fixture(content(cloud(), short()));
  try {
    await f.control("start");
    await f.service.tick();
    await f.answer(players[0], { text: "Énergie" });
    await f.answer(players[1], { text: "energie" });
    await f.answer(players[2], { text: "merde" });
    const counted = await f.snapshot(owner);
    assert.equal(counted.responseCount, 3);
    await f.control("close_question");
    const revealed = await f.snapshot(owner);
    assert.deepEqual(revealed.correction?.words, [
      { text: "energie", count: 2 },
    ]);
    assert.equal(
      revealed.leaderboard.every((r) => r.score === 0),
      true,
    );
    const results = await f.service.results(owner, f.sid);
    assert.deepEqual(
      results.participants.map((p) => p.answers[0].status),
      ["poll", "poll", "poll"],
    );
  } finally {
    await f.db.close();
  }
});

test("the organizer hides cloud words before the room sees them", async () => {
  const f = await fixture(content(cloud(), short()));
  try {
    await f.control("start");
    await f.service.tick();
    await f.answer(players[0], { text: "Énergie" });
    await f.answer(players[1], { text: "Patate" });
    await f.answer(players[2], { text: "patate" });
    const live = await f.snapshot(owner);
    assert.deepEqual(live.control?.cloud, [
      { key: "patate", text: "patate", count: 2, hidden: false },
      { key: "energie", text: "Énergie", count: 1, hidden: false },
    ]);
    assert.equal((await f.snapshot(players[0])).control, undefined);
    const hide = async (word: string, hidden: boolean) => {
      const s = await f.snapshot();
      return f.cmd("hide_cloud_word", {
        sessionId: f.sid,
        phaseRevision: s.session.phaseRevision,
        driverEpoch: s.session.driverEpoch,
        questionId: s.session.currentQuestionId,
        word,
        hidden,
      });
    };
    await hide("PATATE", true);
    assert.equal((await f.snapshot(owner)).control?.cloud?.[0].hidden, true);
    await f.control("close_question");
    assert.deepEqual((await f.snapshot(players[0])).correction?.words, [
      { text: "Énergie", count: 1 },
    ]);
    await hide("patate", false);
    assert.deepEqual(
      (await f.snapshot(players[0])).correction?.words?.map((w) => w.text),
      ["patate", "Énergie"],
    );
    await assert.rejects(hide("", true), /invalid_payload/);
    await f.next();
    await assert.rejects(hide("patate", true), /invalid_state/);
  } finally {
    await f.db.close();
  }
});

test("the cloud fills its silhouette without overlap, at any size", () => {
  const words = Array.from({ length: 30 }, (_, i) => ({
    text: "mot" + "x".repeat(i % 7) + i,
    count: Math.max(1, 30 - i * 2),
  }));
  const measure = (text: string) => ({
    width: text.length * 0.6,
    ascent: 0.75,
    descent: 0.2,
  });
  for (const shape of [
    "cloud",
    "butterfly",
    "heart",
    "bubble",
    "circle",
  ] as const) {
    const mask = cloudShapeMask(shape);
    const { words: placed } = layoutCloud(words, mask, measure, {
      minSize: 10,
    });
    assert.equal(placed.length, words.length, shape);
    assert.equal(placed[0].text, words[0].text);
    assert.ok(placed[0].size > placed.at(-1)!.size);
    for (const [i, a] of placed.entries()) {
      // Every corner of the word stays inside the shape.
      for (const [x, y] of [
        [a.x + 1, a.y + 1],
        [a.x + a.width - 1, a.y + 1],
        [a.x + 1, a.y + a.height - 1],
        [a.x + a.width - 1, a.y + a.height - 1],
      ])
        assert.equal(
          mask.inside[Math.floor(y / 4) * mask.cols + Math.floor(x / 4)],
          1,
          `${shape} ${a.text}`,
        );
      for (const b of placed.slice(i + 1))
        assert.ok(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
          `${a.text} overlaps ${b.text}`,
        );
    }
  }
  // A phone: the least cited words leave the drawing rather than shrink.
  const small = layoutCloud(words, cloudShapeMask(), measure, { minSize: 60 });
  assert.ok(small.words.length < words.length);
  assert.ok(small.words.every((w) => w.size >= 60));
  // An image mask: transparent pixels are outside, a dark shape on white too.
  const pixels = new Uint8ClampedArray(
    (CLOUD_WIDTH / 4) * (CLOUD_HEIGHT / 4) * 4,
  );
  pixels.fill(255);
  pixels.set([0, 0, 0, 255], 0);
  assert.equal(cloudImageMask(pixels).inside[0], 1);
  assert.equal(cloudImageMask(pixels).inside[1], 0);
  pixels[7] = 0;
  assert.equal(cloudImageMask(pixels).inside[1], 0);
  assert.equal(cloudImageMask(pixels).inside[2], 1);
});
