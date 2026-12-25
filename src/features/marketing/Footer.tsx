import { Link } from "react-router";
import { Globe } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { useSignedIn } from "../../lib/signed-in.ts";
import { CLARITY_ID, openConsent } from "../../lib/analytics.ts";
import { MarketingBrand, MarketingLanguages } from "./Navigation.tsx";
import { routes } from "./site.ts";

/** Site footer shared by the landing and the information pages. */
export function MarketingFooter() {
  const { t } = useLocale();
  const signedIn = useSignedIn();
  return (
    <footer className="mk-footer">
      <div className="mk-footer-main mk-wrap">
        <div className="mk-footer-intro">
          <MarketingBrand small />
          <p>
            {t(
              "Des défis et des quiz pour faire jouer un groupe en atelier, en formation ou en classe.",
              "Challenges and quizzes to bring a group into play in workshops, training or class.",
            )}
          </p>
        </div>
        <nav
          className="mk-footer-columns"
          aria-label={t("Navigation de pied de page", "Footer navigation")}
        >
          <div>
            <h2>{t("Produit", "Product")}</h2>
            <ul>
              <li>
                <Link to={routes.howItWorks}>
                  {t("Fonctionnement", "How it works")}
                </Link>
              </li>
              <li>
                <Link to={routes.useCases}>
                  {t("Cas d’utilisation", "Use cases")}
                </Link>
              </li>
              <li>
                <Link to={routes.questions}>
                  {t("Questions fréquentes", "Frequently asked questions")}
                </Link>
              </li>
              <li>
                <Link to="/aide">{t("Centre d’aide", "Help center")}</Link>
              </li>
              <li>
                <Link to="/join">
                  {t("Rejoindre une partie", "Join a game")}
                </Link>
              </li>
              <li>
                {signedIn ? (
                  <Link to="/app">{t("Mon espace", "My space")}</Link>
                ) : (
                  <Link to="/login">{t("Se connecter", "Sign in")}</Link>
                )}
              </li>
            </ul>
          </div>
          <div>
            <h2>{t("À propos", "About")}</h2>
            <ul>
              <li>
                <Link to={routes.about}>
                  {t("À propos de Joumble", "About Joumble")}
                </Link>
              </li>
              <li>
                <Link to={routes.contact}>{t("Contact", "Contact")}</Link>
              </li>
              {!signedIn && (
                <li>
                  <Link to="/login?mode=request">
                    {t("Demander un compte", "Ask for an account")}
                  </Link>
                </li>
              )}
            </ul>
          </div>
          <div>
            <h2>{t("Légal", "Legal")}</h2>
            <ul>
              <li>
                <Link to={routes.legal}>
                  {t("Mentions légales", "Legal notice")}
                </Link>
              </li>
              <li>
                <Link to={`${routes.legal}#credits`}>
                  {t("Crédits", "Credits")}
                </Link>
              </li>
              <li>
                <Link to={routes.privacy}>
                  {t("Confidentialité", "Privacy")}
                </Link>
              </li>
              <li>
                <Link to={routes.terms}>
                  {t("Conditions d’utilisation", "Terms of use")}
                </Link>
              </li>
              {CLARITY_ID && (
                <li>
                  <button type="button" onClick={openConsent}>
                    {t("Paramètres des cookies", "Cookie settings")}
                  </button>
                </li>
              )}
            </ul>
          </div>
        </nav>
      </div>
      <div className="mk-footer-base mk-wrap">
        <p>
          © 2026 Joumble. {t("Édition communautaire.", "Community edition.")}
        </p>
        <div className="mk-footer-language">
          <Globe size={15} strokeWidth={1.5} aria-hidden="true" />
          <MarketingLanguages />
        </div>
      </div>
    </footer>
  );
}
