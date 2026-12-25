import {
  QUIZ_POINTS_MAX,
  quizCorrectChoiceIds,
  quizQuestionPoints,
} from "../../../shared/quiz.ts";
import type { QuizContent, QuizQuestion } from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Field, Select } from "../../ui/components.tsx";
import { Fold } from "./Fold.tsx";
import { FormatFields } from "./QuestionFormat.tsx";
import { ImageDisplayField } from "./ImageDisplay.tsx";
import { HintField } from "./Jokers.tsx";
import { MediaField } from "./Media.tsx";
import { CloudShapeField } from "./CloudShape.tsx";
import { QuestionExplanation } from "./QuestionExplanation.tsx";
import { QuestionTiming } from "./Timing.tsx";
import {
  choicesTakeImages,
  formatFields,
  questionFormat,
  questionTakesImages,
  questionTypeFields,
} from "./model.ts";
import {
  quizIsArranged,
  quizIsTyped,
  quizIsUnscored,
} from "../../../shared/quiz-question-types.ts";

/** Right column of the editor: what the room does not see of the selected question. */
export function QuestionPanel({
  content,
  question: q,
  workspaceId,
  onChange,
  imageRequest,
}: {
  content: QuizContent;
  question: QuizQuestion;
  workspaceId: string;
  onChange: (changes: Partial<QuizQuestion>) => void;
  /** Bumped by the stage link: opens the question image picker. */
  imageRequest?: number;
}) {
  const { t } = useLocale();
  const correctIds = quizCorrectChoiceIds(q);
  const questionImages = questionTakesImages(q);
  const choiceImages = choicesTakeImages(q);
  // A poll or a word cloud: no correct answer, no points, no hint.
  const poll = quizIsUnscored(q);
  const arranged = quizIsArranged(q);
  // Related settings sit together, each next to what it acts on: the type,
  // then the images it asks for, then scoring and time, then the reveal.
  return (
    <>
      <Fold
        id="type"
        title={t("Type de question", "Question type")}
        className="quiz-panel-section"
      >
        <FormatFields
          format={questionFormat(q)}
          hasQuestionImages={q.media.length > 0}
          hasChoiceImages={q.choices.some((c) => c.media.length > 0)}
          hasSeveralKeys={correctIds.length > 1}
          hasManyChoices={q.choices.length > 2}
          selfPaced={content.settings.pace === "self"}
          onChange={(format) =>
            onChange(
              questionTypeFields(q, format, [
                t("Vrai", "True"),
                t("Faux", "False"),
              ]),
            )
          }
        />
      </Fold>
      {q.questionType === "wordcloud" && (
        <Fold
          id="cloud-shape"
          title={t("Forme du nuage", "Cloud shape")}
          className="quiz-panel-section"
        >
          <CloudShapeField
            question={q}
            workspaceId={workspaceId}
            onChange={onChange}
          />
        </Fold>
      )}
      {questionImages && (
        <Fold
          id="question-image"
          title={t("Image de la question", "Question image")}
          className="quiz-panel-section"
        >
          <MediaField
            label={t("Image de la question", "Question image")}
            hideLabel
            workspaceId={workspaceId}
            value={q.media}
            onChange={(media) => onChange({ media })}
            openRequest={imageRequest}
          />
          {q.media.length > 0 && (
            <ImageDisplayField question={q} onChange={onChange} />
          )}
        </Fold>
      )}
      {choiceImages && !arranged && !quizIsTyped(q) && (
        <Fold
          id="answer-images"
          title={t("Images des réponses", "Answer images")}
          className="quiz-panel-section"
        >
          {q.choices.map((choice, j) => (
            <MediaField
              key={choice.id}
              label={`${t("Réponse", "Answer")} ${String.fromCharCode(65 + j)}`}
              workspaceId={workspaceId}
              value={choice.media}
              onChange={(media) =>
                onChange({
                  choices: q.choices.map((c, k) =>
                    k === j ? { ...c, media } : c,
                  ),
                })
              }
            />
          ))}
        </Fold>
      )}
      <Fold
        id="score"
        title={
          poll
            ? t("Temps de réponse", "Answer time")
            : t("Points et temps", "Points and time")
        }
        className="quiz-panel-section"
      >
        {!poll && (
          <label className="field">
            {arranged
              ? q.questionType === "match"
                ? t("Points par paire juste", "Points per right pair")
                : t("Points par élément bien placé", "Points per item in place")
              : t(
                  "Points pour une bonne réponse",
                  "Points for a correct answer",
                )}
            <Select
              value={String(quizQuestionPoints(q))}
              onChange={(e) => {
                const points = Number(e.target.value);
                onChange({ points: points > 1 ? points : undefined });
              }}
            >
              {Array.from({ length: QUIZ_POINTS_MAX }, (_, i) => i + 1).map(
                (n) => (
                  <option key={n} value={n}>
                    {n === 1
                      ? t("1 point", "1 point")
                      : `${n} ${t("points", "points")}`}
                  </option>
                ),
              )}
            </Select>
          </label>
        )}
        <QuestionTiming
          content={content}
          question={q}
          onChange={(timing) => onChange({ timing })}
        />
      </Fold>
      {content.settings.jokers?.includes("hint") && !poll && (
        <Fold
          id="hint"
          title={t("Joker Indice", "Hint joker")}
          className="quiz-panel-section"
        >
          <HintField question={q} onChange={onChange} />
        </Fold>
      )}
      <Fold
        id="reveal"
        title={t("Corrigé", "Answer reveal")}
        className="quiz-panel-section"
      >
        {correctIds.length > 0 || poll || arranged || quizIsTyped(q) ? (
          <QuestionExplanation
            question={q}
            correctIds={correctIds}
            workspaceId={workspaceId}
            onChange={onChange}
          />
        ) : (
          <p className="help">
            {t(
              "Cochez la bonne réponse sur la scène pour écrire le corrigé.",
              "Tick the correct answer on the stage to write the reveal.",
            )}
          </p>
        )}
      </Fold>
      {(!q.text.trim() || q.internalTitle) && (
        <Fold
          id="internal-title"
          title={t("Nom dans la liste", "Name in the list")}
          className="quiz-panel-section"
        >
          <Field
            label={t("Nom pour votre équipe", "Name for your team")}
            hint={t(
              "Remplace le texte absent dans la liste des questions et dans les résultats. Les participants ne le voient pas.",
              "Stands in for the missing text in the question list and the results. Participants do not see it.",
            )}
            maxLength={200}
            value={q.internalTitle}
            onChange={(e) => onChange({ internalTitle: e.target.value })}
          />
        </Fold>
      )}
    </>
  );
}
