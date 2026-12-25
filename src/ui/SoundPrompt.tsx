import { useEffect, useRef } from "react";
import { useLocale } from "../lib/i18n.tsx";
import {
  setSoundAllowed,
  soundAvailable,
  useSoundChosen,
  type Surface,
} from "../lib/sound.ts";
import type { QuizSoundAdvice } from "../../shared/quiz.ts";
import { Button } from "./components.tsx";
import "./sound-prompt.css";

/**
 * Asked once per device, on arriving in a game: a phone in the room stays
 * silent unless its player turns sound on. The screen's sound switch remains
 * the way to change one's mind afterwards. The organizer's advice, when there
 * is one, is repeated here and puts the advised choice first.
 */
export function SoundPrompt({
  surface,
  advice,
}: {
  surface: Surface;
  advice?: QuizSoundAdvice;
}) {
  const chosen = useSoundChosen(surface);
  if (!soundAvailable(surface)) return null;
  if (chosen) return null;
  return <SoundQuestion surface={surface} advice={advice} />;
}

function SoundQuestion({
  surface,
  advice,
}: {
  surface: Surface;
  advice?: QuizSoundAdvice;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => node?.close();
  }, []);
  // The advised choice comes first, in reading and focus order alike.
  const loud = (
    <Button
      key="on"
      className={advice === "off" ? "secondary" : undefined}
      onClick={() => setSoundAllowed(surface, true)}
    >
      {t("Activer le son", "Turn on sound")}
    </Button>
  );
  const quiet = (
    <Button
      key="off"
      className={advice === "off" ? undefined : "secondary"}
      onClick={() => setSoundAllowed(surface, false)}
    >
      {t("Garder le son coupé", "Keep sound off")}
    </Button>
  );
  return (
    <dialog
      ref={dialog}
      className="sound-prompt"
      aria-labelledby="sound-prompt-title"
      aria-describedby="sound-prompt-text"
      // Escape answers like the quiet choice: the phone stays silent.
      onCancel={() => setSoundAllowed(surface, false)}
    >
      <h2 id="sound-prompt-title">{t("Activer le son ?", "Turn on sound?")}</h2>
      <p id="sound-prompt-text">
        {t(
          "Des sons brefs accompagnent la partie sur ce téléphone. Le bouton du son, en bas de l’écran, permet de changer d’avis à tout moment.",
          "Short sounds go with the game on this phone. The sound button at the bottom of the screen lets you change your mind at any time.",
        )}
      </p>
      {advice && (
        <p className="sound-prompt-advice">
          {advice === "on"
            ? t(
                "L’organisateur conseille d’activer le son pour cette partie.",
                "The organizer advises turning sound on for this game.",
              )
            : t(
                "L’organisateur conseille de garder le son coupé pour cette partie.",
                "The organizer advises keeping sound off for this game.",
              )}
        </p>
      )}
      <div className="sound-prompt-actions">
        {advice === "off" ? [quiet, loud] : [loud, quiet]}
      </div>
    </dialog>
  );
}
