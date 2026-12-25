import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router";
import { useLocale } from "../../lib/i18n.tsx";
import MarketingNavigation, { followSection } from "./Navigation.tsx";
import { MarketingFooter } from "./Footer.tsx";
import "./marketing.css";

/** Shared frame of the information, product and legal pages. */
export function InfoPage({
  title,
  lead,
  wide = false,
  children,
}: {
  title: string;
  lead?: ReactNode;
  /** Product pages with illustrations use the full width of the site. */
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const { hash } = useLocation();
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · Joumble`;
    return () => {
      document.title = previous;
    };
  }, [title]);
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView({ behavior: "instant", block: "start" });
    else window.scrollTo(0, 0);
  }, [hash]);
  return (
    <div className="marketing">
      <a className="mk-skip" href="#content" onClick={followSection}>
        {t("Aller au contenu", "Skip to content")}
      </a>
      <MarketingNavigation />
      <main id="content" tabIndex={-1} className="mk-info mk-wrap">
        <header className="mk-info-header">
          <h1>{title}</h1>
          {lead && <p className="mk-info-lead">{lead}</p>}
        </header>
        <div className={"mk-info-body" + (wide ? " is-wide" : "")}>
          {children}
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}

export function About() {
  const { t } = useLocale();
  return (
    <InfoPage title={t("À propos", "About")}>
      <p>
        {t(
          "Joumble permet d’animer des quiz et des défis. Cette édition s’exécute sur votre ordinateur.",
          "Joumble runs quizzes and challenges. This edition runs on your own computer.",
        )}
      </p>
    </InfoPage>
  );
}

export function Contact() {
  const { t } = useLocale();
  return (
    <InfoPage title={t("Contact", "Contact")}>
      <p>
        {t(
          "Vous pouvez poser une question dans le dépôt public du projet.",
          "You can ask a question in the public project repository.",
        )}
      </p>
      <p>
        <a href="https://github.com/mrstev3n/joumble">GitHub</a>
      </p>
    </InfoPage>
  );
}

export function LegalNotice() {
  const { t } = useLocale();
  return (
    <InfoPage title={t("Mentions légales", "Legal notice")}>
      <p>
        {t(
          "Le code de cette édition est distribué sous licence Apache-2.0.",
          "This edition’s code is distributed under the Apache-2.0 license.",
        )}
      </p>
      <p id="credits">
        {t(
          "Applaudissements du podium par Andrew Quinn. ",
          "Podium applause by Andrew Quinn. ",
        )}
        <a href="https://gameaudioimplementation.com/sound-library">
          GAT Sound Library
        </a>
        {" · "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
        {t(
          ". Extrait raccourci avec fondu.",
          ". Excerpt shortened and faded out.",
        )}
      </p>
    </InfoPage>
  );
}

export function Privacy() {
  const { t } = useLocale();
  return (
    <InfoPage title={t("Confidentialité", "Privacy")}>
      <p>
        {t(
          "Les parties de la démonstration sont stockées dans une base locale. Utilisez des données fictives.",
          "Demo games are stored in a local database. Use fictional data.",
        )}
      </p>
    </InfoPage>
  );
}

export function Terms() {
  const { t } = useLocale();
  return (
    <InfoPage title={t("Conditions", "Terms")}>
      <p>
        {t(
          "La démonstration est prévue pour un usage local. Les conditions de redistribution du code figurent dans la licence.",
          "The demo is intended for local use. See the license for the terms of redistribution.",
        )}
      </p>
    </InfoPage>
  );
}
