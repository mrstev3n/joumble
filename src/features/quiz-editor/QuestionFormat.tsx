import { useId, useState } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import type { QuizMediaMode, QuizQuestionType } from "../../../shared/quiz.ts";
import {
  quizIsArranged,
  quizIsTyped,
} from "../../../shared/quiz-question-types.ts";
import type { QuestionFormat } from "./model.ts";

export function FormatFields({
  format,
  onChange,
  hasQuestionImages = false,
  hasChoiceImages = false,
  hasSeveralKeys = false,
  hasManyChoices = false,
  selfPaced = false,
}: {
  format: QuestionFormat;
  onChange: (format: QuestionFormat) => void;
  hasQuestionImages?: boolean;
  hasChoiceImages?: boolean;
  hasSeveralKeys?: boolean;
  /** More than two answers: true or false is out of reach. */
  hasManyChoices?: boolean;
  /** Rythme libre: no room gathers the words of a cloud. */
  selfPaced?: boolean;
}) {
  const { t } = useLocale();
  const id = useId();
  const current = format.questionType ?? format.selectionMode;
  const kinds: [string, string, boolean][] = [
    ["single", t("Choix unique", "Single choice"), hasSeveralKeys],
    ["multiple", t("Choix multiples", "Multiple choice"), false],
    [
      "truefalse",
      t("Vrai ou faux", "True or false"),
      hasSeveralKeys || hasManyChoices,
    ],
    ["poll", t("Sondage", "Poll"), false],
    ["order", t("Remise en ordre", "Put in order"), hasChoiceImages],
    ["match", t("Association de paires", "Match pairs"), hasChoiceImages],
    ["short", t("Réponse courte", "Short answer"), false],
    // The word cloud becomes an activity of its own; a question already
    // written as a cloud keeps its type until it is changed.
    ...(current === "wordcloud"
      ? [
          ["wordcloud", t("Nuage de mots", "Word cloud"), false] as [
            string,
            string,
            boolean,
          ],
        ]
      : []),
  ];
  const typed = { questionType: format.questionType };
  const typeHelp: Partial<Record<string, string>> = {
    poll: t(
      "Aucune bonne réponse : la salle voit la répartition des votes, sans points.",
      "No correct answer: the room sees how the votes split, with no points.",
    ),
    order: t(
      "Écrivez les éléments dans le bon ordre. Chaque téléphone les reçoit mélangés ; chaque élément bien placé rapporte ses points.",
      "Write the items in the right order. Each phone gets them shuffled; each item in its place earns its points.",
    ),
    match: t(
      "Écrivez chaque paire sur une ligne. Les téléphones reçoivent la colonne de droite mélangée ; chaque paire juste rapporte ses points.",
      "Write each pair on one line. Phones get the right column shuffled; each right pair earns its points.",
    ),
    short: t(
      "Le participant écrit sa réponse. Elle est acceptée si elle correspond à l’une des réponses prévues, sans tenir compte des majuscules, des accents ni de la ponctuation.",
      "The participant types an answer. It is accepted when it matches one of the listed answers, ignoring capitals, accents and punctuation.",
    ),
    wordcloud: t(
      "Chacun écrit un mot ou une courte expression, sans bonne réponse ni points. La salle découvre le nuage à la révélation ; les mots grossiers en sont écartés.",
      "Everyone types a word or a short phrase, with no correct answer or points. The room sees the cloud at the reveal; rude words are left out.",
    ),
  };
  return (
    <div className="quiz-format-fields">
      <fieldset>
        <legend>{t("Réponse attendue", "Answer format")}</legend>
        {kinds.map(([kind, label, disabled]) => (
          <label className="checkbox" key={kind}>
            <input
              type="radio"
              name={id + "-selection"}
              checked={current === kind}
              disabled={disabled}
              onChange={() =>
                onChange({
                  ...format,
                  selectionMode: kind === "multiple" ? "multiple" : "single",
                  questionType:
                    kind === "single" || kind === "multiple"
                      ? undefined
                      : (kind as QuizQuestionType),
                })
              }
            />
            {label}
          </label>
        ))}
        {hasSeveralKeys && (
          <small>
            {t(
              "Gardez une seule bonne réponse pour passer au choix unique ou au vrai ou faux.",
              "Keep one correct answer to switch to single choice or true or false.",
            )}
          </small>
        )}
        {hasManyChoices && current !== "truefalse" && (
          <small>
            {t(
              "Gardez deux réponses pour passer au vrai ou faux.",
              "Keep two answers to switch to true or false.",
            )}
          </small>
        )}
        {hasChoiceImages && !quizIsArranged(typed) && (
          <small>
            {t(
              "Retirez les images des réponses pour passer à la remise en ordre ou aux paires.",
              "Remove the answer images to switch to ordering or pairs.",
            )}
          </small>
        )}
        {selfPaced && current === "wordcloud" && (
          <small>
            {t(
              "Le nuage de mots ne fonctionne pas en rythme libre : choisissez un autre type.",
              "A word cloud does not work at each participant's pace: choose another type.",
            )}
          </small>
        )}
        {typeHelp[current] && <small>{typeHelp[current]}</small>}
      </fieldset>
      <MediaChoice
        legend={t("Question", "Question")}
        name={id + "-question"}
        value={format.questionMedia}
        locked={hasQuestionImages}
        imagesLabel={t("Avec une image", "With an image")}
        lockedHelp={t(
          "Retirez l’image pour revenir au texte seul.",
          "Remove the question image to switch to text only.",
        )}
        onChange={(questionMedia) => onChange({ ...format, questionMedia })}
      />
      {!quizIsArranged(typed) && !quizIsTyped(typed) && (
        <MediaChoice
          legend={t("Réponses", "Answers")}
          name={id + "-choices"}
          value={format.choiceMedia}
          locked={hasChoiceImages}
          imagesLabel={t("Avec des images", "With images")}
          lockedHelp={t(
            "Retirez les images pour revenir au texte seul.",
            "Remove the answer images to switch to text only.",
          )}
          onChange={(choiceMedia) => onChange({ ...format, choiceMedia })}
        />
      )}
    </div>
  );
}

