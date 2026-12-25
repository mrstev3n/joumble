/**
 * Engine side of the question types: ordering, matching, short answer and
 * word cloud. Kept apart from service.ts so the other quiz work merges cleanly.
 */
import {
  quizAnswerChoiceIds,
  quizCorrectChoiceIds,
  quizQuestionPoints,
  type QuizAnswer,
  type QuizCorrection,
  type QuizPublicQuestion,
  type QuizQuestion,
} from "../../shared/quiz.ts";
import {
  QUIZ_SHORT_ANSWER_MAX,
  QUIZ_WORD_MAX,
  normalizeQuizText,
  quizAnswered,
  quizArrangedIds,
  quizIsArranged,
  quizIsTyped,
  quizIsUnscored,
  quizPlacedRight,
  quizShuffledIds,
  quizTypedOutcome,
  quizWordCloud,
  type QuizOutcome,
} from "../../shared/quiz-question-types.ts";

const invalid = (): never => {
  throw new Error("invalid_choice");
};

/** Scores any answer: choices, ordering, matching, short answer, word cloud. */
export function quizAnswerOutcome(
  q: QuizQuestion,
  answer: QuizAnswer | null | undefined,
): QuizOutcome {
  const points = quizQuestionPoints(q);
  if (quizIsArranged(q) || quizIsTyped(q))
    return quizTypedOutcome(q, answer, points);
  const ids = quizAnswerChoiceIds(answer);
  if (!ids.length || quizIsUnscored(q))
    return { answered: ids.length > 0, points: 0, full: false };
  const key = quizCorrectChoiceIds(q);
  const full = ids.length === key.length && ids.every((id) => key.includes(id));
  return { answered: true, points: full ? points : 0, full };
}

/**
 * Reads the answer of a question type from a command payload, or returns
 * undefined for a question answered with choices.
 */
export function quizTypedAnswerFields(
  q: QuizQuestion,
  payload: Record<string, unknown>,
): Pick<QuizAnswer, "order" | "text"> | undefined {
  if (!quizIsArranged(q) && !quizIsTyped(q)) return undefined;
  if (payload.choiceId !== undefined || payload.choiceIds !== undefined)
    invalid();
  if (quizIsArranged(q)) {
    const order = payload.order;
    const key = quizArrangedIds(q);
    if (
      payload.text !== undefined ||
      !Array.isArray(order) ||
      order.length !== key.length ||
      new Set(order).size !== order.length ||
      order.some((id) => typeof id !== "string" || !key.includes(id))
    )
      invalid();
    return { order: [...(order as string[])] };
  }
  const text = payload.text;
  const max =
    q.questionType === "wordcloud" ? QUIZ_WORD_MAX : QUIZ_SHORT_ANSWER_MAX;
  if (payload.order !== undefined || typeof text !== "string") invalid();
  const trimmed = (text as string).trim().replace(/\s+/g, " ");
  if (!trimmed || trimmed.length > max || !normalizeQuizText(trimmed))
    invalid();
  return { text: trimmed };
}

/** Same answer as the one already recorded? Then nothing is written. */
export function quizSameTypedAnswer(
  old: QuizAnswer | undefined,
  next: Pick<QuizAnswer, "order" | "text">,
) {
  if (!old) return false;
  if (next.order)
    return (
      old.order?.length === next.order.length &&
      old.order.every((id, i) => id === next.order![i])
    );
  return old.text === next.text;
}

/** What every screen receives about the question while it is open. */
export function quizPublicTypedFields(
  gameId: string,
  q: QuizQuestion,
  choices: QuizPublicQuestion["choices"],
): Pick<QuizPublicQuestion, "choices" | "pairs"> | undefined {
  if (quizIsTyped(q)) return { choices: [] };
  if (q.questionType === "order") {
    const byId = new Map(choices.map((c) => [c.id, c]));
    return {
      choices: quizShuffledIds(
        `${gameId}:${q.id}`,
        choices.map((c) => c.id),
      ).map((id) => byId.get(id)!),
    };
  }
  if (q.questionType === "match") {
    const byId = new Map(
      q.choices.flatMap((c) => (c.pair ? [[c.pair.id, c.pair.text]] : [])),
    );
    return {
      choices,
      pairs: quizShuffledIds(`${gameId}:${q.id}`, [...byId.keys()]).map(
        (id) => ({ id, text: byId.get(id)! }),
      ),
    };
  }
  return undefined;
}

/** The answers of the participants still counted for a question. */
type Counted = { answers: Record<string, QuizAnswer> }[];

/** What the reveal adds for a question type. */
export function quizTypedCorrection(
  q: QuizQuestion,
  players: Counted,
  hiddenWords: readonly string[] = [],
): Partial<QuizCorrection> | undefined {
  const answers = players
    .map((p) => p.answers[q.id])
    .filter((a): a is QuizAnswer => quizAnswered(a));
  if (quizIsArranged(q)) {
    const placedCounts = quizArrangedIds(q).map(() => 0);
    for (const a of answers)
      quizPlacedRight(q, a.order).forEach((right, i) => {
        if (right) placedCounts[i]++;
      });
    return { correctOrder: quizArrangedIds(q), placedCounts };
  }
  if (q.questionType === "short")
    return {
      acceptedAnswers: (q.acceptedAnswers ?? []).filter((a) => a.trim()),
      acceptedCount: answers.filter((a) => quizTypedOutcome(q, a, 1).full)
        .length,
    };
  if (q.questionType === "wordcloud")
    return {
      words: quizWordCloud(
        answers.map((a) => a.text ?? ""),
        undefined,
        hiddenWords,
      ),
      ...(q.cloudShape && q.cloudShape !== "cloud"
        ? { cloudShape: q.cloudShape }
        : {}),
      ...(q.cloudMask ? { cloudMask: { ...q.cloudMask } } : {}),
    };
  return undefined;
}

/** Every cloud word for the organizer, hidden ones flagged, live while open. */
export function quizCloudModeration(
  q: QuizQuestion,
  players: Counted,
  hiddenWords: readonly string[] = [],
): { key: string; text: string; count: number; hidden: boolean }[] {
  return quizWordCloud(
    players
      .map((p) => p.answers[q.id])
      .filter((a): a is QuizAnswer => quizAnswered(a))
      .map((a) => a.text ?? ""),
    Number.MAX_SAFE_INTEGER,
  ).map((word) => {
    const key = normalizeQuizText(word.text);
    return { key, ...word, hidden: hiddenWords.includes(key) };
  });
}

/** The answer as text for the results table and the export. */
export function quizTypedAnswerLabel(
  q: QuizQuestion,
  answer: QuizAnswer | undefined,
): string | null {
  if (!quizAnswered(answer) || !answer) return null;
  if (quizIsTyped(q)) return answer.text ?? null;
  if (q.questionType === "order") {
    const text = new Map(q.choices.map((c) => [c.id, c.text]));
    return (answer.order ?? []).map((id) => text.get(id) ?? "?").join(" > ");
  }
  if (q.questionType === "match") {
    const text = new Map(
      q.choices.flatMap((c) => (c.pair ? [[c.pair.id, c.pair.text]] : [])),
    );
    return q.choices
      .map((c, i) => `${c.text} = ${text.get(answer.order?.[i] ?? "") ?? "?"}`)
      .join(" · ");
  }
  return null;
}
