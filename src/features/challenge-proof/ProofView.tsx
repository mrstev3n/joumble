import { useEffect, useState } from "react";
import { api } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import type { SubmissionProof, TaskProof } from "../../../shared/contracts.ts";
import "./proof.css";

/** The photo or text a participant sent, fetched only when the review card shows. */
export function ProofView({
  submissionId,
  proof,
}: {
  submissionId: string;
  proof: TaskProof;
}) {
  const { t } = useLocale();
  const [value, setValue] = useState<SubmissionProof | null>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    api<SubmissionProof | null>("/proofs/" + encodeURIComponent(submissionId))
      .then((result) => live && setValue(result))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [submissionId, attempt]);
  if (failed)
    return (
      <div className="review-proof" role="alert">
        <p className="help">
          {t(
            "La preuve n’a pas pu être chargée.",
            "The proof could not be loaded.",
          )}
        </p>
        <Button className="secondary" onClick={() => setAttempt((n) => n + 1)}>
          {t("Réessayer", "Try again")}
        </Button>
      </div>
    );
  if (value === undefined)
    return (
      <p className="help" aria-busy="true">
        {proof === "photo"
          ? t("Chargement de la photo…", "Loading the photo…")
          : t("Chargement de la réponse…", "Loading the answer…")}
      </p>
    );
  if (value === null)
    return (
      <p className="help">
        {t(
          "La preuve a été effacée, 30 jours après la partie.",
          "The proof was erased 30 days after the game.",
        )}
      </p>
    );
  return (
    <div className="review-proof">
      {value.kind === "photo" && value.photo ? (
        <img
          className="review-proof-photo"
          src={`data:${value.mime};base64,${value.photo}`}
          alt={t("Photo envoyée en preuve", "Photo sent as proof")}
        />
      ) : (
        <p className="review-proof-text" dir="auto">
          {value.text}
        </p>
      )}
    </div>
  );
}
