import type { QuizRank } from "../../../shared/quiz.ts";

/** Animate each occupied podium rank once, beginning with third place. */
export function quizPodiumRanks(scores: Pick<QuizRank, "rank">[]) {
  return [3, 2, 1].filter((rank) =>
    scores.some((score) => score.rank === rank),
  );
}
