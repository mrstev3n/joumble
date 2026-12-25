import { useEffect, useRef } from "react";
import { CheckCircle2, MessageSquareText, RotateCcw } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { playSound } from "../../lib/sound.ts";
import type { ReviewNotice } from "./review-notices.ts";

/** A decision from the organizer, shown so it cannot be missed. */
export function ReviewNoticeCard({
  notice,
  remaining,
  onShow,
  onClose,
}: {
  notice: ReviewNotice;
  remaining: number;
  onShow: (taskId: string) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const accepted = notice.status === "accepted";
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    playSound(notice.status === "accepted" ? "accepted" : "redo", "player");
    try {
      navigator.vibrate?.(
        notice.status === "accepted" ? [60, 40, 120] : [120, 60, 120],
      );
    } catch {
      // Vibration is a courtesy; the notice on screen carries the information.
    }
    confirm.current?.focus({ preventScroll: true });
  }, [notice.key, notice.status]);
  const full = notice.points === notice.maxPoints;
  return (
    <div className="review-notice-layer">
      <section
        key={notice.key}
        className="review-notice"
        data-status={notice.status}
        role="alertdialog"
        aria-labelledby="review-notice-title"
        aria-describedby="review-notice-task"
      >
        <span className="review-notice-icon" aria-hidden="true">
          {accepted ? <CheckCircle2 /> : <RotateCcw />}
        </span>
        <h2 id="review-notice-title">
          {accepted
            ? full
              ? t("Défi validé", "Challenge approved")
              : t("Défi validé en partie", "Challenge partly approved")
            : t("Défi à reprendre", "Challenge to redo")}
        </h2>
        <p className="review-notice-task" id="review-notice-task" dir="auto">
          {notice.taskTitle}
        </p>
        {accepted && (
          <p className="review-notice-points">
            +{notice.points}
            <small>{full ? " pts" : ` / ${notice.maxPoints} pts`}</small>
          </p>
        )}
        {notice.feedback ? (
          <blockquote className="review-notice-feedback">
            <span>
              <MessageSquareText aria-hidden="true" />
              {t("Message de l’organisateur", "Message from the organizer")}
            </span>
            <p dir="auto">{notice.feedback}</p>
          </blockquote>
        ) : (
          !accepted && (
            <p className="review-notice-hint">
              {t(
                "Aucun motif laissé. Demandez à l’organisateur ce qui manque, puis renvoyez le défi.",
                "No reason given. Ask the organizer what is missing, then send the challenge again.",
              )}
            </p>
          )
        )}
        <div className="review-notice-actions">
          {!accepted && (
            <Button
              className="secondary"
              onClick={() => {
                onClose();
                onShow(notice.taskId);
              }}
            >
              {t("Voir le défi", "View challenge")}
            </Button>
          )}
          <button
            type="button"
            className="button"
            ref={confirm}
            onClick={onClose}
          >
            {remaining > 1
              ? t(`Suivant (${remaining - 1})`, `Next (${remaining - 1})`)
              : t("J’ai compris", "Got it")}
          </button>
        </div>
      </section>
    </div>
  );
}
