import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import type { QuizChoice, QuizQuestion } from "../../../shared/quiz.ts";
import {
  QUIZ_ACCEPTED_MAX,
  QUIZ_ARRANGE_MAX,
  QUIZ_SHORT_ANSWER_MAX,
} from "../../../shared/quiz-question-types.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { moveItem, newChoice, withPair } from "./model.ts";

/**
 * Question types on the editor stage: items to order, pairs to match,
 * accepted spellings of a short answer, or the word cloud's note.
 */
export function QuestionTypeStage({
  question: q,
  onChange,
  typeHelp,
}: {
  question: QuizQuestion;
  onChange: (changes: Partial<QuizQuestion>) => void;
  typeHelp?: string;
}) {
  const { t } = useLocale();
  if (q.questionType === "short")
    return <AcceptedAnswers question={q} onChange={onChange} />;
  if (q.questionType === "wordcloud")
    return (
      <div className="quiz-stage-choices">
        <p className="quiz-stage-help">
          {typeHelp ??
            t(
              "Nuage de mots : chaque participant écrit un mot ou une courte expression, 30 caractères au plus. Les réponses identiques, aux majuscules et aux accents près, grossissent ensemble.",
              "Word cloud: each participant types a word or a short phrase, 30 characters at most. Answers that only differ by capitals or accents grow together.",
            )}
        </p>
      </div>
    );
  const match = q.questionType === "match";
  const change = (choices: QuizChoice[]) => onChange({ choices });
  const edit = (j: number, value: Partial<QuizChoice>) =>
    change(q.choices.map((c, k) => (k === j ? { ...c, ...value } : c)));
  return (
    <fieldset className="quiz-stage-choices">
      <legend className="editor-sr">
        {match
          ? t("Paires à associer", "Pairs to match")
          : t("Éléments dans le bon ordre", "Items in the right order")}
      </legend>
      <p className="quiz-stage-help">
        {match
          ? t(
              "Une paire par ligne. Les téléphones reçoivent la colonne de droite mélangée.",
              "One pair per line. Phones get the right column shuffled.",
            )
          : t(
              "Écrivez les éléments dans le bon ordre, du premier au dernier. Les téléphones les reçoivent mélangés.",
              "Write the items in the right order, first to last. Phones get them shuffled.",
            )}
      </p>
      <ol className="quiz-stage-grid quiz-stage-list">
        {q.choices.map((choice, j) => {
          const n = j + 1;
          return (
            <li
              key={choice.id}
              className="quiz-stage-choice"
              data-choice-index={j}
            >
              <div className="quiz-stage-choice-row">
                <span className="quiz-choice-symbol" aria-hidden="true">
                  {match ? String.fromCharCode(65 + j) : n}
                </span>
                <label className="quiz-stage-choice-text">
                  <span className="editor-sr">
                    {match
                      ? `${t("Paire", "Pair")} ${n}, ${t("à gauche", "left")}`
                      : `${t("Élément", "Item")} ${n}`}
                  </span>
                  <textarea
                    maxLength={2000}
                    rows={1}
                    value={choice.text}
                    placeholder={
                      match
                        ? t("Élément", "Item")
                        : `${t("Élément", "Item")} ${n}`
                    }
                    onChange={(e) => edit(j, { text: e.target.value })}
                  />
                </label>
                {match && (
                  <label className="quiz-stage-choice-text">
                    <span className="editor-sr">
                      {t("Paire", "Pair")} {n}, {t("à droite", "right")}
                    </span>
                    <textarea
                      maxLength={2000}
                      rows={1}
                      value={choice.pair?.text ?? ""}
                      placeholder={t("Son associé", "Its match")}
                      onChange={(e) =>
                        edit(j, {
                          pair: {
                            id: choice.pair?.id ?? crypto.randomUUID(),
                            text: e.target.value,
                          },
                        })
                      }
                    />
                  </label>
                )}
                {!match && (
                  <>
                    <Button
                      className="quiz-stage-remove icon-button"
                      aria-label={`${t("Monter l’élément", "Move item up")} ${n}`}
                      disabled={j === 0}
                      onClick={() => change(moveItem(q.choices, j, -1))}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      className="quiz-stage-remove icon-button"
                      aria-label={`${t("Descendre l’élément", "Move item down")} ${n}`}
                      disabled={j === q.choices.length - 1}
                      onClick={() => change(moveItem(q.choices, j, 1))}
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </Button>
                  </>
                )}
                {q.choices.length > 2 && (
                  <Button
                    className="quiz-stage-remove icon-button"
                    aria-label={`${match ? t("Retirer la paire", "Remove pair") : t("Retirer l’élément", "Remove item")} ${n}`}
                    onClick={() =>
                      change(q.choices.filter((c) => c.id !== choice.id))
                    }
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {q.choices.length < QUIZ_ARRANGE_MAX && (
        <Button
          className="quiz-stage-add"
          onClick={() =>
            change([...q.choices, match ? withPair(newChoice()) : newChoice()])
          }
        >
          <Plus size={18} aria-hidden="true" />
          {match
            ? t("Ajouter une paire", "Add a pair")
            : t("Ajouter un élément", "Add an item")}
          <span className="quiz-stage-add-count">
            {q.choices.length}/{QUIZ_ARRANGE_MAX}
          </span>
        </Button>
      )}
    </fieldset>
  );
}

/** The spellings a short answer accepts, one per field. */
function AcceptedAnswers({
  question: q,
  onChange,
}: {
  question: QuizQuestion;
  onChange: (changes: Partial<QuizQuestion>) => void;
}) {
  const { t } = useLocale();
  const answers = q.acceptedAnswers?.length ? q.acceptedAnswers : [""];
  const change = (acceptedAnswers: string[]) => onChange({ acceptedAnswers });
  return (
    <fieldset className="quiz-stage-choices">
      <legend className="editor-sr">
        {t("Réponses acceptées", "Accepted answers")}
      </legend>
      <p className="quiz-stage-help">
        {t(
          "Réponses acceptées. Les majuscules, les accents et la ponctuation ne comptent pas : « Lyon » accepte aussi « lyon » et « LYÔN ». Ajoutez les autres formes utiles, comme un sigle ou une orthographe courante.",
          "Accepted answers. Capitals, accents and punctuation do not count: “Lyon” also accepts “lyon” and “LYÔN”. Add other useful forms, such as an acronym or a common spelling.",
        )}
      </p>
      <ol className="quiz-stage-grid quiz-stage-list">
        {answers.map((answer, j) => (
          <li
            key={j}
            className="quiz-stage-choice"
            data-choice-index={j}
            data-correct
          >
            <div className="quiz-stage-choice-row">
              <label className="quiz-stage-choice-text">
                <span className="editor-sr">
                  {t("Réponse acceptée", "Accepted answer")} {j + 1}
                </span>
                <textarea
                  maxLength={QUIZ_SHORT_ANSWER_MAX}
                  rows={1}
                  value={answer}
                  placeholder={
                    j === 0
                      ? t("La bonne réponse", "The correct answer")
                      : t("Autre forme acceptée", "Other accepted form")
                  }
                  onChange={(e) =>
                    change(
                      answers.map((a, k) =>
                        k === j ? e.target.value.replace(/\n/g, " ") : a,
                      ),
                    )
                  }
                />
              </label>
              {answers.length > 1 && (
                <Button
                  className="quiz-stage-remove icon-button"
                  aria-label={`${t("Retirer la réponse acceptée", "Remove accepted answer")} ${j + 1}`}
                  onClick={() => change(answers.filter((_, k) => k !== j))}
                >
                  <X size={16} aria-hidden="true" />
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {answers.length < QUIZ_ACCEPTED_MAX && (
        <Button
          className="quiz-stage-add"
          onClick={() => change([...answers, ""])}
        >
          <Plus size={18} aria-hidden="true" />
          {t("Ajouter une forme acceptée", "Add an accepted form")}
          <span className="quiz-stage-add-count">
            {answers.length}/{QUIZ_ACCEPTED_MAX}
          </span>
        </Button>
      )}
    </fieldset>
  );
}
