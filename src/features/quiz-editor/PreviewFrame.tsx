import { QuizTypedAnswer } from "../quiz-play/QuizTypedAnswer.tsx";
import { quizUsesChoices } from "../../../shared/quiz-question-types.ts";
import { useEffect, useState } from "react";
import type { QuizMediaRef } from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { RoomStage } from "../ProjectionStage.tsx";
import { QuizRound } from "../quiz-projection/QuizProjection.tsx";
import { QuizMedia } from "../quiz-play/QuizMedia.tsx";
import {
  QuizClock,
  QuizCorrectionView,
  QuizPhaseLabel,
  QuizQuestion,
} from "../quiz-play/view.tsx";
import {
  isPreviewMessage,
  previewSnapshot,
  type PreviewMessage,
} from "./preview-message.ts";
import "../participant.css";
import "../quiz-play/participant-quiz.css";
import "../quiz-play/quiz-theme.css";

/**
 * The page drawn inside the editor's preview frame, at the size of a room
 * screen, a phone or a computer. It shows the draft with the game's own
 * screens; the editor sends the draft by message, never through the address.
 */
export default function PreviewFrame() {
  const [message, setMessage] = useState<PreviewMessage>();
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || !isPreviewMessage(event.data))
        return;
      setMessage(event.data);
    };
    window.addEventListener("message", receive);
    // Tells the editor the frame is listening.
    window.parent.postMessage(
      { type: "joumble-preview-ready" },
      location.origin,
    );
    return () => window.removeEventListener("message", receive);
  }, []);
  if (!message) return null;
  return message.view === "room" ? (
    <RoomPreview message={message} />
  ) : (
    <PlayerPreview message={message} />
  );
}

/** The organizer's own images: the draft belongs to no game yet. */
const draftMedia = (refs: QuizMediaRef[]) => (
  <QuizMedia
    refs={refs}
    sessionKey=""
    actor="organizer"
    phaseScope="preview"
    interactive={false}
  />
);

function RoomPreview({ message }: { message: PreviewMessage }) {
  const { t } = useLocale();
  const data = previewSnapshot(message);
  const { session } = data;
  return (
    <RoomStage
      className="quiz-projection quiz-theme"
      theme="dark"
      phaseKey={session.phase}
      title={session.title}
      phase={
        data.correction
          ? t("Révélation", "Reveal")
          : t("Question en cours", "Question open")
      }
      footer={
        <div className="room-foot-context">
          <span>
            {t("Question", "Question")} {session.roundIndex + 1} /{" "}
            {session.questionCount}
            {data.question?.points &&
              ` · ${data.question.points} ${t("points", "points")}`}
          </span>
        </div>
      }
    >
      <div className="quiz-room-live">
        <div className="quiz-room-main">
          <QuizRound
            key={`${message.index}:${message.phase}`}
            data={data}
            seconds={null}
            media={draftMedia}
          />
        </div>
      </div>
    </RoomStage>
  );
}

function PlayerPreview({ message }: { message: PreviewMessage }) {
  const { t } = useLocale();
  const data = previewSnapshot(message);
  const { question, correction, session } = data;
  return (
    <div
      className="quiz-runtime quiz-play play-surface quiz-theme"
      data-phase={session.phase}
      data-theme="dark"
    >
      <header className="play-bar quiz-play-bar">
        <QuizPhaseLabel data={data} />
        {!correction && <QuizClock seconds={null} paused={false} />}
      </header>
      <main className="play-stage">
        {correction ? (
          <QuizCorrectionView
            correction={correction}
            question={question}
            media={draftMedia}
            mediaScope={{ sessionKey: "", actor: "organizer" }}
          />
        ) : question ? (
          <section className="quiz-panel">
            <span className="play-eyebrow">
              {t("Question", "Question")} {session.roundIndex + 1} /{" "}
              {session.questionCount}
              {question.points &&
                ` · ${question.points} ${t("points", "points")}`}
            </span>
            <QuizQuestion question={question} />
            {(question.media.length > 0 ||
              question.imageDisplay === "tiles" ||
              question.imageDisplay === "blur") && (
              <p className="quiz-media-elsewhere">
                {t(
                  "Regardez l’image sur l’écran de la salle.",
                  "Look at the image on the room screen.",
                )}
              </p>
            )}
            {!quizUsesChoices(question) ? (
              <QuizTypedAnswer
                key={question.id}
                question={question}
                recorded={null}
                editable={false}
              />
            ) : (
              <>
                {question.selectionMode === "multiple" && (
                  <p>
                    {t(
                      "Cochez toutes les bonnes réponses.",
                      "Select all correct answers.",
                    )}
                  </p>
                )}
                <div className="quiz-choices" role="group">
                  {question.choices.map((choice, index) => (
                    <button
                      className="quiz-choice"
                      data-choice-index={index}
                      key={choice.id}
                      type="button"
                      tabIndex={-1}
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
                      <span className="quiz-choice-mark" aria-hidden="true" />
                      {draftMedia(choice.media)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        ) : (
          <p>{t("Aucune question pour l’instant.", "No question yet.")}</p>
        )}
      </main>
    </div>
  );
}
