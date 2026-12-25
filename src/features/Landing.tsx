import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { ArrowRight } from "lucide-react";
import { LocalNotice } from "../ui/components.tsx";
import { useLocale } from "../lib/i18n.tsx";
import { useSignedIn } from "../lib/signed-in.ts";
import MarketingNavigation, {
  AccountBadge,
  followSection,
} from "./marketing/Navigation.tsx";
import { MarketingFooter } from "./marketing/Footer.tsx";
import { JoinFloat } from "./marketing/JoinFloat.tsx";
import { FaqList } from "./marketing/Faq.tsx";
import {
  FormatsSection,
  JourneySection,
  OccasionsSection,
} from "./marketing/LandingSections.tsx";
import { routes } from "./marketing/site.ts";
import Experience, { SampleLeaderboard } from "./marketing/Experience.tsx";
import { useSectionReveals } from "./marketing/Motion.ts";
import "./marketing/marketing.css";

export default function Landing() {
  const { t } = useLocale();
  const [artReady, setArtReady] = useState(false);
  const motionRoot = useSectionReveals();
  const signedIn = useSignedIn();
  const { hash } = useLocation();
  // Arriving from another page on /#section: show that section.
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (!target) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: "instant", block: "start" });
  }, [hash]);
  return (
    <div className="marketing" ref={motionRoot}>
      <a className="mk-skip" href="#content" onClick={followSection}>
        {t("Aller au contenu", "Skip to content")}
      </a>
      <MarketingNavigation />
      <main id="content" tabIndex={-1}>
        <section className="mk-hero" aria-labelledby="hero-title">
          <div className="mk-hero-intro">
            <div className="mk-hero-copy">
              <h1 id="hero-title">
                {t("Faites jouer le collectif.", "Bring your group into play.")}
              </h1>
              <p className="mk-lead">
                {t(
                  "Animez des défis en atelier ou en formation.",
                  "Run challenges in workshops or training sessions.",
                )}
                <br />{" "}
                {t(
                  "Vous vérifiez le travail réalisé et attribuez les points.",
                  "You review the work and award the points.",
                )}
              </p>
            </div>
            <div className="mk-hero-actions">
              {signedIn ? (
                <>
                  <Link className="mk-button mk-account-button" to="/app">
                    <AccountBadge />
                    {t("Ouvrir mon espace", "Open my space")}
                    <ArrowRight
                      size={18}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </Link>
                  <p className="mk-access-note">
                    {t("Vous êtes connecté.", "You are signed in.")}
                  </p>
                </>
              ) : (
                <>
                  <Link className="mk-button" to="/login">
                    {t("Se connecter", "Sign in")}
                    <ArrowRight
                      size={18}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </Link>
                  <p className="mk-access-note">
                    {t("Pas encore de compte ?", "No account yet?")}{" "}
                    <Link to="/login?mode=request">
                      {t("Demander un compte", "Ask for an account")}
                    </Link>
                  </p>
                </>
              )}
            </div>
          </div>
          <div className="mk-hero-scene" id="usages" tabIndex={-1}>
            <img
              className={"mk-workshop-art" + (artReady ? " is-ready" : "")}
              onLoad={() => setArtReady(true)}
              src="/images/marketing/workshop-illustration.webp"
              width="1903"
              height="826"
              alt={t(
                "Quatre personnes échangent autour d’une table pendant un atelier.",
                "Four people discuss their work around a workshop table.",
              )}
            />
          </div>
        </section>
        <FormatsSection />
        <section
          className="mk-validation mk-wrap"
          aria-labelledby="validation"
          data-reveal
        >
          <Experience />
          <div className="mk-editorial">
            <h2 id="validation" tabIndex={-1}>
              {t(
                "Les points suivent votre validation.",
                "Points follow your review.",
              )}
            </h2>
            <p>
              {t(
                "Un travail complet, partiel ou à reprendre : vous décidez, avec un retour privé au participant.",
                "Complete, partial or needing another attempt: you decide, with private feedback for the participant.",
              )}
            </p>
          </div>
        </section>
        <JourneySection />
        <section
          className="mk-progression mk-wrap"
          aria-labelledby="progression"
          data-reveal
        >
          <div className="mk-editorial">
            <h2 id="progression" tabIndex={-1}>
              {t("Une progression à partager.", "Progress worth sharing.")}
            </h2>
            <p>
              {t(
                "Le classement s’affiche pour le groupe.",
                "The leaderboard is shared with the group.",
              )}
              <br />
              {t(
                "Les corrections restent privées.",
                "Individual reviews stay private.",
              )}
            </p>
          </div>
          <div className="mk-leaderboard-scene">
            <img
              className="mk-leaf-art"
              src="/images/marketing/leaf-illustration.webp"
              width="200"
              height="250"
              alt=""
              loading="lazy"
            />
            <img
              className="mk-board-accent"
              src="/images/marketing/leaderboard-accent.webp"
              width="45"
              height="45"
              alt=""
              loading="lazy"
            />
            <SampleLeaderboard />
          </div>
        </section>
        <OccasionsSection />
        <section className="mk-faq mk-wrap" aria-labelledby="questions">
          <div className="mk-faq-heading">
            <h2 id="questions" tabIndex={-1}>
              {t("Questions fréquentes", "Frequently asked questions")}
            </h2>
            <p>
              {t("Une autre question ? ", "Another question? ")}
              <Link to={routes.contact}>
                {t("Écrivez-nous", "Write to us")}
              </Link>
              .
            </p>
          </div>
          <div>
            <FaqList limit={5} />
            <p className="mk-faq-more">
              <Link to={routes.questions}>
                {t("Toutes les questions", "All questions")}
              </Link>
            </p>
          </div>
        </section>
      </main>
      <MarketingFooter />
      <JoinFloat />
      <LocalNotice />
    </div>
  );
}
