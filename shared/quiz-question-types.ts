/**
 * Question types beyond picking choices: putting items in order, matching
 * pairs, a short typed answer and a word cloud. Pure rules shared by the
 * engine, the editor and the screens. The answer key never leaves the server:
 * only the engine calls `quizAnswerOutcome` and `quizCorrectSequence`.
 */
import type { QuizAnswer, QuizQuestion, QuizQuestionType } from "./quiz.ts";

/** Items to order or pairs to match, at most. */
export const QUIZ_ARRANGE_MAX = 6;
/** Characters of a short answer, of a word cloud entry. */
export const QUIZ_SHORT_ANSWER_MAX = 80;
export const QUIZ_WORD_MAX = 30;
/** Accepted spellings of a short answer. */
export const QUIZ_ACCEPTED_MAX = 10;
/** Words the room screen shows in a cloud, the most frequent first. */
export const QUIZ_CLOUD_MAX = 30;
/** Silhouettes Joumble offers for a word cloud; absent means "cloud". */
export type QuizCloudShape =
  "cloud" | "butterfly" | "heart" | "bubble" | "circle";
export const quizCloudShapes: readonly QuizCloudShape[] = [
  "cloud",
  "butterfly",
  "heart",
  "bubble",
  "circle",
];

type Typed = { questionType?: QuizQuestionType };
/** Ordering and matching: the player rearranges a list. */
export const quizIsArranged = (q: Typed) =>
  q.questionType === "order" || q.questionType === "match";
/** Short answer and word cloud: the player types. */
export const quizIsTyped = (q: Typed) =>
  q.questionType === "short" || q.questionType === "wordcloud";
/** No correct answer, no points, no streak: a poll or a word cloud. */
export const quizIsUnscored = (q: Typed) =>
  q.questionType === "poll" || q.questionType === "wordcloud";
/** The player picks among choices: ordinary, true or false, poll. */
export const quizUsesChoices = (q: Typed) =>
  !quizIsArranged(q) && !quizIsTyped(q);
/** Points are earned item by item. */
export const quizIsPartial = quizIsArranged;

/**
 * Compares typed answers: case, accents, punctuation, apostrophes and repeated
 * spaces do not count. "Lyon", "lyon " and "LYÔN" are the same answer.
 */
export function normalizeQuizText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** A stable number from text, the same on every screen. */
function hash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++)
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * The order the room first sees: shuffled from the game and the question, and
 * never already the answer when there are at least two items.
 */
export function quizShuffledIds(seed: string, ids: string[]): string[] {
  const ranked = ids
    .map((id) => ({ id, rank: hash(seed + ":" + id) }))
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
    .map((item) => item.id);
  if (ranked.length > 1 && ranked.every((id, i) => id === ids[i]))
    ranked.push(ranked.shift()!);
  return ranked;
}

/** The ids the player must line up: items to order, or right-hand pairs. */
export function quizArrangedIds(q: QuizQuestion): string[] {
  return q.questionType === "match"
    ? q.choices.map((c) => c.pair?.id ?? "")
    : q.choices.map((c) => c.id);
}

/** Has the participant given an answer of any type? */
export function quizAnswered(answer: QuizAnswer | null | undefined): boolean {
  if (!answer) return false;
  if (answer.order?.length) return true;
  if (answer.text?.trim()) return true;
  return Boolean(answer.choiceIds?.length ?? answer.choiceId);
}

/** Items in their right place, position by position. */
export function quizPlacedRight(q: QuizQuestion, order: string[] | undefined) {
  const key = quizArrangedIds(q);
  return key.map((id, i) => Boolean(order && order[i] === id && id));
}

export interface QuizOutcome {
  answered: boolean;
  /** Points earned, already multiplied by the question's points. */
  points: number;
  /** Every item right, or the answer accepted. */
  full: boolean;
}

/**
 * Scores the answer of a type from this module. An ordering or a matching
 * earns the question's points for each item in its right place; a short answer
 * earns them when it matches one accepted spelling; a word cloud earns nothing.
 */
export function quizTypedOutcome(
  q: QuizQuestion,
  answer: QuizAnswer | null | undefined,
  pointsPerItem: number,
): QuizOutcome {
  const answered = quizAnswered(answer);
  if (!answered || !answer || quizIsUnscored(q))
    return { answered, points: 0, full: false };
  if (quizIsArranged(q)) {
    const placed = quizPlacedRight(q, answer.order).filter(Boolean).length;
    return {
      answered,
      points: placed * pointsPerItem,
      full: placed > 0 && placed === q.choices.length,
    };
  }
  const given = normalizeQuizText(answer.text ?? "");
  const full =
    given.length > 0 &&
    (q.acceptedAnswers ?? []).some((a) => normalizeQuizText(a) === given);
  return { answered, points: full ? pointsPerItem : 0, full };
}

/** The most points an answer can earn, for help texts and exports. */
export function quizMaxPoints(q: QuizQuestion, points: number) {
  return quizIsArranged(q) ? points * q.choices.length : points;
}

/**
 * Words that never reach the room screen. Kept short and plain on purpose;
 * the organizer can still hide the whole cloud by cancelling the question.
 */
const blockedWords = new Set(
  [
    "con",
    "conne",
    "connard",
    "connasse",
    "salope",
    "salaud",
    "pute",
    "putain",
    "merde",
    "encule",
    "enculer",
    "bite",
    "couille",
    "couilles",
    "nique",
    "niquer",
    "ntm",
    "fdp",
    "pd",
    "pede",
    "batard",
    "bouffon",
    "abruti",
    "debile",
    "fuck",
    "fucking",
    "shit",
    "bitch",
    "asshole",
    "cunt",
    "dick",
    "bastard",
    "whore",
    "slut",
    "retard",
  ].map(normalizeQuizText),
);

/** Does a word cloud entry contain a blocked word? */
export function quizWordBlocked(value: string) {
  return normalizeQuizText(value)
    .split(" ")
    .some((word) => blockedWords.has(word));
}

/**
 * Groups typed entries that read the same once case and accents are set
 * aside, shows each group with its most frequent spelling, and leaves out
 * blocked words.
 */
export function quizWordCloud(
  entries: string[],
  max = QUIZ_CLOUD_MAX,
  hidden: readonly string[] = [],
): { text: string; count: number }[] {
  const groups = new Map<
    string,
    { count: number; spellings: Map<string, number> }
  >();
  for (const raw of entries) {
    const text = raw.trim().replace(/\s+/g, " ");
    const key = normalizeQuizText(text);
    if (!key || hidden.includes(key) || quizWordBlocked(text)) continue;
    const group = groups.get(key) ?? { count: 0, spellings: new Map() };
    group.count++;
    group.spellings.set(text, (group.spellings.get(text) ?? 0) + 1);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      text: [...group.spellings.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0][0],
      count: group.count,
    }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
    .slice(0, max);
}
