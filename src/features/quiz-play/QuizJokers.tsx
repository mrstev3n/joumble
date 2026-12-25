import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Divide, Eye, Lightbulb } from "lucide-react";
import {
  QUIZ_JOKER_STREAK,
  QUIZ_PEEK_MS,
  type QuizJokerKind,
  type QuizJokerState,
  type QuizMediaRef,
} from "../../../shared/quiz.ts";
import { ApiError } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";

const icons = { hint: Lightbulb, fifty: Divide, peek: Eye } as const;

function useLabels() {
  const { t } = useLocale();
  return {
    hint: t("Indice", "Hint"),
    fifty: t("50/50", "50/50"),
    peek: t("Coup d’œil", "Quick look"),
  } satisfies Record<QuizJokerKind, string>;
}

/** Streak and reserve, in a line; shown between questions too. */
export function QuizJokerStatus({ jokers }: { jokers: QuizJokerState }) {
  const { t } = useLocale();
  const toNext = QUIZ_JOKER_STREAK - (jokers.streak % QUIZ_JOKER_STREAK);
  return (
    <p className="quiz-jokers-status">
      <span>
        {t("Série", "Streak")} <strong>{jokers.streak}</strong>
      </span>
      <span>
        {t("Jokers", "Jokers")} <strong>{jokers.reserve}</strong>
      </span>
      <span className="quiz-jokers-next">
        {jokers.reserve >= 3
          ? t("Réserve pleine", "Reserve full")
          : toNext === 1
            ? t(
                "Encore une bonne réponse pour un joker",
                "One more correct answer for a joker",
              )
            : t(
                `Encore ${toNext} bonnes réponses d’affilée pour un joker`,
                `${toNext} more correct answers in a row for a joker`,
              )}
      </span>
    </p>
  );
}

/** The phone's jokers during a question: the reserve, the three buttons and the effect of the one played. */
export function QuizJokers({
  jokers,
  editable,
  serverNow,
  media,
  play,
}: {
  jokers: QuizJokerState;
  editable: boolean;
  serverNow: string;
  media: (refs: QuizMediaRef[], interactive?: boolean) => ReactNode;
  play: (kind: QuizJokerKind) => Promise<void>;
}) {
  const { t } = useLocale();
  const labels = useLabels();
  const [busy, setBusy] = useState<QuizJokerKind>();
  const [error, setError] = useState<string>();
  const send = async (kind: QuizJokerKind) => {
    setBusy(kind);
    setError(undefined);
    try {
      await play(kind);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "";
      setError(
        code === "joker_used"
          ? t(
              "Un joker est déjà joué sur cette question.",
              "A joker is already played on this question.",
            )
          : code === "joker_empty"
            ? t("Vous n’avez plus de joker.", "You have no joker left.")
            : code === "closed" || code === "conflict_revision"
              ? t(
                  "La question est fermée, le joker n’a pas été joué.",
                  "The question has closed; the joker was not played.",
                )
              : t(
                  "Le joker n’a pas pu être joué. Réessayez.",
                  "The joker could not be played. Try again.",
                ),
      );
    } finally {
      setBusy(undefined);
    }
  };
  const why = (kind: QuizJokerKind) =>
    kind === "hint"
      ? t("Sans indice", "No hint")
      : kind === "fifty"
        ? t("Trop peu de choix", "Too few choices")
        : t("Sans image", "No image");
  return (
    <section
      className="quiz-jokers"
      aria-label={t("Vos jokers", "Your jokers")}
    >
      <QuizJokerStatus jokers={jokers} />
      <div
        className="quiz-jokers-buttons"
        style={{ "--joker-count": jokers.enabled.length } as CSSProperties}
      >
        {jokers.enabled.map((kind) => {
          const Icon = icons[kind];
          const unavailable = jokers.unavailable.includes(kind);
          return (
            <button
              key={kind}
              type="button"
              className="quiz-joker"
              aria-pressed={jokers.played === kind}
              disabled={
                !editable ||
                Boolean(busy) ||
                jokers.played !== null ||
                jokers.reserve < 1 ||
                unavailable
              }
              onClick={() => void send(kind)}
            >
              <Icon aria-hidden="true" />
              <span>
                {busy === kind ? t("Envoi…", "Sending…") : labels[kind]}
              </span>
              {unavailable && <small>{why(kind)}</small>}
            </button>
          );
        })}
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div aria-live="polite">
        {jokers.played === "hint" && (
          <p className="quiz-joker-effect">
            <strong>{t("Indice", "Hint")}</strong> <bdi>{jokers.hint}</bdi>
          </p>
        )}
        {jokers.played === "fifty" && (
          <p className="quiz-joker-effect">
            {(jokers.removedChoiceIds?.length ?? 0) === 1
              ? t(
                  "Une mauvaise réponse est retirée.",
                  "One wrong answer is removed.",
                )
              : t(
                  `${jokers.removedChoiceIds?.length} mauvaises réponses sont retirées.`,
                  `${jokers.removedChoiceIds?.length} wrong answers are removed.`,
                )}
          </p>
        )}
        {jokers.played === "peek" && (
          <Peek
            key={jokers.peek?.playedAt ?? "ended"}
            peek={jokers.peek}
            serverNow={serverNow}
            media={media}
          />
        )}
      </div>
    </section>
  );
}

/** The image for three seconds from when it was played, then nothing. */
function Peek({
  peek,
  serverNow,
  media,
}: {
  peek: QuizJokerState["peek"];
  serverNow: string;
  media: (refs: QuizMediaRef[], interactive?: boolean) => ReactNode;
}) {
  const { t } = useLocale();
  const [left] = useState(() =>
    peek
      ? QUIZ_PEEK_MS -
        Math.max(0, Date.parse(serverNow) - Date.parse(peek.playedAt))
      : 0,
  );
  const [shown, setShown] = useState(left > 0);
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(false), left);
    return () => window.clearTimeout(timer);
  }, [shown, left]);
  return shown && peek ? (
    <div className="quiz-joker-peek">{media(peek.media, false)}</div>
  ) : (
    <p className="quiz-joker-effect">
      {t(
        "Coup d’œil terminé. L’image reparaîtra à la correction.",
        "Quick look over. The image will show again with the answer.",
      )}
    </p>
  );
}
