import { useState } from "react";
import { useNavigate } from "react-router";
import { useLocale } from "../../lib/i18n.tsx";
import { guideList } from "./guide-catalogue.ts";
import {
  relaunchAllGuides,
  relaunchGuide,
  useGuideStates,
  type GuideDefinition,
} from "./guides.ts";
import "./help.css";

/** Lists the first-use guides of this device and brings any of them back. */
export function GuideRelaunch({
  audience,
  className = "",
}: {
  audience?: "organizer" | "participant";
  className?: string;
}) {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const states = useGuideStates();
  const [relaunched, setRelaunched] = useState<string>();
  const list = guideList.filter((g) => !audience || g.audience === audience);
  const hidden = list.filter((g) => states[g.id]);
  const relaunch = (guide: GuideDefinition) => {
    relaunchGuide(guide.id);
    if (guide.relaunchTo) navigate(guide.relaunchTo);
    else
      setRelaunched(
        t(
          `Le guide « ${guide.name.fr} » reparaîtra au prochain passage : ${guide.where.fr.toLowerCase()}.`,
          `The “${guide.name.en}” guide will show again next time: ${guide.where.en.toLowerCase()}.`,
        ),
      );
  };
  return (
    <section className={("help-guides " + className).trim()} id="guides">
      <h2>{t("Guides de premier usage", "First-use guides")}</h2>
      <p>
        {t(
          "Ces guides courts accompagnent les premières fois. Chacun ne s’affiche qu’une fois sur cet appareil ; vous pouvez le faire revenir ici.",
          "These short guides go with the first times. Each shows only once on this device; you can bring it back here.",
        )}
      </p>
      <ul className="help-guide-list">
        {list.map((guide) => (
          <li key={guide.id}>
            <span>
              <strong>{guide.name[locale]}</strong>
              <small>
                {guide.where[locale]}
                {" · "}
                {states[guide.id]
                  ? t("déjà vu ou passé", "already seen or skipped")
                  : t("pas encore vu", "not seen yet")}
              </small>
            </span>
            <button
              type="button"
              className="button secondary"
              disabled={!states[guide.id]}
              onClick={() => relaunch(guide)}
            >
              {t("Relancer", "Show again")}
            </button>
          </li>
        ))}
      </ul>
      {hidden.length > 1 && (
        <button
          type="button"
          className="button text-button"
          onClick={() => {
            relaunchAllGuides(hidden.map((g) => g.id));
            setRelaunched(
              t(
                "Tous les guides reparaîtront à leur place.",
                "All guides will show again in their place.",
              ),
            );
          }}
        >
          {t("Relancer tous les guides", "Show all guides again")}
        </button>
      )}
      <p className="help-guides-status" role="status">
        {relaunched}
      </p>
    </section>
  );
}
