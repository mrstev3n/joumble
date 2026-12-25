import { Check } from "lucide-react";
import {
  quizCorrectChoiceIds,
  type QuizSnapshot,
  type QuizStageView,
} from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { QuizAvatar } from "../quiz-play/QuizAvatar.tsx";

/**
 * The phone of the player on stage, drawn by the room screen from what the
 * server sends it. Never a capture: only the game, the display name and the
 * avatar.
 */
export function StagePhone({
  stage,
  data,
}: {
  stage: QuizStageView;
  data: QuizSnapshot;
}) {
  const { t } = useLocale();
  const { session, question, correction } = data;
  const phase = session.phase;
  const round = phase === "question" || phase === "reveal";
  const correct =
    phase === "reveal" && correction && !correction.cancelled
      ? quizCorrectChoiceIds(correction)
      : [];
  const jokerNames = {
    hint: t("Indice", "Hint"),
    fifty: t("50/50", "50/50"),
    peek: t("Coup d’œil", "Quick look"),
  } as const;
  const status = !round
    ? null
    : phase === "question"
      ? stage.answered
        ? stage.choiceIds
          ? t("Choix en direct", "Live choice")
          : t("Réponse envoyée", "Answer sent")
        : t("Réfléchit…", "Thinking…")
      : correction?.cancelled
        ? t("Question annulée", "Question cancelled")
        : correction?.counts
          ? stage.answered
            ? t("A voté", "Voted")
            : t("Pas de vote", "No vote")
          : stage.correct
            ? t("Bonne réponse", "Correct answer")
            : stage.answered
              ? t("Mauvaise réponse", "Wrong answer")
              : t("Pas de réponse", "No answer");
  return (
    <aside
      className="quiz-room-stage"
      aria-label={t("Sur scène", "On stage") + " : " + stage.participant.name}
    >
      <div className="stage-phone">
        <header className="stage-phone-head">
          <QuizAvatar
            avatar={stage.participant.avatar}
            name={stage.participant.name}
          />
          <strong>
            <bdi>{stage.participant.name}</bdi>
          </strong>
          <span className="stage-phone-badge">
            {t("Sur scène", "On stage")}
          </span>
        </header>
        <div className="stage-phone-screen" key={phase + session.roundIndex}>
          {round && question ? (
            <>
              <p className="stage-phone-eyebrow">
                {t("Question", "Question")} {session.roundIndex + 1} /{" "}
                {session.questionCount}
              </p>
              <ol className="stage-phone-choices">
                {question.choices.map((choice, index) => {
                  const chosen = stage.choiceIds?.includes(choice.id) ?? false;
                  const good = correct.includes(choice.id);
                  return (
                    <li
                      key={choice.id}
                      className="stage-choice"
                      data-choice-index={index}
                      data-chosen={chosen || undefined}
                      data-dim={
                        (phase === "reveal" &&
                          !correction?.counts &&
                          !good &&
                          !chosen) ||
                        undefined
                      }
                    >
                      <span className="stage-choice-letter" aria-hidden="true">
                        {String.fromCharCode(65 + index)}
                      </span>
                      <bdi>
                        {choice.text ||
                          choice.media[0]?.alt ||
                          t("Choix illustré", "Illustrated choice")}
                      </bdi>
                      {good && (
                        <Check
                          aria-label={t("Bonne réponse", "Correct answer")}
                        />
                      )}
                      {chosen && (
                        <span className="stage-choice-mine">
                          {t("son choix", "their choice")}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
              <p
                className="stage-phone-status"
                data-correct={stage.correct ?? undefined}
              >
                {status}
                {stage.points !== null && (
                  <strong>
                    {" "}
                    +{stage.points} {stage.points === 1 ? "pt" : "pts"}
                  </strong>
                )}
              </p>
              {stage.joker && (
                <p className="stage-phone-joker">
                  {t("Joker joué :", "Joker played:")} {jokerNames[stage.joker]}
                </p>
              )}
            </>
          ) : (
            <p className="stage-phone-wait">
              {phase === "countdown"
                ? t("Prêt à jouer", "Ready to play")
                : phase === "results" || phase === "finished"
                  ? t("Partie terminée", "Game complete")
                  : t(
                      "La prochaine question arrive",
                      "The next question is coming",
                    )}
            </p>
          )}
        </div>
        <footer className="stage-phone-foot">
          {stage.rank !== null && (
            <span>
              {t("Place", "Place")} <strong>{stage.rank}</strong>
            </span>
          )}
          <span>
            <strong>{stage.score}</strong> {stage.score === 1 ? "pt" : "pts"}
          </span>
          {stage.streak !== null && (
            <span>
              {t("Série", "Streak")} <strong>{stage.streak}</strong>
            </span>
          )}
          {stage.practice && (
            <span className="stage-phone-practice">
              {t("Choix en direct", "Live choice")}
            </span>
          )}
        </footer>
      </div>
    </aside>
  );
}
