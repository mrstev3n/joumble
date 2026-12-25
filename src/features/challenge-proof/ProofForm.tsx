import { useEffect, useId, useState } from "react";
import { Camera } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { TASK_PROOF_TEXT_MAX, type Task } from "../../../shared/contracts.ts";
import { preparePhoto, type PreparedPhoto } from "./photo.ts";
import "./proof.css";

export type ProofPayload =
  | { proofKind: "text"; proofText: string }
  | {
      proofKind: "photo";
      proofMime: PreparedPhoto["mime"];
      proofPhoto: string;
    };

/** What the participant sends for a photo or text challenge. */
export function ProofForm({
  task,
  resend,
  busy,
  disabled,
  onSend,
}: {
  task: Task;
  resend: boolean;
  busy: boolean;
  disabled: boolean;
  onSend: (proof: ProofPayload) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<PreparedPhoto>();
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url);
    },
    [photo],
  );
  const pick = async (file: File | undefined) => {
    setPhotoError(false);
    if (!file) return;
    setPreparing(true);
    try {
      setPhoto(await preparePhoto(file));
    } catch {
      setPhotoError(true);
    } finally {
      setPreparing(false);
    }
  };
  const sendLabel = busy
    ? t("Envoi…", "Sending…")
    : resend
      ? t("Renvoyer", "Resend")
      : t("Envoyer", "Send");
  if (task.proof === "text")
    return (
      <form
        className="task-proof"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim())
            onSend({ proofKind: "text", proofText: text.trim() });
        }}
      >
        <label htmlFor={id}>{t("Votre réponse", "Your answer")}</label>
        <textarea
          id={id}
          dir="auto"
          rows={3}
          maxLength={TASK_PROOF_TEXT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button
          type="submit"
          className="task-proof-send"
          disabled={disabled || busy || !text.trim()}
          aria-label={`${sendLabel} : ${task.title}`}
        >
          {sendLabel}
        </Button>
      </form>
    );
  return (
    <div className="task-proof">
      <label className="button secondary task-proof-pick" htmlFor={id}>
        <Camera size={18} aria-hidden="true" />
        {photo
          ? t("Changer de photo", "Change photo")
          : t("Prendre ou choisir une photo", "Take or choose a photo")}
      </label>
      <input
        id={id}
        className="task-proof-file"
        type="file"
        accept="image/*"
        capture="environment"
        disabled={disabled || busy}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {preparing && (
        <p className="help" role="status">
          {t("Préparation de la photo…", "Preparing the photo…")}
        </p>
      )}
      {photoError && (
        <p className="field-error" role="alert">
          {t(
            "Cette image n’a pas pu être préparée. Essayez une autre photo.",
            "This image could not be prepared. Try another photo.",
          )}
        </p>
      )}
      {photo && (
        <img
          className="task-proof-preview"
          src={photo.url}
          alt={t("Aperçu de votre photo", "Preview of your photo")}
        />
      )}
      <Button
        className="task-proof-send"
        disabled={disabled || busy || !photo}
        aria-label={`${sendLabel} : ${task.title}`}
        onClick={() =>
          photo &&
          onSend({
            proofKind: "photo",
            proofMime: photo.mime,
            proofPhoto: photo.base64,
          })
        }
      >
        {sendLabel}
      </Button>
    </div>
  );
}
