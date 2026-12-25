import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { QuizMediaRef } from "../../../shared/quiz.ts";
import type { QuizCloudShape } from "../../../shared/quiz-question-types.ts";
import { quizMediaBlob, type QuizActor } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import {
  CLOUD_HEIGHT,
  CLOUD_WIDTH,
  cloudImageMask,
  cloudShapeMask,
  cloudShapePath,
  layoutCloud,
  type CloudMask,
  type CloudMeasure,
} from "./quiz-cloud-layout.ts";

/** Smallest word on screen, in CSS pixels, whatever the size of the cloud. */
const MIN_WORD_PX = 12;

/** The image mask, drawn at one pixel per cell, and the silhouette to show. */
function useImageMask(
  ref: QuizMediaRef | undefined,
  scope: { sessionKey: string; actor: QuizActor } | undefined,
) {
  const [state, setState] = useState<{ mask: CloudMask; url: string }>();
  useEffect(() => {
    setState(undefined);
    if (!ref || !scope) return;
    let active = true;
    let objectUrl: string | undefined;
    void quizMediaBlob(
      ref,
      {
        sessionKey: scope.sessionKey,
        audience: scope.actor === "public" ? "projection" : "session",
      },
      scope.actor,
    )
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        const image = new Image();
        image.onload = () => {
          if (!active) return;
          const cols = CLOUD_WIDTH / 4,
            rows = CLOUD_HEIGHT / 4;
          const canvas = document.createElement("canvas");
          canvas.width = cols;
          canvas.height = rows;
          const context = canvas.getContext("2d");
          if (!context || !image.naturalWidth) return;
          const fit = Math.min(
            cols / image.naturalWidth,
            rows / image.naturalHeight,
          );
          const w = image.naturalWidth * fit,
            h = image.naturalHeight * fit;
          context.drawImage(image, (cols - w) / 2, (rows - h) / 2, w, h);
          const mask = cloudImageMask(
            context.getImageData(0, 0, cols, rows).data,
          );
          // The silhouette is the mask itself, painted with the theme colour
          // through an alpha mask, so a photo never shows behind the words.
          const paint = context.createImageData(cols, rows);
          mask.inside.forEach((inside, i) => {
            paint.data.fill(inside ? 255 : 0, i * 4, i * 4 + 4);
          });
          context.clearRect(0, 0, cols, rows);
          context.putImageData(paint, 0, 0);
          setState({ mask, url: canvas.toDataURL("image/png") });
        };
        image.src = objectUrl;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ref?.id, ref?.version, scope?.sessionKey, scope?.actor]);
  return state;
}

/** Text widths at a font size of one unit, with the cloud's own font. */
function useMeasure(element: HTMLElement | null, fonts: number) {
  return useMemo<CloudMeasure | undefined>(() => {
    if (!element) return undefined;
    const style = getComputedStyle(element);
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return undefined;
    context.font = `${style.fontWeight} 100px ${style.fontFamily}`;
    return (text) => {
      const m = context.measureText(text);
      return {
        width: m.width / 100,
        ascent: (m.actualBoundingBoxAscent || 72) / 100,
        descent: (m.actualBoundingBoxDescent || 18) / 100,
      };
    };
  }, [element, fonts]);
}

export function QuizWordCloud({
  words,
  shape,
  mask: maskRef,
  mediaScope,
  formatCount,
}: {
  words: { text: string; count: number }[];
  shape?: QuizCloudShape;
  mask?: QuizMediaRef;
  mediaScope?: { sessionKey: string; actor: QuizActor };
  formatCount: (count: number) => string;
}) {
  const { t } = useLocale();
  const maskId = useId();
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [fonts, setFonts] = useState(0);
  const [width, setWidth] = useState(0);
  const resize = useRef<ResizeObserver>(undefined);
  useEffect(() => {
    let active = true;
    void document.fonts?.ready.then(() => active && setFonts((n) => n + 1));
    return () => {
      active = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (!element) return;
    setWidth(element.clientWidth);
    resize.current = new ResizeObserver(([entry]) =>
      // Only a real change of size lays the words out again.
      setWidth((old) =>
        Math.abs(old - entry.contentRect.width) > 24
          ? entry.contentRect.width
          : old,
      ),
    );
    resize.current.observe(element);
    return () => resize.current?.disconnect();
  }, [element]);
  const image = useImageMask(maskRef, mediaScope);
  const measure = useMeasure(element, fonts);
  const builtIn = useMemo(() => cloudShapeMask(shape ?? "cloud"), [shape]);
  const mask = image?.mask ?? builtIn;
  const key = words.map((w) => `${w.text}:${w.count}`).join("|");
  const layout = useMemo(() => {
    if (!measure || !width) return undefined;
    // The box is drawn at about this many pixels per unit; the smallest word
    // keeps MIN_WORD_PX on a phone and the room screen alike.
    const pixelsPerUnit = width / (CLOUD_WIDTH * 0.92);
    return layoutCloud(words, mask, measure, {
      minSize: MIN_WORD_PX / pixelsPerUnit,
    });
  }, [key, mask, measure, Math.round(width / 40)]);
  const shown = new Set(layout?.words.map((w) => w.text));
  const left = words.filter((w) => !shown.has(w.text)).length;
  const sorted = [...words].sort(
    (a, b) => b.count - a.count || a.text.localeCompare(b.text),
  );
  return (
    <figure className="quiz-cloud" ref={setElement}>
      {layout && (
        <svg
          viewBox={layout.viewBox.join(" ")}
          className="quiz-cloud-art"
          aria-hidden="true"
          focusable="false"
        >
          {image ? (
            <>
              <mask id={maskId} maskUnits="userSpaceOnUse">
                <image
                  href={image.url}
                  width={CLOUD_WIDTH}
                  height={CLOUD_HEIGHT}
                  preserveAspectRatio="none"
                />
              </mask>
              <rect
                className="quiz-cloud-shape"
                width={CLOUD_WIDTH}
                height={CLOUD_HEIGHT}
                mask={`url(#${CSS.escape(maskId)})`}
              />
            </>
          ) : (
            <path className="quiz-cloud-shape" d={cloudShapePath(shape)} />
          )}
          {layout.words.map((word) => (
            <text
              key={word.text}
              className="quiz-cloud-word"
              data-tone={word.tone}
              fontSize={word.size}
              transform={`translate(${word.originX.toFixed(1)} ${word.originY.toFixed(1)})${word.vertical ? " rotate(-90)" : ""}`}
            >
              {word.text}
            </text>
          ))}
        </svg>
      )}
      <ul
        className="visually-hidden"
        aria-label={t("Nuage de mots", "Word cloud")}
      >
        {sorted.map((word) => (
          <li key={word.text}>
            <bdi>{word.text}</bdi>
            {`, ${formatCount(word.count)}`}
          </li>
        ))}
      </ul>
      {left > 0 && (
        <figcaption className="quiz-cloud-more">
          {left === 1
            ? t(
                "Un mot moins cité n’a pas trouvé de place à cette taille d’écran.",
                "One less cited word found no room at this screen size.",
              )
            : t(
                `${left} mots moins cités n’ont pas trouvé de place à cette taille d’écran.`,
                `${left} less cited words found no room at this screen size.`,
              )}
        </figcaption>
      )}
    </figure>
  );
}
