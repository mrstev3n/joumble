import type { Listing } from "../../../shared/contracts.ts";
import type { QuizListing } from "../../../shared/quiz.ts";

export function matchesCatalogue(query: string, ...values: string[]) {
  const normalize = (text: string) =>
    text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const needle = normalize(query);
  return values.some((value) => normalize(value).includes(needle));
}

export function catalogueCounts(challenges: Listing, quiz: QuizListing) {
  const quizIds = new Set(
    [...quiz.activities, ...(quiz.activitySummaries ?? [])]
      .filter((item) => !item.archivedAt)
      .map((item) => item.id),
  );
  const phases = [
    ...challenges.sessions
      .filter((item) => !item.archivedAt)
      .map((item) => item.state),
    ...quiz.sessions
      .filter((item) => !item.archivedAt)
      .map((item) => item.phase),
  ];
  return {
    activities:
      challenges.activities.filter((item) => !item.archivedAt).length +
      quizIds.size,
    live: phases.filter((phase) => phase !== "draft" && phase !== "finished")
      .length,
    finished: phases.filter((phase) => phase === "finished").length,
  };
}
