import { Music } from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { musicAvailable } from "../lib/music-tracks.ts";
import { setMusicOn, useMusicOn } from "../lib/music.ts";

/** The room screen's music switch, apart from the game sounds. */
export function MusicToggle() {
  const { t } = useLocale();
  const on = useMusicOn();
  if (!musicAvailable) return null;
  return (
    <button
      type="button"
      className="quiz-sound"
      aria-pressed={on}
      onClick={() => setMusicOn(!on)}
    >
      <Music aria-hidden="true" />
      <span>
        {on
          ? t("Musique activée", "Music on")
          : t("Musique coupée", "Music off")}
      </span>
    </button>
  );
}
