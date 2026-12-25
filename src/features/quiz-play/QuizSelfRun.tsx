/**
 * Rythme libre on the phone: the participant starts when they like, answers
 * each question once, reads the correction when the setting allows it, and
 * finds their score at the end. The server keeps the clock; this screen only
 * counts down to the deadline it was given.
 */
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type {
  QuizMediaRef,
  QuizSelfCommand,
  QuizSnapshot,
} from "../../../shared/quiz.ts";
import {
  quizAnswerChoiceIds,
  quizCorrectChoiceIds,
} from "../../../shared/quiz.ts";
import { quizCommand } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { quizChoiceLabel } from "./choice.ts";
import { QuizAvatar } from "./QuizAvatar.tsx";
import { QuizError } from "./QuizError.tsx";
import {
  QuizClock,
  QuizCorrectionView,
  QuizQuestion,
  quizTypedAnswerText,
} from "./view.tsx";
import { QuizTypedAnswer } from "./QuizTypedAnswer.tsx";
import {
  normalizeQuizText,
  quizUsesChoices,
} from "../../../shared/quiz-question-types.ts";

type Media = (refs: QuizMediaRef[], interactive?: boolean) => React.ReactNode;

/** Seconds left before the personal deadline, on the server's clock. */
function usePersonalSeconds(data: QuizSnapshot) {
  const deadline = data.participant?.self?.questionDeadline;
  const [now, setNow] = useState(() => Date.now());
  const [offset] = useState(() => Date.parse(data.serverNow) - Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((Date.parse(deadline) - now - offset) / 1000));
}

