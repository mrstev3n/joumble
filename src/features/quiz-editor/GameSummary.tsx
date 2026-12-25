import { Link } from "react-router";
import { ArrowLeft, Check, Pencil, Play, Settings } from "lucide-react";
import {
  estimateQuizDuration,
  quizCorrectChoiceIds,
  quizIsSelfPaced,
  type QuizContent,
  type QuizSettings,
} from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { Shell } from "../organizer-space/Shell.tsx";
import { PageHead } from "../organizer-space/ui.tsx";
import { LaunchChoice } from "./LaunchChoice.tsx";

/**
 * A prepared game as the organizer finds it: what will be played, read only,
 * with the three things to do next. Editing stays one click away.
 */
export function GameSummary({
  content,
  code,
  issues,
  canOpen,
  opening,
  onOpen,
  onEdit,
  onSettings,
  launchBusy,
  onLaunch,
}: {
  content: QuizContent;
  code?: string;
  issues: number;
  canOpen: boolean;
  opening: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onSettings: () => void;
  /** While the launch choice is being saved; absent without the right to prepare. */
  launchBusy?: boolean;
  onLaunch?: (settings: QuizSettings) => void;
}) {
  const { t } = useLocale();
  const count = content.questions.length;
  const total = estimateQuizDuration(content).totalSeconds;
  const length = `${Math.floor(total / 60)} min${total % 60 ? ` ${total % 60} s` : ""}`;
  return (
    <Shell>
      <div className="game-summary">
        <Link className="button text-button" to="/app/parties">
          <ArrowLeft size={16} aria-hidden="true" />
          {t("Parties", "Games")}
        </Link>
        <PageHead
          title={content.title || t("Partie sans titre", "Untitled game")}
          intro={t(
            "Cette partie est une copie de votre activité, avec son propre code, ses participants et son historique. La modifier ne change pas l’activité d’origine.",
            "This game is a copy of your activity, with its own code, participants and history. Editing it does not change the original activity.",
          )}
        >
          <Button className="secondary" onClick={onSettings}>
            <Settings size={16} aria-hidden="true" />
            {t("Réglages", "Settings")}
          </Button>
          <Button className="secondary" onClick={onEdit}>
            <Pencil size={16} aria-hidden="true" />
            {t("Modifier", "Edit")}
          </Button>
          <Button
            onClick={onOpen}
            disabled={!canOpen || opening || launchBusy}
            aria-busy={opening}
          >
            <Play size={16} aria-hidden="true" />
            {opening
              ? t("Ouverture…", "Opening…")
              : quizIsSelfPaced(content.settings)
                ? t("Choisir la date de fin", "Choose the end date")
                : t("Ouvrir le salon", "Open lobby")}
          </Button>
        </PageHead>
        <dl className="game-summary-facts">
          {code && (
            <div>
              <dt>{t("Code", "Code")}</dt>
              <dd>{code}</dd>
            </div>
          )}
          <div>
            <dt>{t("Questions", "Questions")}</dt>
            <dd>{count}</dd>
          </div>
          <div>
            <dt>{t("Durée estimée", "Estimated length")}</dt>
            <dd>{length}</dd>
          </div>
        </dl>
        {onLaunch && (
          <LaunchChoice
            settings={content.settings}
            disabled={opening}
            busy={launchBusy}
            onChange={onLaunch}
          />
        )}
        {issues > 0 && (
          <p className="notice warning" role="status">
            {issues > 1
              ? t(
                  `${issues} points sont à compléter avant d’ouvrir le salon. Choisissez « Modifier » pour les voir.`,
                  `${issues} items need completing before opening the lobby. Choose “Edit” to see them.`,
                )
              : t(
                  "Un point est à compléter avant d’ouvrir le salon. Choisissez « Modifier » pour le voir.",
                  "One item needs completing before opening the lobby. Choose “Edit” to see it.",
                )}
          </p>
        )}
        <ol className="game-summary-questions">
          {content.questions.map((question, index) => {
            const correct = quizCorrectChoiceIds(question);
            return (
              <li key={question.id}>
                <span className="game-summary-number">{index + 1}</span>
                <div>
                  <p className="game-summary-text">
                    <bdi>
                      {question.text ||
                        t("Question en image", "Picture question")}
                    </bdi>
                  </p>
                  <ul>
                    {question.choices.map((choice, letter) => {
                      const right = correct.includes(choice.id);
                      return (
                        <li key={choice.id} data-correct={right || undefined}>
                          <span aria-hidden="true">
                            {String.fromCharCode(65 + letter)}
                          </span>
                          <bdi>
                            {choice.text || t("Réponse en image", "Picture")}
                          </bdi>
                          {right && (
                            <span className="game-summary-right">
                              <Check size={14} aria-hidden="true" />
                              {t("Bonne réponse", "Correct answer")}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </Shell>
  );
}
