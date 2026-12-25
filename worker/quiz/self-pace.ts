/**
 * Rythme libre. Each participant runs through the questions alone within the
 * window the organizer set; the game itself stays in `lobby` (shown as open)
 * until it finishes at `closesAt` or on the organizer's close. The server
 * keeps every personal clock: reloading a phone never restarts a question.
 */
import {
  QUIZ_SELF_GRACE_MS,
  effectiveQuizTiming,
  quizAnswerChoiceIds,
  quizIsPoll,
  quizQuestionPoints,
  type QuizAnswer,
  type QuizCorrection,
  type QuizPublicQuestion,
  type QuizQuestion,
  type QuizRank,
  type QuizSelfPace,
  type QuizSelfProgress,
  type QuizSelfProgressRow,
  type QuizSelfReviewItem,
} from "../../shared/quiz.ts";
import {
  quizAnswered,
  quizIsUnscored,
  quizMaxPoints,
} from "../../shared/quiz-question-types.ts";
import { quizAnswerOutcome, quizTypedAnswerFields } from "./question-types.ts";
import type { QuizGame, QuizPlayer, QuizSelfRun } from "./store.ts";

/** What the engine lends this module, to keep one source for each rule. */
export interface QuizSelfTools {
  publicQuestion(
    g: QuizGame,
    q: QuizQuestion,
    open: boolean,
  ): QuizPublicQuestion;
  correction(g: QuizGame, q: QuizQuestion): QuizCorrection;
  selectedChoices(q: QuizQuestion, payload: Record<string, unknown>): string[];
}

function fail(message: string): never {
  throw new Error(message);
}

export const quizSelfPaced = (g: Pick<QuizGame, "content">) =>
  g.content.settings.pace === "self";

export function quizSelfSettings(g: QuizGame): QuizSelfPace {
  return {
    timer: g.content.settings.selfPace?.timer ?? "question",
    correction: g.content.settings.selfPace?.correction ?? "each",
    ...(g.content.settings.selfPace?.closesAt
      ? { closesAt: g.content.settings.selfPace.closesAt }
      : {}),
  };
}

