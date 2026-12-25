/**
 * Streaks and jokers. Only the joker a participant plays on each question is
 * stored; the streak and the reserve are replayed from the scored answers, so
 * a cancelled question gives its joker back and earns nothing, without any
 * counter to keep in step.
 */
import {
  QUIZ_JOKER_RESERVE,
  QUIZ_JOKER_STREAK,
  QUIZ_PEEK_MS,
  quizCorrectChoiceIds,
  quizJokerKinds,
  quizIsAssessment,
  type QuizAnswer,
  type QuizJokerKind,
  type QuizJokerState,
  type QuizMediaRef,
  type QuizQuestion,
} from "../../shared/quiz.ts";
import type { QuizGame, QuizPlayer } from "./store.ts";
import {
  quizIsUnscored,
  quizUsesChoices,
} from "../../shared/quiz-question-types.ts";
import { quizAnswerOutcome } from "./question-types.ts";

/** The peeked image stays fetchable a little longer than it is shown. */
const PEEK_ACCESS_MS = QUIZ_PEEK_MS + 7000;

export function quizJokersEnabled(g: QuizGame): QuizJokerKind[] {
  // Jokers need a room that moves together: off in rythme libre.
  if (g.content.settings.pace === "self") return [];
  // Launch: an assessment plays without jokers.
  if (quizIsAssessment(g.content.settings)) return [];
  const chosen = g.content.settings.jokers ?? [];
  return quizJokerKinds.filter((kind) => chosen.includes(kind));
}

/** Full marks only: a partly right ordering breaks the streak. */
function correct(q: QuizQuestion, answer: QuizAnswer | undefined) {
  return quizAnswerOutcome(q, answer).full;
}

/** Replays the game in question order: a played joker leaves the reserve when it is played, a scored question then moves the streak. */
export function quizJokerLedger(
  g: QuizGame,
  p: QuizPlayer,
  options: { skipPlayOn?: string } = {},
) {
  let reserve = 0,
    streak = 0,
    bestStreak = 0;
  for (const q of g.content.questions) {
    if (g.cancelled.includes(q.id) || quizIsUnscored(q)) continue;
    if (p.jokers?.[q.id] && q.id !== options.skipPlayOn)
      reserve = Math.max(0, reserve - 1);
    if (!g.revealed.includes(q.id)) continue;
    if (correct(q, p.answers[q.id])) {
      streak++;
      bestStreak = Math.max(bestStreak, streak);
      if (streak % QUIZ_JOKER_STREAK === 0)
        reserve = Math.min(QUIZ_JOKER_RESERVE, reserve + 1);
    } else streak = 0;
  }
  return { reserve, streak, bestStreak };
}

function incorrectChoices(q: QuizQuestion) {
  const key = quizCorrectChoiceIds(q);
  return q.choices.filter((choice) => !key.includes(choice.id));
}
/** Half the wrong choices, rounded up, and always one wrong choice left. */
function fiftyCount(q: QuizQuestion) {
  const n = incorrectChoices(q).length;
  return Math.min(Math.ceil(n / 2), n - 1);
}
function peekable(q: QuizQuestion) {
  return (
    q.media.length > 0 &&
    q.imageDisplay !== undefined &&
    q.imageDisplay !== "visible"
  );
}
export function quizJokerUnavailable(q: QuizQuestion): QuizJokerKind[] {
  return quizJokerKinds.filter((kind) =>
    quizIsUnscored(q)
      ? true
      : kind === "hint"
        ? !q.hint?.trim()
        : kind === "fifty"
          ? !quizUsesChoices(q) || fiftyCount(q) < 1
          : !peekable(q),
  );
}

/** The wrong choices the 50/50 removes, fixed for a participant and a question. */
export function quizFiftyRemoved(
  g: QuizGame,
  q: QuizQuestion,
  playerId: string,
): string[] {
  const seed = `${g.id}:${q.id}:${playerId}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++)
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const ranked = incorrectChoices(q)
    .map((choice) => {
      let k = h;
      for (let i = 0; i < choice.id.length; i++)
        k = Math.imul(k ^ choice.id.charCodeAt(i), 16777619);
      return { id: choice.id, rank: k >>> 0 };
    })
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  const removed = new Set(ranked.slice(0, fiftyCount(q)).map((c) => c.id));
  // Keep the order of the question, so the phone does not hint at a ranking.
  return q.choices.map((c) => c.id).filter((id) => removed.has(id));
}

/** The participant's own jokers for the snapshot; nothing when the activity has none. */
export function quizJokerState(
  g: QuizGame,
  p: QuizPlayer,
  q: QuizQuestion | undefined,
  now: number,
  visibleMedia: (refs: QuizMediaRef[]) => QuizMediaRef[],
): QuizJokerState | undefined {
  const enabled = quizJokersEnabled(g);
  if (!enabled.length) return undefined;
  const { reserve, streak } = quizJokerLedger(g, p);
  const open = Boolean(q && ["question", "reveal"].includes(g.phase));
  const play = open && q ? p.jokers?.[q.id] : undefined;
  const cancelled = Boolean(q && g.cancelled.includes(q.id));
  const state: QuizJokerState = {
    enabled,
    reserve,
    streak,
    unavailable: q && open ? quizJokerUnavailable(q) : [],
    played: play && !cancelled ? play.kind : null,
  };
  if (!q || !play || cancelled) return state;
  if (play.kind === "hint") state.hint = q.hint?.trim() ?? "";
  if (play.kind === "fifty")
    state.removedChoiceIds = quizFiftyRemoved(g, q, p.id);
  if (
    play.kind === "peek" &&
    g.phase === "question" &&
    now < play.at + PEEK_ACCESS_MS
  )
    state.peek = {
      media: visibleMedia(q.media),
      playedAt: new Date(play.at).toISOString(),
    };
  return state;
}

/** How many jokers the room has played on the open question. */
export function quizJokersPlayed(g: QuizGame, q: QuizQuestion) {
  if (g.cancelled.includes(q.id)) return 0;
  return g.players.filter(
    (p) => !p.excluded && !p.mergedInto && p.jokers?.[q.id],
  ).length;
}
