import type { QuizPublicQuestion } from "../../../shared/quiz.ts";
/** Stable visible letter plus the complete text/alternative; image-only choices stay identifiable. */
export function quizChoiceLabel(
  question: QuizPublicQuestion | null | undefined,
  choiceId: string | null,
  empty: string,
  illustrated: string,
) {
  const index =
    question?.choices.findIndex((choice) => choice.id === choiceId) ?? -1;
  if (!question || index < 0) return empty;
  const choice = question.choices[index];
  return `${String.fromCharCode(65 + index)} · ${quizChoiceText(choice, illustrated)}`;
}

export function quizChoiceText(
  choice: QuizPublicQuestion["choices"][number],
  illustrated: string,
) {
  return (
    choice.text.trim() ||
    choice.media
      .map((media) => media.alt.trim())
      .filter(Boolean)
      .join(" · ") ||
    illustrated
  );
}