export function quizSelfClosesAt(g: QuizGame): number | null {
  const at = g.content.settings.selfPace?.closesAt;
  const ms = at ? Date.parse(at) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

/** Opening needs a window end at least a minute ahead. */
export function quizSelfOpenIssue(g: QuizGame, now: number) {
  const closesAt = quizSelfClosesAt(g);
  if (closesAt === null) return "missing_closes_at";
  if (closesAt < now + 60_000) return "closes_at_past";
  return undefined;
}

/** Finishes the game once the window is over. Returns true when it did. */
export function quizSelfCloseIfDue(g: QuizGame, now: number) {
  const closesAt = quizSelfClosesAt(g);
  if (g.phase !== "lobby" || closesAt === null || now < closesAt) return false;
  quizSelfFinish(g, closesAt);
  return true;
}

/** Closes the window: every question counts, runs in progress stop where they are. */
export function quizSelfFinish(g: QuizGame, now: number) {
  g.revealed = g.content.questions.map((q) => q.id);
  g.phase = "finished";
  g.admissionOpen = false;
  g.phaseStartedAt = now;
  g.deadline = null;
  g.paused = false;
  g.pauseReason = null;
  g.remainingMs = null;
  g.phaseRevision++;
  g.revision++;
  for (const p of g.players)
    if (p.selfRun && p.selfRun.finishedAt === null) p.selfRun.finishedAt = now;
}

function questionDeadline(g: QuizGame, q: QuizQuestion, start: number) {
  if (quizSelfSettings(g).timer === "none") return null;
  return start + effectiveQuizTiming(g.content, q).answerSeconds * 1000;
}

function openQuestion(
  g: QuizGame,
  run: QuizSelfRun,
  index: number,
  now: number,
) {
  run.index = index;
  if (index >= g.content.questions.length) {
    run.finishedAt = now;
    run.questionDeadline = null;
    return;
  }
  run.questionStartedAt = now;
  run.questionDeadline = questionDeadline(g, g.content.questions[index], now);
}

function expired(run: QuizSelfRun, now: number) {
  return (
    run.questionDeadline !== null &&
    now > run.questionDeadline + QUIZ_SELF_GRACE_MS
  );
}

/** The participant's own state, derived from what the server stored. */
function status(g: QuizGame, p: QuizPlayer, now: number) {
  const run = p.selfRun;
  const total = g.content.questions.length;
  if (g.phase === "finished") return "done" as const;
  if (!run) return "intro" as const;
  if (run.finishedAt !== null || run.index >= total) return "done" as const;
  const q = g.content.questions[run.index];
  if (p.answers[q.id] || expired(run, now)) return "feedback" as const;
  return "question" as const;
}

function assertOpen(g: QuizGame, now: number) {
  if (!quizSelfPaced(g)) fail("invalid_state");
  if (quizSelfCloseIfDue(g, now) || g.phase !== "lobby") fail("closed");
}

export function quizSelfStart(g: QuizGame, p: QuizPlayer, now: number) {
  assertOpen(g, now);
  if (p.selfRun) return;
  p.selfRun = {
    index: 0,
    startedAt: now,
    questionStartedAt: now,
    questionDeadline: null,
    finishedAt: null,
  };
  openQuestion(g, p.selfRun, 0, now);
  g.revision++;
}

export function quizSelfAnswer(
  g: QuizGame,
  p: QuizPlayer,
  payload: Record<string, unknown>,
  now: number,
  tools: QuizSelfTools,
): QuizAnswer {
  assertOpen(g, now);
  const run = p.selfRun ?? fail("invalid_state");
  const q = g.content.questions[run.index] ?? fail("invalid_state");
  if (payload.questionId !== q.id) fail("conflict_revision");
  if (p.answers[q.id]) fail("conflict_answer");
  if (expired(run, now)) fail("closed");
  // A word cloud gathers a room's words: alone with a phone it has no place.
  if (q.questionType === "wordcloud") fail("invalid_state");
  const typed = quizTypedAnswerFields(q, payload);
  const ids = typed ? [] : tools.selectedChoices(q, payload);
  const answer: QuizAnswer = {
    questionId: q.id,
    choiceId: ids[0] ?? "",
    ...(q.selectionMode === "multiple" ? { choiceIds: ids } : {}),
    ...typed,
    revision: 1,
    recordedAt: new Date(now).toISOString(),
    elapsedMs: Math.max(0, Math.round(now - run.questionStartedAt)),
  };
  p.answers[q.id] = answer;
  // Without a correction to read, the next question opens at once.
  if (quizSelfSettings(g).correction !== "each")
    openQuestion(g, run, run.index + 1, now);
  g.revision++;
  return answer;
}

export function quizSelfNext(
  g: QuizGame,
  p: QuizPlayer,
  payload: Record<string, unknown>,
  now: number,
) {
  assertOpen(g, now);
  const run = p.selfRun ?? fail("invalid_state");
  const q = g.content.questions[run.index];
  // A repeated tap after moving on is harmless.
  if (!q || payload.questionId !== q.id) return;
  if (!p.answers[q.id] && !expired(run, now)) fail("invalid_state");
  openQuestion(g, run, run.index + 1, now);
  g.revision++;
}

function itemOutcome(q: QuizQuestion, answer: QuizAnswer | undefined) {
  if (!quizAnswered(answer))
    return { status: "unanswered" as const, points: 0 };
  if (quizIsPoll(q) || quizIsUnscored(q))
    return { status: "poll" as const, points: 0 };
  // An ordering or a matching earns item by item, as in the room.
  const outcome = quizAnswerOutcome(q, answer);
  return {
    status: outcome.full
      ? ("correct" as const)
      : outcome.points > 0
        ? ("partial" as const)
        : ("incorrect" as const),
    points: outcome.points,
  };
}

function maxScore(g: QuizGame) {
  return g.content.questions
    .filter((q) => !quizIsPoll(q) && !quizIsUnscored(q))
    .reduce((n, q) => n + quizMaxPoints(q, quizQuestionPoints(q)), 0);
}

/**
 * What the participant's phone shows: the current question and, after an
 * answer, its correction when the setting allows it; at the end, the score,
 * the recap and, once the game is closed, the rank.
 */
export function quizSelfParticipantView(
  g: QuizGame,
  p: QuizPlayer,
  now: number,
  allRanks: QuizRank[],
  tools: QuizSelfTools,
): {
  self: QuizSelfProgress;
  question: QuizPublicQuestion | null;
  correction: QuizCorrection | null;
  answer: QuizAnswer | null;
} {
  const settings = quizSelfSettings(g);
  const total = g.content.questions.length;
  const run = p.selfRun;
  const state = status(g, p, now);
  const index = state === "done" ? total : (run?.index ?? 0);
  const answered = g.content.questions.filter((q) => p.answers[q.id]).length;
  const q =
    state === "question" || state === "feedback"
      ? g.content.questions[index]
      : undefined;
  const closed = g.phase === "finished";
  const rank = allRanks.find((r) => r.id === p.id);
  const reviewAllowed =
    state === "done" && (closed || settings.correction !== "closed");
  const review: QuizSelfReviewItem[] | undefined = reviewAllowed
    ? g.content.questions.map((item, i) => {
        const a = p.answers[item.id];
        const outcome = itemOutcome(item, a);
        return {
          number: i + 1,
          question: tools.publicQuestion(g, item, false),
          answer: a ? structuredClone(a) : null,
          status: outcome.status,
          points: outcome.points,
          correction: personal(tools.correction(g, item)),
        };
      })
    : undefined;
  return {
    self: {
      status: state,
      index,
      total,
      answered,
      questionDeadline:
        state === "question" && run?.questionDeadline
          ? new Date(run.questionDeadline).toISOString()
          : null,
      expired: Boolean(q && run && !p.answers[q.id] && expired(run, now)),
      ...(state === "done"
        ? { score: rank?.score ?? 0, maxScore: maxScore(g) }
        : {}),
      ...(closed ? { rank: rank?.rank ?? null } : {}),
      ...(review ? { review } : {}),
    },
    question: q ? tools.publicQuestion(g, q, state === "question") : null,
    correction:
      q && state === "feedback" && settings.correction === "each"
        ? personal(tools.correction(g, q))
        : null,
    answer: q ? structuredClone(p.answers[q.id] ?? null) : null,
  };
}

/**
 * Alone, a participant reads the key, not how others fared: shares from a few
 * early finishers would mislead, and they keep changing.
 */
function personal(c: QuizCorrection): QuizCorrection {
  const { placedCounts: _placed, acceptedCount: _accepted, ...rest } = c;
  return rest;
}

/** The organizer's follow-up table: who has not started, who is where, who finished. */
export function quizSelfRows(
  g: QuizGame,
  allRanks: QuizRank[],
): QuizSelfProgressRow[] {
  const total = g.content.questions.length;
  return g.players
    .filter((p) => !p.mergedInto && !p.excluded)
    .map((p) => {
      const run = p.selfRun;
      const done = Boolean(
        run && (run.finishedAt !== null || run.index >= total),
      );
      return {
        participantId: p.id,
        status: !run ? "waiting" : done ? "done" : "playing",
        index: run ? Math.min(run.index, total) : 0,
        total,
        score: allRanks.find((r) => r.id === p.id)?.score ?? 0,
        startedAt: run ? new Date(run.startedAt).toISOString() : null,
        finishedAt:
          run?.finishedAt != null
            ? new Date(run.finishedAt).toISOString()
            : null,
      };
    });
}

export function quizSelfCounts(g: QuizGame) {
  const total = g.content.questions.length;
  const players = g.players.filter((p) => !p.mergedInto && !p.excluded);
  return {
    started: players.filter((p) => p.selfRun).length,
    finished: players.filter(
      (p) =>
        p.selfRun &&
        (p.selfRun.finishedAt !== null || p.selfRun.index >= total),
    ).length,
  };
}
