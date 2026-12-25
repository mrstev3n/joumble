import { useEffect, useRef, useState } from "react";
import type { QuizContent } from "../../../shared/quiz.ts";
import { useLocale } from "../../lib/i18n.tsx";
import {
  previewSizes,
  type PreviewMessage,
  type PreviewView,
} from "./preview-message.ts";

/**
 * The selected question as it will be played, on the room screen, a phone or
 * a computer. The game's own screens are drawn in a frame at their real size,
 * then scaled to fit, so what the organizer sees is what the room will see.
 */
export function LivePreview({
  content,
  index,
}: {
  content: QuizContent;
  index: number;
}) {
  const { t } = useLocale();
  const [view, setView] = useState<PreviewView>("room");
  const [phase, setPhase] = useState<PreviewMessage["phase"]>("question");
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState<{ width: number; height: number }>();
  const frame = useRef<HTMLIFrameElement>(null);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (
        event.origin === location.origin &&
        event.source === frame.current?.contentWindow &&
        (event.data as { type?: unknown })?.type === "joumble-preview-ready"
      )
        setReady(true);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const message: PreviewMessage = {
      type: "joumble-preview",
      content,
      index,
      phase,
      view,
    };
    frame.current?.contentWindow?.postMessage(message, location.origin);
  }, [ready, content, index, phase, view]);
  useEffect(() => {
    const node = area.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setBox({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [width, height] = previewSizes[view];
  const scale = box ? Math.min(box.width / width, box.height / height, 1) : 0;
  const views: [PreviewView, string][] = [
    ["room", t("Écran de la salle", "Room screen")],
    ["phone", t("Téléphone", "Phone")],
    ["computer", t("Ordinateur ou tablette", "Computer or tablet")],
  ];
  return (
    <div className="live-preview">
      <div className="live-preview-tools">
        <div
          className="live-preview-choice"
          role="group"
          aria-label={t("Écran montré", "Screen shown")}
        >
          {views.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="live-preview-choice"
          role="group"
          aria-label={t("Moment montré", "Moment shown")}
        >
          <button
            type="button"
            aria-pressed={phase === "question"}
            onClick={() => setPhase("question")}
          >
            {t("Question", "Question")}
          </button>
          <button
            type="button"
            aria-pressed={phase === "correction"}
            onClick={() => setPhase("correction")}
          >
            {t("Correction", "Correction")}
          </button>
        </div>
      </div>
      <div className="live-preview-area" ref={area}>
        <div
          className="live-preview-device"
          data-view={view}
          style={{ width: width * scale, height: height * scale }}
        >
          <iframe
            ref={frame}
            src="/app/apercu"
            title={t(
              "Aperçu de la question en jeu",
              "Preview of the question in play",
            )}
            tabIndex={-1}
            onLoad={() => setReady(false)}
            style={{
              width,
              height,
              transform: `scale(${scale})`,
            }}
          />
        </div>
      </div>
      <p className="live-preview-hint">
        {t(
          "Flèches gauche et droite pour changer de question, Échap pour revenir à l’édition. Aucune partie n’est lancée.",
          "Left and right arrows to change question, Esc to go back to editing. No game is started.",
        )}
      </p>
    </div>
  );
}
