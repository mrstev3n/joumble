import { useEffect, useState } from "react";
import type { TaskImage } from "../../../shared/contracts.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { challengeImageBlob } from "./image.ts";
import "./image.css";

/** The picture of a challenge, loaded with the reader's own access. */
export function ChallengeImage({
  image,
  actor,
}: {
  image: TaskImage;
  actor: "organizer" | "participant";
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
    challengeImageBlob(image.id, actor)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image.id, actor, attempt]);
  return (
    <figure className="challenge-image">
      {url && !failed ? (
        <img src={url} alt={image.alt} onError={() => setFailed(true)} />
      ) : failed ? (
        <p className="help" role="status">
          {t("Image indisponible.", "Image unavailable.")}{" "}
          <Button
            className="secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t("Réessayer", "Try again")}
          </Button>
        </p>
      ) : (
        <p className="help" aria-busy="true">
          {t("Chargement de l’image…", "Loading image…")}
        </p>
      )}
    </figure>
  );
}
