import type { QuizActor } from "../../lib/quiz-client.ts";
import { RichText } from "./RichText.tsx";
import { useState, type Ref } from "react";
import { Check } from "lucide-react";
import { quizPodiumRanks } from "./podium.ts";
import { QuizAvatar } from "./QuizAvatar.tsx";
import { quizChoiceLabel, quizChoiceText } from "./choice.ts";
import { sameChoices, type AnswerIntentState } from "./answer-intent.ts";
import {
  quizCorrectChoiceIds,
  quizAnswerChoiceIds,
  type QuizAnswer,
  type QuizCorrection,
  type QuizPublicQuestion,
  type QuizRank,
  type QuizSnapshot,
} from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { QuizTypedResults, quizTypedCorrection } from "./QuizTypedAnswer.tsx";
import {
  quizIsArranged,
  quizUsesChoices,
} from "../../../shared/quiz-question-types.ts";

import { Button, Timer } from "../../ui/components.tsx";
import "./quiz-runtime.css";
export function QuizPhaseLabel({ data }: { data: QuizSnapshot }) {
  const { t } = useLocale();
  const labels = {
    draft: ["Préparation", "Preparation"],
    lobby: ["Salon ouvert", "Lobby open"],
    countdown: ["Prêts ?", "Ready?"],
    question: ["À vous de jouer", "Your turn"],
    reveal: ["Révélation", "Reveal"],
    intermission: ["Question suivante", "Next question"],
    results: ["Résultats", "Results"],
    finished: ["Partie terminée", "Game finished"],
  } as const;
  return (
    <span className="quiz-phase">
      {data.session.paused
        ? t("En pause", "Paused")
        : t(labels[data.session.phase][0], labels[data.session.phase][1])}
    </span>
  );
}
export function QuizClock({
  seconds,
  paused,
}: {
  seconds: number | null;
  paused: boolean;
}) {
  const { t } = useLocale();
  return (
    <Timer
      seconds={seconds}
      state={paused ? "paused" : undefined}
      label={
        !paused && seconds === 0
          ? t("La phase se termine", "Phase ending")
          : undefined
      }
    />
  );
}
export function QuizConnection({
  stale,
  online,
  updatedAt,
  refresh,
  degraded = false,
}: {
  stale: boolean;
  online: boolean;
  updatedAt: number;
  refresh: () => unknown;
  degraded?: boolean;
}) {
  const { t, locale } = useLocale();
  return (
    <div className={"quiz-sync " + (stale ? "quiz-sync-stale" : "")}>
      <span>
        <span role="status">
          {!online
            ? t(
                "Hors ligne. Vos choix confirmés restent enregistrés.",
                "Offline. Confirmed choices stay recorded.",
              )
            : stale
              ? t(
                  "Lecture ancienne. Actualisez avant d’agir.",
                  "Older snapshot. Refresh before taking action.",
                )
              : degraded
                ? t(
                    "Actualisation périodique. Reconnexion en cours.",
                    "Periodic updates. Reconnecting.",
                  )
                : t("Mises à jour automatiques", "Automatic updates")}
        </span>
        {updatedAt > 0 && (
          <>
            {" "}
            · {t("Lu à", "Read at")}{" "}
            {new Date(updatedAt).toLocaleTimeString(locale)}
          </>
        )}
      </span>
      <Button
        className="secondary"
        onClick={() => refresh()}
        disabled={!online}
      >
        {t("Actualiser", "Refresh")}
      </Button>
    </div>
  );
}
export function QuizQuestion({
  question,
  media,
}: {
  question: QuizPublicQuestion;
  media?: (refs: QuizPublicQuestion["media"]) => React.ReactNode;
}) {
  return (
    <>
      <h1 className="quiz-question-text">
        <bdi>{question.text}</bdi>
      </h1>
      {media?.(question.media)}
    </>
  );
}
/** An ordering, a matching or a typed answer, written out on one line. */
export function quizTypedAnswerText(
  question: QuizPublicQuestion,
  answer: QuizAnswer | null | undefined,
) {
  if (!answer) return "";
  if (answer.text) return answer.text;
  const items = new Map(
    (question.questionType === "match"
      ? (question.pairs ?? [])
      : question.choices
    ).map((i) => [i.id, i.text]),
  );
  return (answer.order ?? [])
    .map((id, i) =>
      question.questionType === "match"
        ? `${question.choices[i]?.text ?? ""} = ${items.get(id) ?? ""}`
        : `${i + 1}. ${items.get(id) ?? ""}`,
    )
    .join(" · ");
}
export function QuizRevealReview({
  question,
  answer,
  media,
}: {
  question: QuizPublicQuestion;
  answer: QuizAnswer | null | undefined;
  media: (refs: QuizPublicQuestion["media"]) => React.ReactNode;
}) {
  const { t } = useLocale();
  const own = answer?.questionId === question.id ? answer : null;
  const selected = own ? quizAnswerChoiceIds(own) : [];
  const typed = !quizUsesChoices(question);
  const typedText = quizTypedAnswerText(question, own);
  const choices = question.choices.filter((choice) =>
    selected.includes(choice.id),
  );
  return (
    <section className="quiz-panel quiz-reveal-review">
      <h2>
        {typed
          ? t("Votre réponse", "Your answer")
          : t("Votre sélection", "Your selection")}
      </h2>
      {typed ? (
        <p>
          {typedText ? (
            <bdi>{typedText}</bdi>
          ) : (
            t("Aucune réponse enregistrée.", "No answer recorded.")
          )}
        </p>
      ) : choices.length ? (
        choices.map((choice) => (
          <div key={choice.id}>
            <p>
              <bdi>
                {quizChoiceLabel(
                  question,
                  choice.id,
                  "",
                  t("Choix illustré", "Illustrated choice"),
                )}
              </bdi>
            </p>
            {media(choice.media)}
          </div>
        ))
      ) : (
        <p>{t("Aucun choix enregistré.", "No choice recorded.")}</p>
      )}
      <h2>{t("Énoncé", "Question")}</h2>
      <p>
        <bdi>{question.text}</bdi>
      </p>
      {media(question.media)}
    </section>
  );
}
export function QuizCorrectionView({
  correction,
  question,
  media,
  headingRef,
  answered = 0,
  answer,
  mediaScope,
}: {
  headingRef?: Ref<HTMLHeadingElement>;
  correction: QuizCorrection;
  question: QuizPublicQuestion | null;
  media?: (refs: QuizPublicQuestion["media"]) => React.ReactNode;
  /** Question types: participants who answered, for the shares. */
  answered?: number;
  /** Question types: the participant's own answer, marked item by item. */
  answer?: QuizAnswer | null;
  /** Who reads the images: needed for a word cloud drawn from an image. */
  mediaScope?: { sessionKey: string; actor: QuizActor };
}) {
  const { t } = useLocale();
  const Heading = headingRef ? "h1" : "h2";
  const ids = quizCorrectChoiceIds(correction);
  const correctChoices = (question?.choices ?? [])
    .map((choice, index) => ({ choice, index }))
    .filter(({ choice }) => ids.includes(choice.id));
  const hasExplanation = Boolean(correction.explanation.trim());
  const legacyExplanations = correction.choices.filter(
    (choice) =>
      ids.includes(choice.id) &&
      ((!hasExplanation && choice.explanation.trim()) ||
        choice.explanationMedia.length),
  );
  return (
    <section
      className="quiz-correction"
      aria-label={t("Correction", "Correction")}
    >
      <Heading ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
        {correction.cancelled
          ? t("Question annulée", "Question cancelled")
          : correction.counts
            ? t("Résultats du sondage", "Poll results")
            : correction.words
              ? t("Le nuage de mots", "The word cloud")
              : correction.acceptedAnswers
                ? correction.acceptedAnswers.length > 1
                  ? t("Les réponses acceptées", "The accepted answers")
                  : t("La réponse acceptée", "The accepted answer")
                : question && quizIsArranged(question)
                  ? question.questionType === "match"
                    ? t("Les bonnes paires", "The right pairs")
                    : t("Le bon ordre", "The right order")
                  : correctChoices.length > 1
                    ? t("Les bonnes réponses", "The correct answers")
                    : t("La bonne réponse", "The correct answer")}
      </Heading>
      {correction.cancelled ? (
        <p>
          {t(
            "Cette question ne compte ni pour le score ni pour le départage.",
            "This question counts towards neither score nor tie-break.",
          )}
        </p>
      ) : quizTypedCorrection(correction) ? (
        <>
          <QuizTypedResults
            correction={correction}
            question={question}
            answered={answered}
            answer={answer}
            mediaScope={mediaScope}
          />
          {hasExplanation && <RichText text={correction.explanation} />}
          {media?.(correction.explanationMedia)}
        </>
      ) : correction.counts ? (
        <>
          <QuizPollResults counts={correction.counts} question={question} />
          {hasExplanation && <RichText text={correction.explanation} />}
          {media?.(correction.explanationMedia)}
        </>
      ) : (
        <>
          {correctChoices.length === 0 && (
            <p>{t("Réponse indisponible", "Answer unavailable")}</p>
          )}
          {correctChoices.map(({ choice, index }) => (
            <div key={choice.id}>
              <p
                className="quiz-correct-answer quiz-correct-choice"
                data-choice-index={index}
              >
                <span className="quiz-choice-symbol">
                  {String.fromCharCode(65 + index)}
                </span>{" "}
                <bdi>
                  {quizChoiceText(
                    choice,
                    t("Choix illustré", "Illustrated choice"),
                  )}
                </bdi>
              </p>
              {media?.(choice.media)}
            </div>
          ))}
          {hasExplanation && <RichText text={correction.explanation} />}
          {media?.(correction.explanationMedia)}
          {legacyExplanations.map((choice) => (
            <div key={choice.id}>
              {correctChoices.length > 1 && (
                <h3>
                  {quizChoiceLabel(
                    question,
                    choice.id,
                    "",
                    t("Choix illustré", "Illustrated choice"),
                  )}
                </h3>
              )}
              {!hasExplanation && choice.explanation && (
                <RichText text={choice.explanation} />
              )}
              {media?.(choice.explanationMedia)}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
/** How the votes of a poll split, one line per choice, with no correct answer. */
export function QuizPollResults({
  counts,
  question,
}: {
  counts: Record<string, number>;
  question: QuizPublicQuestion | null;
}) {
  const { t, locale } = useLocale();
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const format = new Intl.NumberFormat(locale);
  return (
    <>
      <ol className="quiz-poll-results">
        {(question?.choices ?? []).map((choice, index) => {
          const votes = counts[choice.id] ?? 0;
          const share = total ? Math.round((votes / total) * 100) : 0;
          return (
            <li
              key={choice.id}
              className="quiz-poll-result"
              data-choice-index={index}
            >
              <span className="quiz-choice-symbol" aria-hidden="true">
                {String.fromCharCode(65 + index)}
              </span>
              <bdi className="quiz-poll-label">
                {quizChoiceText(
                  choice,
                  t("Choix illustré", "Illustrated choice"),
                )}
              </bdi>
              <span className="quiz-poll-count">
                {format.format(votes)}{" "}
                {votes > 1 ? t("votes", "votes") : t("vote", "vote")} ·{" "}
                {`${share}\u202f%`}
              </span>
              <span
                className="quiz-poll-bar"
                aria-hidden="true"
                style={{ inlineSize: `${share}%` }}
              />
            </li>
          );
        })}
      </ol>
      <p className="quiz-poll-total">
        {total
          ? `${format.format(total)} ${total > 1 ? t("participants ont voté", "participants voted") : t("participant a voté", "participant voted")}`
          : t("Aucun vote", "No votes")}
      </p>
    </>
  );
}
export function QuizRanking({
  data,
  podium = false,
  animatePodium = false,
}: {
  data: QuizSnapshot;
  podium?: boolean;
  animatePodium?: boolean;
}) {
  const { t } = useLocale();
  const [all, setAll] = useState(false);
  const visibleCount = podium
    ? Math.max(10, data.leaderboard.filter((s) => s.rank <= 3).length)
    : 10;
  const scores = all
    ? data.leaderboard
    : data.leaderboard.slice(0, visibleCount);
  const podiumRanks = podium ? quizPodiumRanks(data.leaderboard) : [];
  const hidden = data.session.leaderboardVisible === false;
  if (hidden && data.role !== "organizer")
    return (
      <section
        className="quiz-ranking"
        aria-label={t("Classement", "Leaderboard")}
      >
        <h2>
          {t("Classement intermédiaire masqué", "Interim leaderboard hidden")}
        </h2>
        <p>
          {t(
            "Le classement du groupe sera visible aux résultats finaux. Votre résultat personnel reste disponible sur votre téléphone.",
            "The group leaderboard will be visible in the final results. Your personal result remains available on your phone.",
          )}
        </p>
      </section>
    );
  return (
    <section
      className="quiz-ranking"
      aria-label={t("Classement", "Leaderboard")}
    >
      <h2>
        {["results", "finished"].includes(data.session.phase)
          ? t("Classement final", "Final leaderboard")
          : t("Classement des manches révélées", "Revealed rounds leaderboard")}
      </h2>
      {hidden && (
        <p>
          {t(
            "Classement intermédiaire masqué aux participants et à la projection. Cette liste reste visible dans la console autorisée.",
            "The interim leaderboard is hidden from participants and projection. This list remains visible in the authorized console.",
          )}
        </p>
      )}
      {!scores.length ? (
        <p>
          {t(
            "Le classement apparaîtra après la première révélation.",
            "The leaderboard appears after the first reveal.",
          )}
        </p>
      ) : (
        <ol>
          {scores.map((score) => (
            <li
              key={score.id}
              className={
                podiumRanks.includes(score.rank)
                  ? "quiz-podium-player"
                  : undefined
              }
              data-rank={
                podiumRanks.includes(score.rank) ? score.rank : undefined
              }
              data-podium-step={
                animatePodium && podiumRanks.includes(score.rank)
                  ? podiumRanks.indexOf(score.rank)
                  : undefined
              }
              aria-current={
                score.id === data.participant?.id ? "true" : undefined
              }
            >
              <strong
                className={
                  podiumRanks.includes(score.rank)
                    ? "quiz-podium-accent"
                    : undefined
                }
              >
                {score.rank}
              </strong>
              <div className="quiz-identity">
                <QuizAvatar avatar={score.avatar} name={score.name} />
                <bdi>
                  {score.name}
                  {score.id === data.participant?.id && (
                    <small> · {t("Vous", "You")}</small>
                  )}
                </bdi>
              </div>
              <span>
                {score.score} <small>{score.score === 1 ? "pt" : "pts"}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
      {data.leaderboard.length > visibleCount && (
        <Button className="secondary" onClick={() => setAll((value) => !value)}>
          {all
            ? t("Réduire la liste", "Show fewer")
            : t("Afficher plus de rangs", "Show more ranks")}
        </Button>
      )}
      <p className="help">
        {t(
          "Une bonne réponse rapporte les points de sa question, 1 sauf indication contraire. À score égal, le temps actif cumulé des bonnes réponses retenues départage ; une égalité complète partage le rang.",
          "A correct answer earns its question’s points, 1 unless stated otherwise. Equal scores are ranked by cumulative active time for retained correct answers; a complete tie shares the rank.",
        )}
      </p>
    </section>
  );
}

export function QuizAnswerStatus({
  question,
  answer,
  editable,
}: {
  question: QuizPublicQuestion;
  answer: AnswerIntentState;
  editable: boolean;
}) {
  const { t } = useLocale();
  const label = (ids: string[]) =>
    question.choices
      .filter((choice) => ids.includes(choice.id))
      .map((choice) =>
        quizChoiceLabel(
          question,
          choice.id,
          "",
          t("Choix illustré", "Illustrated choice"),
        ),
      )
      .join(", ") || t("Aucun choix", "No choice");
  const state =
    answer.error && answer.status === "idle"
      ? "failed"
      : answer.status === "idle"
        ? answer.revision > 0 || answer.confirmed.length
          ? "confirmed"
          : "empty"
        : answer.status;
  const stateLabels = {
    sending: ["Enregistrement en cours", "Recording in progress"],
    uncertain: ["Envoi à vérifier", "Submission needs checking"],
    failed: ["Envoi non confirmé", "Submission unconfirmed"],
    confirmed: ["Réponse enregistrée", "Answer recorded"],
    empty:
      question.selectionMode === "multiple"
        ? ["Choisissez vos réponses", "Choose your answers"]
        : ["Choisissez une réponse", "Choose an answer"],
  } as const;
  return (
    <div
      className="quiz-answer-status"
      data-state={state}
      role="status"
      aria-live="polite"
    >
      <strong className="quiz-answer-state-label">
        {state === "empty" && !editable
          ? t("Aucune réponse enregistrée", "No answer recorded")
          : t(stateLabels[state][0], stateLabels[state][1])}
        {answer.showReceipt && (
          <Check
            key={answer.receiptCount}
            className="quiz-receipt-mark"
            aria-hidden="true"
          />
        )}
      </strong>
      {state === "confirmed" && !answer.confirmed.length && (
        <p>
          {t("Votre sélection a été effacée.", "Your selection was cleared.")}
        </p>
      )}
      {(state === "failed" || state === "uncertain") &&
        answer.confirmed.length > 0 &&
        !sameChoices(answer.desired, answer.confirmed) && (
          <p>
            {t("Dernière réponse enregistrée", "Last recorded answer")} ·{" "}
            <bdi>{label(answer.confirmed)}</bdi>
          </p>
        )}
    </div>
  );
}

export function QuizPersonalResult({
  result,
  final,
  assessment = false,
}: {
  result: Pick<QuizRank, "score" | "rank"> | null;
  final: boolean;
  /** An assessment shows the score alone, without a rank. */
  assessment?: boolean;
}) {
  const { t, locale } = useLocale();
  return (
    <section
      className="quiz-panel"
      aria-label={t("Votre résultat", "Your result")}
    >
      <h2>
        {final
          ? t("Votre résultat final", "Your final result")
          : t("Votre résultat personnel", "Your personal result")}
      </h2>
      {result ? (
        <dl className="quiz-timing">
          <div>
            <dt>{t("Votre score", "Your score")}</dt>
            <dd>
              {new Intl.NumberFormat(locale).format(result.score)}{" "}
              {result.score === 1 ? t("point", "point") : t("points", "points")}
            </dd>
          </div>
          {!assessment && (
            <div>
              <dt>{t("Votre rang", "Your rank")}</dt>
              <dd>{new Intl.NumberFormat(locale).format(result.rank)}</dd>
            </div>
          )}
        </dl>
      ) : (
        <p>
          {t(
            "Votre résultat personnel n’est pas disponible dans cette lecture. Actualisez pour le retrouver.",
            "Your personal result is unavailable in this snapshot. Refresh to recover it.",
          )}
        </p>
      )}
      {!assessment && (
        <p className="help">
          {t(
            "Calculé sur les manches révélées, même si votre place n’apparaît pas dans le classement affiché.",
            "Calculated from revealed rounds, even if your place is outside the displayed leaderboard.",
          )}
        </p>
      )}
    </section>
  );
}
