import { useEffect, useId, useState } from "react";
import { Link, useLocation } from "react-router";
import { useLocale } from "../lib/i18n.tsx";
import { choose, syncAnalytics, useConsent } from "../lib/analytics.ts";
import "./consent.css";

/** Audience measurement asks first, in one sentence. The details fold out for
 * whoever wants them. Accepting and keeping only what is needed weigh the same,
 * and the site works the same either way. */
export function Consent() {
  const { t } = useLocale();
  const { pathname } = useLocation();
  const { visible, choice } = useConsent(pathname);
  const [details, setDetails] = useState(false);
  const [analytics, setAnalytics] = useState(choice === "granted");
  const panelId = useId();
  useEffect(() => syncAnalytics(pathname), [pathname]);
  useEffect(() => {
    if (visible) setAnalytics(choice === "granted");
  }, [visible, choice]);
  if (!visible) return null;
  return (
    <section
      className="consent"
      role="region"
      aria-label={t("Cookies", "Cookies")}
    >
      <p>
        {t(
          "Nous mesurons l’audience des pages publiques pour améliorer le site, seulement si vous l’acceptez.",
          "We measure visits to the public pages to improve the site, only if you agree.",
        )}
      </p>
      {details && (
        <div className="consent-details" id={panelId}>
          <label className="consent-row">
            <span>
              <strong>{t("Essentiels", "Essential")}</strong>
              <small>
                {t(
                  "Langue, connexion et ce choix. Toujours actifs.",
                  "Language, sign-in and this choice. Always on.",
                )}
              </small>
            </span>
            <input type="checkbox" checked disabled />
          </label>
          <label className="consent-row">
            <span>
              <strong>{t("Mesure d’audience", "Audience measurement")}</strong>
              <small>
                {t(
                  "Microsoft Clarity : clics et défilement, jamais pendant une partie.",
                  "Microsoft Clarity: clicks and scrolling, never during a game.",
                )}
              </small>
            </span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(event) => setAnalytics(event.target.checked)}
            />
          </label>
          <Link to="/confidentialite#mesure">
            {t("Politique de confidentialité", "Privacy policy")}
          </Link>
        </div>
      )}
      <div className="consent-actions">
        <button
          type="button"
          className="consent-link"
          aria-expanded={details}
          aria-controls={details ? panelId : undefined}
          onClick={() => setDetails((open) => !open)}
        >
          {details ? t("Masquer", "Hide") : t("Personnaliser", "Customize")}
        </button>
        {details ? (
          <button
            type="button"
            onClick={() => choose(analytics ? "granted" : "denied", pathname)}
          >
            {t("Enregistrer", "Save")}
          </button>
        ) : (
          <>
            <button type="button" onClick={() => choose("denied", pathname)}>
              {t("Essentiel seulement", "Essential only")}
            </button>
            <button type="button" onClick={() => choose("granted", pathname)}>
              {t("Tout accepter", "Accept all")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
