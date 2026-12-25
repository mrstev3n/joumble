import { useId } from "react";
import {
  QUIZ_HINT_MAX,
  quizJokerKinds,
  type QuizJokerKind,
  type QuizQuestion,
  type QuizSettings,
} from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Field } from "../../ui/components.tsx";
import { HelpLink } from "../help/HelpLink.tsx";

export function useJokerLabels() {
  const { t } = useLocale();
  return {
    hint: {
      label: t("Indice", "Hint"),
      help: t(
        "Affiche l’indice écrit pour la question. Sans indice, ce joker reste indisponible.",
        "Shows the hint written for the question. Without a hint, this joker is unavailable.",
      ),
    },
    fifty: {
      label: t("50/50", "50/50"),
      help: t(
        "Retire la moitié des mauvaises réponses, choisies par Joumble.",
        "Removes half of the wrong answers, chosen by Joumble.",
      ),
    },
    peek: {
      label: t("Coup d’œil", "Quick look"),
      help: t(
        "Montre trois secondes sur le téléphone une image cachée, floue ou en carreaux.",
        "Shows a hidden, blurred or tiled image on the phone for three seconds.",
      ),
    },
  } satisfies Record<QuizJokerKind, { label: string; help: string }>;
}

/** Activity settings: whether a streak earns jokers, and which ones. */
export function JokerSettings({
  settings: s,
  onChange,
}: {
  settings: QuizSettings;
  onChange: (settings: QuizSettings) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const labels = useJokerLabels();
  const chosen = s.jokers ?? [];
  const on = chosen.length > 0;
  const set = (jokers: QuizJokerKind[]) =>
    onChange({
      ...s,
      jokers: quizJokerKinds.filter((kind) => jokers.includes(kind)),
    });
  return (
    <section className="form-panel quiz-format-fields">
      <h2 className="help-heading">
        {t("Séries et jokers", "Streaks and jokers")}
        <HelpLink
          article="preparer-un-quiz"
          section="jokers"
          label={t("séries et jokers", "streaks and jokers")}
        />
      </h2>
      <p className="help">
        {t(
          "Trois bonnes réponses d’affilée rapportent un joker, trois au plus en réserve. Une erreur ou une absence de réponse remet la série à zéro. Chaque participant joue un joker par question, sur son téléphone, et lui seul en voit l’effet ; la salle voit seulement combien de jokers ont été joués.",
          "Three correct answers in a row earn a joker, up to three in reserve. A wrong answer or no answer resets the streak. Each participant plays one joker per question on their phone and only they see its effect; the room only sees how many jokers were played.",
        )}
      </p>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => set(e.target.checked ? [...quizJokerKinds] : [])}
        />
        {t("Activer les jokers", "Turn on jokers")}
      </label>
      {on && (
        <fieldset>
          <legend>{t("Jokers proposés", "Jokers offered")}</legend>
          {quizJokerKinds.map((kind) => (
            <label className="checkbox" key={kind}>
              <input
                type="checkbox"
                checked={chosen.includes(kind)}
                aria-describedby={`${id}-${kind}`}
                // The last joker is unticked with the main switch.
                disabled={chosen.length === 1 && chosen.includes(kind)}
                onChange={(e) =>
                  set(
                    e.target.checked
                      ? [...chosen, kind]
                      : chosen.filter((k) => k !== kind),
                  )
                }
              />
              <span>
                {labels[kind].label}
                <small id={`${id}-${kind}`}>{labels[kind].help}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
}

/** The hint a participant reads when they play the hint joker on this question. */
export function HintField({
  question: q,
  onChange,
}: {
  question: QuizQuestion;
  onChange: (changes: Partial<QuizQuestion>) => void;
}) {
  const { t } = useLocale();
  return (
    <Field
      label={t("Indice (facultatif)", "Hint (optional)")}
      hint={t(
        "Une piste courte, sans donner la réponse. Seul le participant qui joue ce joker la lit.",
        "A short clue that does not give the answer away. Only the participant who plays this joker reads it.",
      )}
      maxLength={QUIZ_HINT_MAX}
      value={q.hint ?? ""}
      onChange={(e) =>
        onChange({ hint: e.target.value ? e.target.value : undefined })
      }
    />
  );
}
