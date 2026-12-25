import { useId } from "react";
import type {
  QuizImageDisplay,
  QuizImageTiles,
  QuizQuestion,
} from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { HelpLink } from "../help/HelpLink.tsx";

/** How the room sees the question image while the question is open. */
export function ImageDisplayField({
  question: q,
  onChange,
}: {
  question: QuizQuestion;
  onChange: (changes: Partial<QuizQuestion>) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const display = q.imageDisplay ?? "visible";
  const tiles = q.imageTiles ?? 3;
  const options: { value: QuizImageDisplay; label: string }[] = [
    {
      value: "visible",
      label: t("Visible", "Visible"),
    },
    {
      value: "hidden",
      label: t("Cachée jusqu’à la correction", "Hidden until the reveal"),
    },
    {
      value: "tiles",
      label: t("Dévoilée par carreaux", "Uncovered tile by tile"),
    },
    {
      value: "blur",
      label: t("Floue puis nette", "Blurred, then sharp"),
    },
  ];
  return (
    <div className="quiz-format-fields">
      <fieldset>
        <legend className="help-heading">
          {t("Affichage de l’image", "Image display")}
          <HelpLink
            article="preparer-un-quiz"
            section="affichage-image"
            label={t("affichage de l’image", "image display")}
          />
        </legend>
        {options.map((option) => (
          <label className="checkbox" key={option.value}>
            <input
              type="radio"
              name={id + "-display"}
              checked={display === option.value}
              onChange={() =>
                onChange({
                  imageDisplay:
                    option.value === "visible" ? undefined : option.value,
                  imageTiles: option.value === "tiles" ? tiles : undefined,
                })
              }
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      {display === "tiles" && (
        <fieldset>
          <legend>{t("Carreaux", "Tiles")}</legend>
          {([3, 5] as QuizImageTiles[]).map((size) => (
            <label className="checkbox" key={size}>
              <input
                type="radio"
                name={id + "-tiles"}
                checked={tiles === size}
                onChange={() => onChange({ imageTiles: size })}
              />
              {size} × {size}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
