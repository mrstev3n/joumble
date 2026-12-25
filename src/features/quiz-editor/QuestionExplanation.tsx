import type { QuizQuestion } from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { MediaField } from "./Media.tsx";
import { choicesTakeImages, questionTakesImages } from "./model.ts";

export function QuestionExplanation({
  question: q,
  correctIds,
  workspaceId,
  onChange,
}: {
  question: QuizQuestion;
  correctIds: string[];
  workspaceId: string;
  onChange: (changes: Partial<QuizQuestion>) => void;
}) {
  const { t } = useLocale();
  const legacyNotes = q.choices.filter(
    (c) =>
      correctIds.includes(c.id) && (c.explanation || c.explanationMedia.length),
  );
  const loneLegacyNote =
    !q.explanation && legacyNotes.length === 1 ? legacyNotes[0] : undefined;
  const changeLegacy = (
    id: string,
    changes: Partial<(typeof q.choices)[number]>,
  ) =>
    onChange({
      choices: q.choices.map((c) => (c.id === id ? { ...c, ...changes } : c)),
    });

  return (
    <div className="quiz-answer-explanation">
      <label className="field">
        <span>
          {q.questionType === "poll"
            ? t(
                "Que retenir de ce sondage ?",
                "What should the room take from this poll?",
              )
            : q.questionType === "wordcloud"
              ? t(
                  "Que retenir de ce nuage de mots ?",
                  "What should the room take from this word cloud?",
                )
              : q.selectionMode === "multiple"
                ? t(
                    "Pourquoi ces réponses sont-elles correctes ?",
                    "Why are these answers correct?",
                  )
                : t(
                    "Pourquoi cette réponse est-elle correcte ?",
                    "Why is this answer correct?",
                  )}
        </span>
        <small>
          {t(
            "Expliquez le raisonnement en une ou deux phrases. Les participants le liront dans le corrigé.",
            "Explain the reasoning in one or two sentences. Participants will see it with the correct answer.",
          )}
        </small>
        <textarea
          id={`quiz-explanation-${q.id}`}
          maxLength={8000}
          rows={2}
          value={loneLegacyNote ? loneLegacyNote.explanation : q.explanation}
          onChange={(e) =>
            loneLegacyNote
              ? changeLegacy(loneLegacyNote.id, {
                  explanation: e.target.value,
                })
              : onChange({ explanation: e.target.value })
          }
        />
      </label>
      {/* Any question may reveal an image, a text-only one included: the
          engine only needs the question marked as illustrated. */}
      <MediaField
        label={t("Images du corrigé", "Correction images")}
        workspaceId={workspaceId}
        value={q.explanationMedia}
        onChange={(explanationMedia) =>
          onChange({
            explanationMedia,
            ...(explanationMedia.length > 0 && q.mediaMode !== "images"
              ? {
                  questionMedia: questionTakesImages(q) ? "images" : "text",
                  choiceMedia: choicesTakeImages(q) ? "images" : "text",
                  mediaMode: "images",
                }
              : {}),
          })
        }
      />
      {legacyNotes.map((c) => (
        <div key={c.id}>
          {c !== loneLegacyNote && c.explanation && (
            <label className="field">
              <span>
                {t("Explication du choix", "Explanation for choice")}{" "}
                {String.fromCharCode(65 + q.choices.indexOf(c))}
              </span>
              <textarea
                rows={2}
                maxLength={8000}
                value={c.explanation}
                onChange={(e) =>
                  changeLegacy(c.id, { explanation: e.target.value })
                }
              />
            </label>
          )}
          {c.explanationMedia.length > 0 && (
            <MediaField
              label={t("Images de cette explication", "Explanation images")}
              workspaceId={workspaceId}
              value={c.explanationMedia}
              onChange={(explanationMedia) =>
                changeLegacy(c.id, { explanationMedia })
              }
            />
          )}
        </div>
      ))}
    </div>
  );
}
