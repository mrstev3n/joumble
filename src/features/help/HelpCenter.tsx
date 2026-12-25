import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Search } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { InfoPage } from "../marketing/InfoPages.tsx";
import { ArticleBody } from "./ArticleBody.tsx";
import {
  articleBlocks,
  articleBySlug,
  articles,
  matchesArticle,
  type Article,
} from "./articles.ts";
import { GuideRelaunch } from "./GuideRelaunch.tsx";
import "./help.css";

const groups = [
  {
    audience: "organizer" as const,
    title: { fr: "Organiser et animer", en: "Organize and host" },
  },
  {
    audience: "participant" as const,
    title: { fr: "Participer à une partie", en: "Take part in a game" },
  },
];

/** `/aide` and `/aide/:article`: public, readable without an account. */
export default function HelpCenter() {
  const { article } = useParams();
  return article ? <ArticlePage slug={article} /> : <HelpIndex />;
}

function HelpIndex() {
  const { t, locale } = useLocale();
  const [query, setQuery] = useState("");
  const found = useMemo(() => {
    const q = query.trim();
    return q ? articles.filter((a) => matchesArticle(q, a, locale)) : articles;
  }, [query, locale]);
  return (
    <InfoPage
      title={t("Centre d’aide", "Help center")}
      lead={t(
        "Comment préparer, animer et rejoindre une partie de Joumble, écran par écran.",
        "How to prepare, host and join a Joumble game, screen by screen.",
      )}
    >
      <div className="help-center">
        <label className="help-search">
          <span>{t("Chercher dans l’aide", "Search the help")}</span>
          <span className="help-search-field">
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder={t(
                "Par exemple : jokers, code, projection",
                "For example: jokers, code, projection",
              )}
              onChange={(event) => setQuery(event.target.value)}
            />
          </span>
        </label>
        <p className="help-search-count" role="status">
          {query.trim()
            ? found.length
              ? t(
                  `${found.length} ${found.length === 1 ? "article correspond" : "articles correspondent"} à votre recherche.`,
                  `${found.length} ${found.length === 1 ? "article matches" : "articles match"} your search.`,
                )
              : t(
                  "Aucun article ne correspond. Essayez un autre mot, ou écrivez-nous depuis la page Contact.",
                  "No article matches. Try another word, or write to us from the Contact page.",
                )
            : ""}
        </p>
        {groups.map((group) => {
          const list = found.filter((a) => a.audience === group.audience);
          if (!list.length) return null;
          return (
            <section key={group.audience} className="help-group">
              <h2>{group.title[locale]}</h2>
              <ul className="help-list">
                {list.map((a) => (
                  <li key={a.slug}>
                    <Link to={"/aide/" + a.slug}>{a.title[locale]}</Link>
                    <p>{a.summary[locale]}</p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {!query.trim() && <GuideRelaunch />}
      </div>
    </InfoPage>
  );
}

function ArticlePage({ slug }: { slug: string }) {
  const { t, locale } = useLocale();
  const article = articleBySlug(slug);
  const blocks = useMemo(
    () => (article ? articleBlocks(article, locale) : []),
    [article, locale],
  );
  if (!article)
    return (
      <InfoPage title={t("Article introuvable", "Article not found")}>
        <p>
          {t(
            "Cet article n’existe pas ou a été déplacé. ",
            "This article does not exist or has moved. ",
          )}
          <Link to="/aide">
            {t("Retour au centre d’aide", "Back to the help center")}
          </Link>
        </p>
      </InfoPage>
    );
  const related = (article.related ?? [])
    .map(articleBySlug)
    .filter((a): a is Article => Boolean(a));
  return (
    <InfoPage
      title={article.title[locale]}
      lead={
        <>
          <Link to="/aide" className="help-back">
            {t("Centre d’aide", "Help center")}
          </Link>
          {" · "}
          {article.audience === "organizer"
            ? t("Organiser et animer", "Organize and host")
            : t("Participer à une partie", "Take part in a game")}
        </>
      }
    >
      <article className="help-article">
        <p className="help-summary">{article.summary[locale]}</p>
        <ArticleBody blocks={blocks} />
      </article>
      {related.length > 0 && (
        <nav className="help-related" aria-label={t("Voir aussi", "See also")}>
          <h2>{t("Voir aussi", "See also")}</h2>
          <ul>
            {related.map((a) => (
              <li key={a.slug}>
                <Link to={"/aide/" + a.slug}>{a.title[locale]}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </InfoPage>
  );
}
