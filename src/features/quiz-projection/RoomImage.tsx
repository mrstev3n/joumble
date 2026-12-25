import { useEffect, useRef, useState, type ReactNode } from "react";
import type { QuizPublicQuestion } from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { openTileCount, revealProgress } from "./image-reveal.ts";

/**
 * The question image as the room sees it while the question is open: whole,
 * behind a closed frame, under tiles that open over the answer time, or
 * sharpening from a blur. The frame takes the image's own proportions once it
 * has loaded, so the tiles cover the picture and nothing else.
 */
export function RoomImage({
  question,
  seconds,
  answerSeconds,
  children,
}: {
  question: QuizPublicQuestion;
  seconds: number | null;
  answerSeconds: number | undefined;
  /** The image itself, as QuizMedia renders it. */
  children: ReactNode;
}) {
  const { t } = useLocale();
  const frame = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState<number>();
  const display = question.imageDisplay;
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const measure = () => {
      const img = node.querySelector("img");
      if (img?.complete && img.naturalWidth && img.naturalHeight)
        setRatio(img.naturalWidth / img.naturalHeight);
    };
    measure();
    // Load does not bubble; a capturing listener still sees the image's.
    node.addEventListener("load", measure, true);
    return () => node.removeEventListener("load", measure, true);
  }, [display]);

  if (!display) return <>{children}</>;
  if (display === "hidden")
    return (
      <div className="room-image-closed">
        <p>
          {t(
            "L’image apparaîtra avec la réponse.",
            "The image will appear with the answer.",
          )}
        </p>
      </div>
    );
  const progress = revealProgress(seconds, answerSeconds);
  const tiles = question.imageTiles;
  const open = tiles ? openTileCount(tiles.size, progress) : 0;
  const opened = new Set(tiles?.order.slice(0, open));
  return (
    <div
      ref={frame}
      className="room-image-reveal"
      data-display={display}
      style={
        {
          "--reveal": progress,
          ...(ratio ? { "--ratio": ratio } : {}),
        } as React.CSSProperties
      }
    >
      {children}
      {tiles && (
        <div
          className="room-image-tiles"
          aria-hidden="true"
          style={{ "--tiles": tiles.size } as React.CSSProperties}
        >
          {Array.from({ length: tiles.size * tiles.size }, (_, i) => (
            <span key={i} data-open={opened.has(i) || undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
