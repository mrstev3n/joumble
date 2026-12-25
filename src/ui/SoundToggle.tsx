import { Volume2, VolumeX } from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import {
  setSoundAllowed,
  soundAvailable,
  useSoundAllowed,
  type Surface,
} from "../lib/sound.ts";

/** The screen's own sound switch: the choice stays on this device. */
export function SoundToggle({ surface }: { surface: Surface }) {
  const { t } = useLocale();
  const allowed = useSoundAllowed(surface);
  if (!soundAvailable(surface)) return null;
  return (
    <button
      type="button"
      className="quiz-sound"
      aria-pressed={allowed}
      onClick={() => setSoundAllowed(surface, !allowed)}
    >
      {allowed ? (
        <Volume2 aria-hidden="true" />
      ) : (
        <VolumeX aria-hidden="true" />
      )}
      <span>
        {allowed ? t("Son activé", "Sound on") : t("Son coupé", "Sound off")}
      </span>
    </button>
  );
}