export function QuizSelfRun({
  data,
  sessionKey,
  refresh,
  media,
}: {
  data: QuizSnapshot;
  sessionKey?: string;
  refresh: () => unknown;
  media: Media;
}) {
  const { t, locale } = useLocale();
  const self = data.participant?.self;
  const participant = data.participant;
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const questionId = data.question?.id;
  useEffect(() => {
    setSelected([]);
    setError(undefined);
  }, [questionId]);
  // A new question, and the verdict after an answer, start at the top of the screen.
  const status = self?.status;
  useEffect(() => {
    if (status === "question" || status === "feedback")
      window.scrollTo({ top: 0 });
  }, [questionId, status]);
  const seconds = usePersonalSeconds(data);
  // When the clock runs out, ask the server for the outcome once its grace is over.
  useEffect(() => {
    if (seconds !== 0 || status !== "question") return;
    const id = window.setTimeout(() => void refresh(), 1500);
    return () => window.clearTimeout(id);
  }, [seconds, status, refresh]);
  const closesAt = data.session.selfPace?.closesAt;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date(iso));

  const send = async (
    action: QuizSelfCommand,
    extra: Record<string, unknown> = {},
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      await quizCommand(
        action,
        { sessionId: sessionKey, participantId: participant?.id, ...extra },
        "participant",
      );
      await refresh();
    } catch (e) {
      setError(e);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  // The typed answer field shows its own error, so this one lets it through.
  const sendTyped = async (fields: Record<string, unknown>) => {
    try {
      await quizCommand(
        "self_answer",
        {
          sessionId: sessionKey,
          participantId: participant?.id,
          questionId: data.question?.id,
          ...fields,
        },
        "participant",
      );
    } finally {
      await refresh();
    }
  };

  if (!self || !participant) return null;

  if (self.status === "intro")
    return (
      <section className="quiz-panel">
        <h1>
          <bdi>{data.session.title}</bdi>
        </h1>
        <p className="quiz-identity">
          <QuizAvatar avatar={participant.avatar} name={participant.name} />
          <span>
            {t("Votre pseudo", "Your display name")}
            <br />
            <strong>
              <bdi>{participant.name}</bdi>
            </strong>
          </span>
        </p>
        <p>
          {t(
            "Vous répondez seul, à votre rythme. Chaque question ne se valide qu’une fois. Vous pouvez partir et revenir avec votre code de retour : vous reprendrez où vous en étiez.",
            "You answer alone, at your own pace. Each question is submitted once. You can leave and come back with your return code: you will pick up where you left off.",
          )}
        </p>
        <dl className="quiz-lobby-facts">
          <div>
            <dt>{t("Questions", "Questions")}</dt>
            <dd>{self.total}</dd>
          </div>
          <div>
            <dt>{t("Chrono", "Clock")}</dt>
            <dd>
              {data.session.selfPace?.timer === "none"
                ? t("Aucun", "None")
                : t("Par question", "Per question")}
            </dd>
          </div>
        </dl>
        {closesAt && (
          <p>
            {t("Ouvert jusqu’au ", "Open until ")}
            <strong>{date(closesAt)}</strong>.
          </p>
        )}
        <Button disabled={busy} onClick={() => void send("self_start")}>
          {t("Commencer", "Start")}
        </Button>
        {Boolean(error) && <QuizError error={error} retry={refresh} />}
      </section>
    );

  if (self.status === "done")
    return (
      <>
        <section
          className="quiz-panel"
          aria-label={t("Votre résultat", "Your result")}
        >
          <h1>
            {data.session.phase === "finished"
              ? t("Résultat final", "Final result")
              : t("Parcours terminé", "Run complete")}
          </h1>
          {self.score === undefined ? (
            <p>
              {t(
                "La période est close. Vous n’aviez pas commencé ce quiz.",
                "The period is over. You had not started this quiz.",
              )}
            </p>
          ) : (
            <dl className="quiz-timing">
              <div>
                <dt>{t("Votre score", "Your score")}</dt>
                <dd>
                  {new Intl.NumberFormat(locale).format(self.score)} /{" "}
                  {new Intl.NumberFormat(locale).format(self.maxScore ?? 0)}
                </dd>
              </div>
              {self.rank !== undefined && (
                <div>
                  <dt>{t("Votre rang", "Your rank")}</dt>
                  <dd>
                    {self.rank === null
                      ? t("Non classé", "Unranked")
                      : new Intl.NumberFormat(locale).format(self.rank)}
                  </dd>
                </div>
              )}
            </dl>
          )}
          {self.rank === undefined && closesAt && (
            <p className="help">
              {t(
                "Votre rang s’affichera ici à la clôture, le ",
                "Your rank will show here when the period closes, on ",
              )}
              {date(closesAt)}.
            </p>
          )}
          {!self.review && closesAt && (
            <p className="help">
              {t(
                "Les bonnes réponses seront visibles à la clôture.",
                "The correct answers will be visible when the period closes.",
              )}
            </p>
          )}
        </section>
        {self.review?.map((item) => {
          const ids = quizAnswerChoiceIds(item.answer);
          const typedText = quizUsesChoices(item.question)
            ? ""
            : quizTypedAnswerText(item.question, item.answer);
          return (
            <section className="quiz-panel quiz-self-review" key={item.number}>
              <span className="play-eyebrow">
                {t("Question", "Question")} {item.number} / {self.total} ·{" "}
                {item.status === "correct"
                  ? t("Juste", "Right")
                  : item.status === "partial"
                    ? `${t("En partie juste", "Partly right")} · ${item.points} ${item.points > 1 ? t("points", "points") : t("point", "point")}`
                    : item.status === "incorrect"
                      ? t("Faux", "Wrong")
                      : item.status === "poll"
                        ? t("Sondage", "Poll")
                        : t("Sans réponse", "No answer")}
              </span>
              <h2>
                <bdi>{item.question.text}</bdi>
              </h2>
              <p>
                {t("Votre réponse : ", "Your answer: ")}
                {typedText ? (
                  <bdi>{typedText}</bdi>
                ) : ids.length ? (
                  ids
                    .map((id) =>
                      quizChoiceLabel(
                        item.question,
                        id,
                        "",
                        t("Choix illustré", "Illustrated choice"),
                      ),
                    )
                    .join(" · ")
                ) : (
                  t("aucune", "none")
                )}
              </p>
              <QuizCorrectionView
                correction={item.correction}
                question={item.question}
                media={media}
                answer={item.answer}
              />
            </section>
          );
        })}
      </>
    );

  const question = data.question;
  if (!question) return null;
  const multiple = question.selectionMode === "multiple";
  const recorded = quizAnswerChoiceIds(participant.answer);
  const feedback = self.status === "feedback";
  const last = self.index + 1 >= self.total;
  // Alone with their phone, the participant reads a plain verdict first.
  const correct = data.correction ? quizCorrectChoiceIds(data.correction) : [];
  const typed = !quizUsesChoices(question);
  const own = participant.answer;
  const key = data.correction?.correctOrder;
  const placed = key ? key.filter((id, i) => own?.order?.[i] === id).length : 0;
  const verdict = self.expired
    ? t(
        "Temps écoulé : la question compte sans réponse.",
        "Time is up: the question counts as unanswered.",
      )
    : !data.correction || data.correction.cancelled || data.correction.counts
      ? t("Réponse enregistrée.", "Answer recorded.")
      : key
        ? placed === key.length
          ? t("Bonne réponse.", "Right answer.")
          : placed
            ? `${t("En partie juste", "Partly right")} : ${placed} ${t("sur", "of")} ${key.length}.`
            : t(
                "Ce n’est pas la bonne réponse.",
                "That is not the right answer.",
              )
        : data.correction.acceptedAnswers
          ? data.correction.acceptedAnswers.some(
              (a) =>
                normalizeQuizText(a) === normalizeQuizText(own?.text ?? "") &&
                normalizeQuizText(a),
            )
            ? t("Bonne réponse.", "Right answer.")
            : t(
                "Ce n’est pas la bonne réponse.",
                "That is not the right answer.",
              )
          : correct.length === recorded.length &&
              correct.every((id) => recorded.includes(id))
            ? t("Bonne réponse.", "Right answer.")
            : t(
                "Ce n’est pas la bonne réponse.",
                "That is not the right answer.",
              );
  const choose = (id: string) =>
    setSelected((current) =>
      multiple
        ? current.includes(id)
          ? current.filter((x) => x !== id)
          : [...current, id]
        : [id],
    );
  return (
    <section className="quiz-panel">
      <div className="quiz-self-head">
        <span className="play-eyebrow">
          {t("Question", "Question")} {self.index + 1} / {self.total}
          {question.points && ` · ${question.points} ${t("points", "points")}`}
        </span>
        {!feedback && seconds !== null && (
          <QuizClock seconds={seconds} paused={false} />
        )}
      </div>
      <progress
        className="quiz-self-bar"
        aria-hidden="true"
        value={self.index + (feedback ? 1 : 0)}
        max={Math.max(1, self.total)}
      />
      <QuizQuestion question={question} media={(refs) => media(refs)} />
      {multiple && !feedback && (
        <p id="quiz-choice-instructions">
          {t(
            "Cochez toutes les bonnes réponses.",
            "Select all correct answers.",
          )}
        </p>
      )}
      {feedback ? (
        <>
          <p className="quiz-self-verdict" role="status">
            {verdict}
          </p>
          <p>
            {t("Votre réponse : ", "Your answer: ")}
            {typed ? (
              quizTypedAnswerText(question, own) ? (
                <bdi>{quizTypedAnswerText(question, own)}</bdi>
              ) : (
                t("aucune", "none")
              )
            ) : recorded.length ? (
              recorded
                .map((id) =>
                  quizChoiceLabel(
                    question,
                    id,
                    "",
                    t("Choix illustré", "Illustrated choice"),
                  ),
                )
                .join(" · ")
            ) : (
              t("aucune", "none")
            )}
          </p>
          {data.correction && (
            <QuizCorrectionView
              correction={data.correction}
              question={question}
              media={media}
              answer={own}
            />
          )}
          <Button
            disabled={busy}
            onClick={() => void send("self_next", { questionId: question.id })}
          >
            {last
              ? t("Voir mon résultat", "See my result")
              : t("Question suivante", "Next question")}
          </Button>
        </>
      ) : typed ? (
        <QuizTypedAnswer
          key={question.id}
          question={question}
          recorded={own}
          editable={seconds !== 0}
          send={sendTyped}
          once
        />
      ) : (
        <>
          <div
            className="quiz-choices"
            role="group"
            aria-label={t("Votre choix", "Your choice")}
            aria-describedby={multiple ? "quiz-choice-instructions" : undefined}
          >
            {question.choices.map((choice, index) => {
              const on = selected.includes(choice.id);
              return (
                <button
                  className="quiz-choice"
                  data-choice-index={index}
                  key={choice.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={quizChoiceLabel(
                    question,
                    choice.id,
                    "",
                    t("Choix illustré", "Illustrated choice"),
                  )}
                  disabled={busy || seconds === 0}
                  onClick={() => choose(choice.id)}
                >
                  <span
                    className="quiz-choice-letter quiz-choice-symbol"
                    aria-hidden="true"
                  >
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span>
                    <bdi>{choice.text}</bdi>
                  </span>
                  <span className="quiz-choice-mark" aria-hidden="true">
                    {on ? <Check /> : null}
                  </span>
                  {media(choice.media, false)}
                </button>
              );
            })}
          </div>
          <Button
            disabled={busy || !selected.length || seconds === 0}
            onClick={() =>
              void send("self_answer", {
                questionId: question.id,
                ...(multiple
                  ? { choiceIds: selected }
                  : { choiceId: selected[0] }),
              })
            }
          >
            {t("Valider ma réponse", "Submit my answer")}
          </Button>
          <p className="help">
            {t(
              "Une fois validée, la réponse ne change plus.",
              "Once submitted, the answer cannot change.",
            )}
          </p>
        </>
      )}
      {Boolean(error) && <QuizError error={error} retry={refresh} />}
    </section>
  );
}
