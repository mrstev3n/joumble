import { useId } from "react";
import {
  quizIsAssessment,
  quizIsRemote,
  quizLaunchSettings,
  type QuizDelivery,
  type QuizSettings,
} from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";

/**
 * How a prepared game will be played: in the room or remotely, and whether it
 * is an assessment. Chosen before the lobby opens, which freezes it. Each
 * choice keeps a short name and its explanation as a separate description.
 */
export function LaunchChoice({
  settings,
  disabled,
  busy,
  heading,
  onChange,
}: {
  settings: QuizSettings;
  disabled?: boolean;
  /** The last choice is being saved; the choices stay usable. */
  busy?: boolean;
  /** In a settings panel, the legend becomes the panel's title. */
  heading?: boolean;
  onChange: (settings: QuizSettings) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const delivery: QuizDelivery = quizIsRemote(settings) ? "remote" : "room";
  const assessment = quizIsAssessment(settings);
  const set = (launch: { delivery?: QuizDelivery; assessment?: boolean }) =>
    onChange(quizLaunchSettings(settings, { delivery, assessment, ...launch }));
  const options: {
    key: string;
    type: "radio" | "checkbox";
    label: string;
    help: string;
    checked: boolean;
    change: (checked: boolean) => void;
  }[] = [
    {
      key: "room",
      type: "radio",
      label: t("En salle", "In the room"),
      help: t(
        "Les questions passent sur l’écran projeté ; les téléphones servent à répondre.",
        "Questions show on the projected screen; phones are used to answer.",
      ),
      checked: delivery === "room",
      change: () => set({ delivery: "room" }),
    },
    {
      key: "remote",
      type: "radio",
      label: t("À distance", "Remote"),
      help: t(
        "Chacun suit la question et son image sur son propre écran, par exemple en visioconférence, sans projection ni participant sur scène.",
        "Everyone follows the question and its image on their own screen, during a video call for example, with no projection and no participant on stage.",
      ),
      checked: delivery === "remote",
      change: () => set({ delivery: "remote" }),
    },
    {
      key: "assessment",
      type: "checkbox",
      label: t("Évaluation", "Assessment"),
      help: t(
        "Sans joker ni classement, et sans correction pendant la partie ; chacun voit son score aux résultats. Les sorties de la page sont comptées, sans pouvoir être empêchées.",
        "No joker or leaderboard, and no correction during the game; everyone sees their score in the results. Leaving the page is counted, as it cannot be prevented.",
      ),
      checked: assessment,
      change: (checked) => set({ assessment: checked }),
    },
  ];
  const title = t("Déroulement", "How it is played");
  return (
    <fieldset
      className="launch-choice"
      disabled={disabled}
      aria-busy={busy || undefined}
      aria-labelledby={heading ? id + "-title" : undefined}
    >
      {heading ? <h2 id={id + "-title"}>{title}</h2> : <legend>{title}</legend>}
      {options.map((option) => (
        <label className="checkbox" key={option.key}>
          <input
            type={option.type}
            name={option.type === "radio" ? id + "-delivery" : undefined}
            checked={option.checked}
            aria-labelledby={id + "-" + option.key}
            aria-describedby={id + "-" + option.key + "-help"}
            onChange={(e) => option.change(e.target.checked)}
          />
          <span>
            <span id={id + "-" + option.key}>{option.label}</span>
            <small id={id + "-" + option.key + "-help"}>{option.help}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
