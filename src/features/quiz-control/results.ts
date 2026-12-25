import type { QuizDetailedResults } from "../../../shared/quiz.ts";
import { quizCsvDocument } from "./csv.ts";
/** Explicit allowlist: never serialize the entire API response into an export. */
export function quizResultsCsv(data: QuizDetailedResults) {
  const rows: (string | number | boolean | null)[][] = [
    [
      "partie",
      "phase",
      "interrompue",
      "pseudo",
      "exclu",
      "rang",
      "score_total",
      "temps_bonnes_reponses_ms",
      "question_numero",
      "question_id",
      "question",
      "question_annulee",
      "choix_id",
      "choix_libelle",
      "choix_texte",
      "statut",
      "score_manche",
      "temps_reponse_ms",
      "recu_a",
      "revision_reponse",
      "joker",
      "plus_longue_serie",
    ],
  ];
  // Launch: an assessment adds the times each participant left the page.
  const leaves = data.participants.some((p) => p.pageLeaves !== undefined);
  if (leaves) rows[0].push("sorties_de_page");
  for (const player of data.participants) {
    const participant = [
      data.session.title,
      data.session.phase,
      data.session.interrupted,
      player.name,
      player.excluded,
      player.rank,
      player.score,
      player.correctElapsedMs,
    ];
    const streak = player.bestStreak ?? null;
    const tail = leaves ? [streak, player.pageLeaves ?? null] : [streak];
    if (!data.rounds.length)
      rows.push([
        ...participant,
        ...Array<null>(rows[0].length - participant.length - tail.length).fill(
          null,
        ),
        ...tail,
      ]);
    for (const round of data.rounds) {
      const answer = player.answers.find(
        (item) => item.questionId === round.questionId,
      );
      rows.push([
        ...participant,
        round.number,
        round.questionId,
        round.text,
        round.cancelled,
        answer?.choiceIds?.join(" | ") ?? answer?.choiceId ?? null,
        answer?.choiceLabel ?? null,
        answer?.choiceText ?? null,
        answer?.status ?? null,
        answer?.score ?? null,
        answer?.elapsedMs ?? null,
        answer?.recordedAt ?? null,
        answer?.revision ?? null,
        answer?.joker ?? null,
        ...tail,
      ]);
    }
  }
  return quizCsvDocument(rows);
}
