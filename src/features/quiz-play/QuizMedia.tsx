import { useEffect, useState } from "react";
import type { QuizMediaRef } from "../../../shared/quiz.ts";
import { quizMediaBlob, type QuizActor } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
function QuizImage({
  media,
  sessionKey,
  actor,
  interactive,
}: {
  media: QuizMediaRef;
  sessionKey: string;
  actor: QuizActor;
  interactive: boolean;
}) {
  const { t } = useLocale();
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    setUrl(undefined);
    setFailed(false);
    void quizMediaBlob(
      media,
      { sessionKey, audience: actor === "public" ? "projection" : "session" },
      actor,
    )
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media.id, media.version, sessionKey, actor, attempt]);
  return (
    <figure
      className={
        media.fit === "cover"
          ? "quiz-image quiz-image-cover"
          : "quiz-image quiz-image-contain"
      }
    >
      {url && !failed ? (
        <img src={url} alt={media.alt} onError={() => setFailed(true)} />
      ) : failed ? (
        <div role="status">
          <p>
            {t("Image indisponible", "Image unavailable")} · {media.alt}
          </p>
          {interactive && (
            <Button
              className="secondary"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t("Réessayer l’image", "Retry image")}
            </Button>
          )}
        </div>
      ) : (
        <p role="status">
          {t("Chargement de l’image…", "Loading image…")} · {media.alt}
        </p>
      )}
      {media.credit && (
        <figcaption className="quiz-image-credit">{media.credit}</figcaption>
      )}
    </figure>
  );
}
export function QuizMedia({
  refs,
  sessionKey,
  actor,
  phaseScope,
  interactive = true,
}: {
  refs: QuizMediaRef[];
  sessionKey: string;
  actor: QuizActor;
  phaseScope: string;
  interactive?: boolean;
}) {
  return refs.length ? (
    <div className="quiz-media">
      {refs.map((media, index) => (
        <QuizImage
          key={`${phaseScope}:${media.id}:${media.version}:${index}`}
          media={media}
          sessionKey={sessionKey}
          actor={actor}
          interactive={interactive}
        />
      ))}
    </div>
  ) : null;
}