export function NewQuestionForm({
  onAdd,
  onCancel,
}: {
  onAdd: (format: QuestionFormat) => void;
  onCancel?: () => void;
}) {
  const { t } = useLocale();
  const [format, setFormat] = useState<QuestionFormat>({
    selectionMode: "single",
    questionMedia: "text",
    choiceMedia: "text",
  });
  return (
    <section className="form-panel">
      <h3>{t("Type de question", "Question type")}</h3>
      <FormatFields format={format} onChange={setFormat} />
      <div className="quiz-actions">
        <Button className="secondary" onClick={() => onAdd(format)}>
          {t("Créer la question", "Create question")}
        </Button>
        {onCancel && (
          <Button className="secondary" onClick={onCancel}>
            {t("Annuler", "Cancel")}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Text only or with images, for the question or for its answers. */
function MediaChoice({
  legend,
  name,
  value,
  locked,
  imagesLabel,
  lockedHelp,
  onChange,
}: {
  legend: string;
  name: string;
  value: QuizMediaMode;
  locked: boolean;
  imagesLabel: string;
  lockedHelp: string;
  onChange: (value: QuizMediaMode) => void;
}) {
  const { t } = useLocale();
  return (
    <fieldset>
      <legend>{legend}</legend>
      <label className="checkbox">
        <input
          type="radio"
          name={name}
          checked={value === "text"}
          disabled={locked}
          onChange={() => onChange("text")}
        />
        {t("Texte seul", "Text only")}
      </label>
      <label className="checkbox">
        <input
          type="radio"
          name={name}
          checked={value === "images"}
          onChange={() => onChange("images")}
        />
        {imagesLabel}
      </label>
      {locked && <small>{lockedHelp}</small>}
    </fieldset>
  );
}
