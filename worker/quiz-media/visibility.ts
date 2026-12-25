import type { QuizMediaRef, QuizSnapshot } from "../../shared/quiz.ts";
/** Only the canonical, already actor/phase-filtered snapshot is accepted. Never pass internal content. */
export function visibleQuizMedia(
  snapshot: QuizSnapshot,
  ref: Pick<QuizMediaRef, "id" | "version">,
): boolean {
  const refs: QuizMediaRef[] = [];
  // Rythme libre: the phone sees its own question, correction and recap.
  if (snapshot.session.selfPace) {
    for (const question of [
      snapshot.question,
      ...(snapshot.participant?.self?.review ?? []).map((r) => r.question),
    ])
      if (question)
        refs.push(
          ...question.media,
          ...question.choices.flatMap((c) => c.media),
        );
    for (const correction of [
      snapshot.correction,
      ...(snapshot.participant?.self?.review ?? []).map((r) => r.correction),
    ])
      if (correction && !correction.cancelled)
        refs.push(
          ...correction.explanationMedia,
          ...correction.choices.flatMap((c) => c.explanationMedia),
        );
    return refs.some((r) => r.id === ref.id && r.version === ref.version);
  }
  if (
    ["question", "reveal"].includes(snapshot.session.phase) &&
    snapshot.question
  ) {
    refs.push(
      ...snapshot.question.media,
      ...snapshot.question.choices.flatMap((c) => c.media),
    );
  }
  // A participant who played the peek joker sees the image for a moment.
  if (snapshot.session.phase === "question")
    refs.push(...(snapshot.participant?.jokers?.peek?.media ?? []));
  if (
    snapshot.session.phase === "reveal" &&
    snapshot.correction &&
    !snapshot.correction.cancelled
  ) {
    refs.push(
      ...snapshot.correction.explanationMedia,
      ...snapshot.correction.choices.flatMap((c) => c.explanationMedia),
      ...(snapshot.correction.cloudMask ? [snapshot.correction.cloudMask] : []),
    );
  }
  return refs.some((r) => r.id === ref.id && r.version === ref.version);
}
