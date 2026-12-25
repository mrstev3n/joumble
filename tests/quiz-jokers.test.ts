import { test } from "node:test";
import assert from "node:assert/strict";
import {
  quizFiftyRemoved,
  quizJokerLedger,
  quizJokerState,
  quizJokerUnavailable,
} from "../worker/quiz/jokers.ts";
import { visibleQuizMedia } from "../worker/quiz-media/visibility.ts";
import type { QuizGame, QuizPlayer } from "../worker/quiz/store.ts";
import {
  defaultQuizSettings,
  type QuizQuestion,
  type QuizSnapshot,
} from "../shared/quiz.ts";

const choice = (id: string) => ({
  id,
  text: id.toUpperCase(),
  media: [],
  explanation: "",
  explanationMedia: [],
});
function question(id: string, choices = ["a", "b"]): QuizQuestion {
  return {
    id,
    internalTitle: "",
    text: id,
    media: [],
    choices: choices.map(choice),
    correctChoiceId: "a",
    explanation: "",
    explanationMedia: [],
    timing: {},
  };
}
function game(questions: QuizQuestion[], patch: Partial<QuizGame> = {}) {
  return {
    id: "session",
    phase: "question",
    roundIndex: 0,
    revealed: [],
    cancelled: [],
    players: [],
    content: {
      settings: { ...defaultQuizSettings, jokers: ["hint", "fifty", "peek"] },
      questions,
    },
    ...patch,
  } as unknown as QuizGame;
}
const answer = (questionId: string, choiceId: string) => ({
  questionId,
  choiceId,
  revision: 1,
  recordedAt: "",
  elapsedMs: 1,
});
function player(
  answers: [string, string][],
  jokers: Record<string, "hint" | "fifty" | "peek"> = {},
): QuizPlayer {
  return {
    id: "p",
    actorId: "actor",
    name: "P",
    excluded: false,
    answers: Object.fromEntries(answers.map(([q, c]) => [q, answer(q, c)])),
    jokers: Object.fromEntries(
      Object.entries(jokers).map(([q, kind]) => [q, { kind, at: 0 }]),
    ),
  };
}

test("the reserve holds three jokers at most and a played joker leaves it", () => {
  const qs = Array.from({ length: 13 }, (_, i) => question("q" + i));
  const g = game(qs, { revealed: qs.slice(0, 12).map((q) => q.id) });
  const allRight = qs.slice(0, 12).map((q) => [q.id, "a"] as [string, string]);
  assert.deepEqual(quizJokerLedger(g, player(allRight)), {
    reserve: 3,
    streak: 12,
    bestStreak: 12,
  });
  assert.equal(
    quizJokerLedger(g, player(allRight, { q12: "fifty" })).reserve,
    2,
  );
  const broken = allRight.map(([q, c]) => [q, q === "q2" ? "b" : c]) as [
    string,
    string,
  ][];
  // q0 q1 wrong-at-q2, then q3..q11 is nine in a row: three jokers.
  assert.deepEqual(quizJokerLedger(g, player(broken)), {
    reserve: 3,
    streak: 9,
    bestStreak: 9,
  });
});

test("an unanswered question breaks the streak; a cancelled one neither breaks nor counts", () => {
  const qs = Array.from({ length: 4 }, (_, i) => question("q" + i));
  const revealed = qs.map((q) => q.id);
  const p = player([
    ["q0", "a"],
    ["q2", "a"],
    ["q3", "a"],
  ]);
  assert.equal(quizJokerLedger(game(qs, { revealed }), p).streak, 2);
  assert.equal(
    quizJokerLedger(game(qs, { revealed, cancelled: ["q1"] }), p).streak,
    3,
  );
});

test("a poll neither breaks nor feeds the streak and takes no joker", () => {
  const qs = Array.from({ length: 3 }, (_, i) => question("q" + i));
  qs[1] = { ...qs[1], questionType: "poll", correctChoiceId: null };
  const revealed = qs.map((q) => q.id);
  const p = player([
    ["q0", "a"],
    ["q1", "b"],
    ["q2", "a"],
  ]);
  assert.equal(quizJokerLedger(game(qs, { revealed }), p).streak, 2);
  assert.deepEqual(quizJokerUnavailable(qs[1]), ["hint", "fifty", "peek"]);
});

test("the 50/50 removes half the wrong choices, rounded up, and keeps one", () => {
  const g = game([]);
  for (const [n, removed] of [
    [2, 0],
    [3, 1],
    [4, 2],
    [6, 3],
  ] as const) {
    const q = question("q", ["a", "b", "c", "d", "e", "f"].slice(0, n));
    const ids = quizFiftyRemoved(g, q, "p");
    assert.equal(ids.length, removed);
    assert.ok(!ids.includes("a"));
    assert.deepEqual(ids, quizFiftyRemoved(g, q, "p"), "stable for a player");
    assert.equal(quizJokerUnavailable(q).includes("fifty"), removed === 0);
  }
});

test("the peek opens the image to that phone for a short while, during the question only", () => {
  const q = question("q0");
  q.media = [{ id: "img", version: 1, alt: "Lieu" }];
  q.imageDisplay = "hidden";
  assert.ok(!quizJokerUnavailable(q).includes("peek"));
  const p = player([], { q0: "peek" });
  p.jokers!.q0.at = 1000;
  const g = game([q]);
  const same = (refs: typeof q.media) => refs;
  const early = quizJokerState(g, p, q, 2000, same)!;
  assert.deepEqual(early.peek?.media, q.media);
  const snapshot = {
    session: { phase: "question" },
    question: { media: [], choices: [] },
    participant: { jokers: early },
  } as unknown as QuizSnapshot;
  assert.equal(visibleQuizMedia(snapshot, { id: "img", version: 1 }), true);
  assert.equal(quizJokerState(g, p, q, 20_000, same)!.peek, undefined);
  q.imageDisplay = "visible";
  assert.ok(quizJokerUnavailable(q).includes("peek"));
});
