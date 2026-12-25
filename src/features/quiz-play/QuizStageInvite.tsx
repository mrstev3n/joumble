import { useState } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";

/**
 * The organizer's invitation to go on stage, and the notice that stays while
 * the room sees this phone's game. Leaving the stage is always possible.
 */
export function QuizStageInvite({
  status,
  practice,
  reply,
}: {
  status: "pending" | "accepted";
  practice: boolean;
  reply: (accept: boolean) => Promise<void>;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const send = async (accept: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      await reply(accept);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="quiz-stage-invite"
      data-status={status}
      aria-live="polite"
    >
      {status === "pending" ? (
        <>
          <h2>{t("Monter sur scène ?", "Go on stage?")}</h2>
          <p>
            {practice
              ? t(
                  "L’animateur vous invite sur scène. L’écran de la salle montrera votre partie en direct : vos choix, vos jokers, vos points et votre place. Le but : montrer à tous comment on joue.",
                  "The host invites you on stage. The room screen will show your game live: your choices, your jokers, your points and your place. The aim: to show everyone how to play.",
                )
              : t(
                  "L’animateur vous invite sur scène. L’écran de la salle montrera votre partie : vos choix une fois la question corrigée, vos jokers, vos points et votre place, avec votre pseudo et votre avatar pour seule identité.",
                  "The host invites you on stage. The room screen will show your game: your choices once the question is corrected, your jokers, your points and your place, with only your display name and avatar to identify you.",
                )}
          </p>
          <div className="quiz-actions">
            <Button disabled={busy} onClick={() => void send(true)}>
              {t("Accepter", "Accept")}
            </Button>
            <Button
              className="secondary"
              disabled={busy}
              onClick={() => void send(false)}
            >
              {t("Refuser", "Decline")}
            </Button>
          </div>
        </>
      ) : (
        <div className="quiz-stage-on">
          <p>
            <strong>{t("Vous êtes sur scène.", "You are on stage.")}</strong>{" "}
            {practice
              ? t(
                  "La salle voit vos choix en direct.",
                  "The room sees your choices live.",
                )
              : t(
                  "La salle voit vos choix après la correction.",
                  "The room sees your choices after the reveal.",
                )}
          </p>
          <Button
            className="secondary"
            disabled={busy}
            onClick={() => void send(false)}
          >
            {t("Quitter la scène", "Leave the stage")}
          </Button>
        </div>
      )}
      {failed && (
        <p className="notice error" role="alert">
          {t(
            "La réponse n’a pas été enregistrée. Réessayez.",
            "Your answer was not recorded. Try again.",
          )}
        </p>
      )}
    </section>
  );
}
