import { useEffect, useMemo, useRef } from "react";
import { ExternalLink, X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { useFoldSound } from "../../lib/sound.ts";
import { Button } from "../../ui/components.tsx";
import { ArticleBody } from "./ArticleBody.tsx";
import { articleBySlug, articleBlocks } from "./articles.ts";
import type { HelpTarget } from "./HelpLink.tsx";
import "./help.css";

/** Side panel showing one article over the current page. */
export default function HelpPanel({
  target,
  onNavigate,
  onClose,
}: {
  target?: HelpTarget;
  onNavigate: (target: HelpTarget) => void;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const open = Boolean(target);
  useFoldSound(open);
  const article = target ? articleBySlug(target.article) : undefined;
  const blocks = useMemo(
    () => (article ? articleBlocks(article, locale) : []),
    [article, locale],
  );

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  // Bring the section asked for into view, or start the article at its top.
  useEffect(() => {
    if (!target || !body.current) return;
    const section = target.section
      ? body.current.querySelector<HTMLElement>(
          `#${CSS.escape(target.section)}`,
        )
      : null;
    if (section) {
      section.scrollIntoView({ block: "start" });
      section.focus({ preventScroll: true });
    } else body.current.scrollTop = 0;
  }, [target, blocks]);

  const href = target
    ? "/aide/" + target.article + (target.section ? "#" + target.section : "")
    : "/aide";
  return (
    <dialog
      ref={dialog}
      className="help-panel"
      aria-label={article ? article.title[locale] : t("Aide", "Help")}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="help-panel-head">
        <p>{t("Aide", "Help")}</p>
        <Button
          className="text-button icon-button"
          aria-label={t("Fermer l’aide", "Close the help")}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </Button>
      </div>
      <div className="help-panel-body help-article" ref={body}>
        {article ? (
          <>
            <h2 className="help-panel-title">{article.title[locale]}</h2>
            <ArticleBody
              blocks={blocks}
              headingLevel={3}
              onHelpLink={(slug, section) =>
                onNavigate({ article: slug, section })
              }
            />
          </>
        ) : (
          <p>
            {t(
              "Cet article n’existe pas ou a été déplacé.",
              "This article does not exist or has moved.",
            )}
          </p>
        )}
      </div>
      <div className="help-panel-foot">
        <a href={href} target="_blank" rel="noopener">
          {t(
            "Ouvrir dans le centre d’aide, dans un nouvel onglet",
            "Open in the help center, in a new tab",
          )}
          <ExternalLink size={16} aria-hidden="true" />
        </a>
      </div>
    </dialog>
  );
}
