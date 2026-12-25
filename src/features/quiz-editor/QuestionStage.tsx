import { Plus, X } from "lucide-react";
import { quizCorrectChoiceIds } from "../../../shared/quiz.ts";
import type { QuizQuestion } from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { ImageDropZone, PrivateImage } from "./Media.tsx";
import { choicesTakeImages, newChoice, questionTakesImages } from "./model.ts";
import { QuestionTypeStage } from "./QuestionTypeStage.tsx";
import { quizUsesChoices } from "../../../shared/quiz-question-types.ts";

/** Single or multiple choice: the answer key written the way the engine stores it. */
export function answerKey(question: QuizQuestion, ids: string[]) {
  return question.selectionMode === "multiple"
    ? { correctChoiceId: null, correctChoiceIds: ids }
    : { correctChoiceId: ids[0] ?? null, correctChoiceIds: undefined };
}

/**
 * The question written in place, on the dark stage the room will see: the
 * question band, its images, then one coloured tile per choice with its shape
 * and the tick that marks a correct answer.
 */
export function QuestionStage({
  question: q,
  workspaceId,
  onChange,
  onEditImages,
  typeHelp,
}: {
  question: QuizQuestion;
  /** Replaces the note under a poll or a word cloud, for a live activity. */
  typeHelp?: string;
  workspaceId: string;
  onChange: (changes: Partial<QuizQuestion>) => void;
  /** Images are chosen and described in the settings column. */
  onEditImages: () => void;
}) {
  const { t } = useLocale();
  const correctIds = quizCorrectChoiceIds(q);
  const multiple = q.selectionMode === "multiple";
  const poll = q.questionType === "poll";
  const fixedChoices = q.questionType === "truefalse";
  const images = questionTakesImages(q);
  const choiceImages = choicesTakeImages(q);
  const letter = (j: number) => String.fromCharCode(65 + j);
  return (
    <div className="quiz-theme quiz-stage" data-theme="dark">
      <label className="quiz-stage-question">
        <span className="editor-sr">
          {t("Question affichée", "Displayed question")}
        </span>
        <textarea
          maxLength={4000}
          rows={2}
          value={q.text}
          placeholder={t("Écrivez la question", "Write the question")}
          onChange={(e) => onChange({ text: e.target.value })}
        />
      </label>
      {images &&
        (q.media.length ? (
          <div
            className="quiz-stage-media"
            data-count={Math.min(q.media.length, 4)}
          >
            {q.media.map((m, i) => (
              <PrivateImage key={`${m.id}:${m.version}:${i}`} media={m} />
            ))}
          </div>
        ) : (
          <ImageDropZone
            workspaceId={workspaceId}
            label={t(
              "Ajouter l’image de la question",
              "Add the question image",
            )}
            onAdd={(image) =>
              onChange({
                media: [{ id: image.id, version: image.version, alt: "" }],
              })
            }
            onMore={onEditImages}
          />
        ))}
      {!quizUsesChoices(q) ? (
        <QuestionTypeStage
          question={q}
          onChange={onChange}
          typeHelp={typeHelp}
        />
      ) : (
        <fieldset className="quiz-stage-choices">
          <legend className="editor-sr">
            {poll
              ? t("Choix du sondage", "Poll choices")
              : multiple
                ? t("Choix et bonnes réponses", "Choices and correct answers")
                : t("Choix et bonne réponse", "Choices and correct answer")}
          </legend>
          {poll && (
            <p className="quiz-stage-help">
              {typeHelp ??
                t(
                  "Sondage : aucune bonne réponse, la salle découvre la répartition des votes.",
                  "Poll: no correct answer, the room discovers how the votes split.",
                )}
            </p>
          )}
          {multiple && !poll && (
            <p className="quiz-stage-help">
              {t(
                "Cochez au moins deux bonnes réponses. Laissez au moins une réponse incorrecte décochée.",
                "Mark at least two correct answers. Leave at least one incorrect answer unchecked.",
              )}
            </p>
          )}
          <ol className="quiz-stage-grid">
            {q.choices.map((choice, j) => {
              const correct = correctIds.includes(choice.id);
              const change = (value: Partial<typeof choice>) =>
                onChange({
                  choices: q.choices.map((c, k) =>
                    j === k ? { ...c, ...value } : c,
                  ),
                });
              return (
                <li
                  key={choice.id}
                  className="quiz-stage-choice"
                  data-choice-index={j}
                  data-correct={correct || undefined}
                >
                  <div className="quiz-stage-choice-row">
                    <span className="quiz-choice-symbol" aria-hidden="true">
                      {letter(j)}
                    </span>
                    <label className="quiz-stage-choice-text">
                      <span className="editor-sr">
                        {t("Choix", "Choice")} {letter(j)}
                      </span>
                      <textarea
                        maxLength={2000}
                        rows={1}
                        value={choice.text}
                        placeholder={`${t("Réponse", "Answer")} ${letter(j)}`}
                        onChange={(e) => change({ text: e.target.value })}
                      />
                    </label>
                    {!poll && (
                      <label
                        className="quiz-stage-correct"
                        title={t("Bonne réponse", "Correct answer")}
                      >
                        <input
                          type={multiple ? "checkbox" : "radio"}
                          name={`correct-${q.id}`}
                          checked={correct}
                          onChange={(event) =>
                            onChange(
                              answerKey(
                                q,
                                multiple
                                  ? event.target.checked
                                    ? [...correctIds, choice.id]
                                    : correctIds.filter(
                                        (id) => id !== choice.id,
                                      )
                                  : [choice.id],
                              ),
                            )
                          }
                        />
                        <span className="editor-sr">
                          {letter(j)} · {t("Bonne réponse", "Correct answer")}
                        </span>
                      </label>
                    )}
                    {q.choices.length > 2 && !fixedChoices && (
                      <Button
                        className="quiz-stage-remove icon-button"
                        aria-label={`${t("Retirer le choix", "Remove choice")} ${letter(j)}`}
                        onClick={() =>
                          onChange({
                            choices: q.choices.filter(
                              (c) => c.id !== choice.id,
                            ),
                            ...answerKey(
                              q,
                              correctIds.filter((id) => id !== choice.id),
                            ),
                          })
                        }
                      >
                        <X size={16} aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  {choiceImages && choice.media.length > 0 && (
                    <div className="quiz-stage-choice-media">
                      <PrivateImage media={choice.media[0]} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {q.choices.length < 6 && !fixedChoices && (
            <Button
              className="quiz-stage-add"
              onClick={() => onChange({ choices: [...q.choices, newChoice()] })}
            >
              <Plus size={18} aria-hidden="true" />
              {t("Ajouter un choix", "Add a choice")}
              <span className="quiz-stage-add-count">{q.choices.length}/6</span>
            </Button>
          )}
        </fieldset>
      )}
    </div>
  );
}
