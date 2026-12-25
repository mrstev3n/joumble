import { useId, useState } from "react";
import { ImagePlus } from "lucide-react";
import type { QuizQuestion } from "../../../shared/quiz.ts";
import {
  quizCloudShapes,
  type QuizCloudShape,
} from "../../../shared/quiz-question-types.ts";
import { useLocale } from "../../lib/i18n.tsx";
import {
  CLOUD_HEIGHT,
  CLOUD_WIDTH,
  cloudShapePath,
} from "../quiz-play/quiz-cloud-layout.ts";
import { MediaField } from "./Media.tsx";

/** The silhouette the words of a cloud fill: a Joumble shape or an image. */
export function CloudShapeField({
  question: q,
  workspaceId,
  onChange,
}: {
  question: QuizQuestion;
  workspaceId: string;
  onChange: (changes: Partial<QuizQuestion>) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [ownImage, setOwnImage] = useState(Boolean(q.cloudMask));
  const selected: QuizCloudShape | "image" =
    q.cloudMask || ownImage ? "image" : (q.cloudShape ?? "cloud");
  const names: Record<QuizCloudShape, string> = {
    cloud: t("Nuage", "Cloud"),
    butterfly: t("Papillon", "Butterfly"),
    heart: t("Cœur", "Heart"),
    bubble: t("Bulle", "Speech bubble"),
    circle: t("Rond", "Circle"),
  };
  return (
    <div className="cloud-shape-field">
      <fieldset>
        <legend>{t("Les mots remplissent", "The words fill")}</legend>
        <div className="cloud-shape-options">
          {quizCloudShapes.map((shape) => (
            <label className="cloud-shape-option" key={shape}>
              <input
                type="radio"
                name={id}
                checked={selected === shape}
                onChange={() => {
                  setOwnImage(false);
                  onChange({
                    cloudShape: shape === "cloud" ? undefined : shape,
                    cloudMask: undefined,
                  });
                }}
              />
              <svg
                viewBox={`0 0 ${CLOUD_WIDTH} ${CLOUD_HEIGHT}`}
                aria-hidden="true"
              >
                <path d={cloudShapePath(shape)} />
              </svg>
              <span>{names[shape]}</span>
            </label>
          ))}
          <label className="cloud-shape-option">
            <input
              type="radio"
              name={id}
              checked={selected === "image"}
              onChange={() => setOwnImage(true)}
            />
            <ImagePlus aria-hidden="true" />
            <span>{t("Votre image", "Your image")}</span>
          </label>
        </div>
      </fieldset>
      {selected === "image" && (
        <>
          <p className="help">
            {t(
              "Une image au fond transparent, ou une forme sombre sur fond blanc. Les mots prennent la place de la forme, à la couleur du thème.",
              "An image with a transparent background, or a dark shape on white. The words take the place of the shape, in the theme colour.",
            )}
          </p>
          <MediaField
            label={t("Image de la forme", "Shape image")}
            workspaceId={workspaceId}
            value={q.cloudMask ? [q.cloudMask] : []}
            onChange={(media) =>
              onChange({ cloudMask: media.at(-1), cloudShape: undefined })
            }
          />
        </>
      )}
    </div>
  );
}
