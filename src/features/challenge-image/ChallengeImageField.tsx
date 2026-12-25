import { useId, useState } from "react";
import { ImagePlus } from "lucide-react";
import {
  TASK_IMAGE_ALT_MAX,
  type TaskImage,
} from "../../../shared/contracts.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Field } from "../../ui/components.tsx";
import { ChallengeImage } from "./ChallengeImage.tsx";
import { uploadChallengeImage } from "./image.ts";
import "./image.css";

/** The organizer adds, changes or removes the picture of one challenge. */
export function ChallengeImageField({
  image,
  disabled,
  onChange,
}: {
  image: TaskImage | undefined;
  disabled: boolean;
  onChange: (image: TaskImage | undefined) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const pick = async (file: File | undefined) => {
    setError(undefined);
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError(
        t(
          "Choisissez une image : photo, capture ou dessin.",
          "Choose an image: photo, screenshot or drawing.",
        ),
      );
      return;
    }
    setBusy(true);
    try {
      const saved = await uploadChallengeImage(file);
      onChange({ id: saved.id, alt: image?.alt ?? "" });
    } catch (e) {
      setError(
        e instanceof Error && e.message === "invalid_image_quota"
          ? t(
              "Vous avez atteint 300 images de défis. Retirez des images de défis que vous n’utilisez plus.",
              "You have reached 300 challenge images. Remove images from challenges you no longer use.",
            )
          : t(
              "Cette image n’a pas pu être ajoutée. Essayez une autre image.",
              "This image could not be added. Try another image.",
            ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="challenge-image-panel">
      {image && <ChallengeImage image={image} actor="organizer" />}
      <div className="challenge-image-actions">
        <label
          className="button secondary challenge-image-pick"
          htmlFor={id}
          aria-disabled={disabled || busy}
        >
          <ImagePlus size={18} aria-hidden="true" />
          {busy
            ? t("Ajout de l’image…", "Adding the image…")
            : image
              ? t("Changer l’image", "Change image")
              : t("Ajouter une image", "Add an image")}
        </label>
        <input
          id={id}
          className="challenge-image-file"
          type="file"
          accept="image/*"
          disabled={disabled || busy}
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {image && (
          <Button
            className="secondary"
            disabled={disabled || busy}
            onClick={() => onChange(undefined)}
          >
            {t("Retirer l’image", "Remove image")}
          </Button>
        )}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {image && (
        <Field
          label={t("Description de l’image", "Image description")}
          maxLength={TASK_IMAGE_ALT_MAX}
          value={image.alt}
          hint={t(
            "Lue à voix haute aux personnes qui ne voient pas l’image.",
            "Read aloud to people who cannot see the image.",
          )}
          onChange={(e) => onChange({ ...image, alt: e.target.value })}
        />
      )}
      {!image && (
        <p className="help">
          {t(
            "Une photo ou un dessin pour montrer ce qu’il faut trouver ou faire. L’image est réduite avant l’envoi.",
            "A photo or drawing to show what to find or do. The image is shrunk before sending.",
          )}
        </p>
      )}
    </div>
  );
}
