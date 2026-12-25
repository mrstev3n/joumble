import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowRight, Check, Eye, Pencil, Trash2, X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { useFoldSound } from "../../lib/sound.ts";
import { ErrorNotice } from "../../ui/components.tsx";
import { Shell } from "./Shell.tsx";
import {
  pictureSvg,
  templates,
  templateThemes,
  type ActivityTemplate,
  type TemplateTheme,
} from "./templates.ts";
import {
  TemplateCover,
  templateIsVisual as visual,
  templateUrl,
} from "./NewActivity.tsx";
import { CoverImage, SaveTemplateDialog, SavedCover } from "./SaveTemplate.tsx";
import {
  deleteTemplate,
  getTemplate,
  savedTemplateUrl,
  useSavedTemplates,
  type SavedTemplate,
  type TemplateCoverImage,
  type TemplateDraft,
} from "./saved-templates.ts";
import { ConfirmDialog, PageHead, RowMenu } from "./ui.tsx";
import { useNotice } from "./Undo.tsx";

type Filter = "all" | "challenge" | "quiz" | "images" | "text";

/** One line of a template, as its preview lists it. */
interface PreviewItem {
  title: string;
  detail?: string;
  choices?: { text: string; correct: boolean }[];
  /** A drawn question picture. */
  svg?: string;
  /** A library image of a saved quiz. */
  image?: TemplateCoverImage;
  note?: string;
  points?: number;
}
interface PreviewView {
  title: string;
  summary: string;
  url: string;
  /** Absent while a saved template is read. */
  items?: PreviewItem[];
  error?: unknown;
}

export default function Templates() {
  const { t, locale } = useLocale();
  const notice = useNotice();
  const [search] = useSearchParams();
  const selected = search.get("modele");
  const [filter, setFilter] = useState<Filter>("all");
  const [theme, setTheme] = useState<TemplateTheme | "all">("all");
  const [view, setView] = useState<PreviewView>();
  const [editing, setEditing] = useState<TemplateDraft>();
  const [removing, setRemoving] = useState<SavedTemplate>();
  const [failure, setFailure] = useState<unknown>();
  const saved = useSavedTemplates();
  useEffect(() => {
    if (selected)
      document
        .getElementById("modele-" + selected)
        ?.scrollIntoView({ block: "center" });
  }, [selected]);
  const matches = (kind: string, tplTheme: TemplateTheme, images: boolean) =>
    (theme === "all" || tplTheme === theme) &&
    (filter === "all" ||
      kind === filter ||
      (filter === "images" && images) ||
      (filter === "text" && !images));
  const shown = templates.filter((tpl) =>
    matches(tpl.kind, tpl.theme, visual(tpl)),
  );
  const own = (saved.items ?? []).filter((tpl) =>
    matches(tpl.kind, tpl.theme, tpl.visual),
  );
  const themeLabel = (id: TemplateTheme) =>
    templateThemes.find((item) => item.id === id)!.label[locale];
  const kindLabel = (kind: string) =>
    kind === "quiz" ? t("Quiz", "Quiz") : t("Défis", "Challenges");
  const mediaLabel = (kind: string, images: boolean) =>
    images
      ? kind === "quiz"
        ? t("Images", "Images")
        : t("Preuves en photo", "Photo proof")
      : t("Texte seul", "Text only");

  const previewBuiltIn = (tpl: ActivityTemplate) =>
    setView({
      title: tpl.title[locale],
      summary: tpl.summary[locale],
      url: templateUrl(tpl),
      items:
        tpl.kind === "quiz"
          ? tpl.questions.map((q) => ({
              title: q.text[locale],
              choices: q.choices.map((choice, c) => ({
                text: choice[locale],
                correct: c === q.correct,
              })),
              svg: q.picture && pictureSvg(q.picture),
              note: q.photo && t("Photo : ", "Photo: ") + q.alt?.[locale],
            }))
          : tpl.tasks.map((task) => ({
              title: task.title[locale],
              detail: task.description[locale],
              points: task.points,
            })),
    });
  const previewSaved = (tpl: SavedTemplate) => {
    const base = {
      title: tpl.title,
      summary: tpl.summary,
      url: savedTemplateUrl(tpl),
    };
    setView(base);
    const settle = (next: PreviewView) =>
      setView((current) => (current?.url === base.url ? next : current));
    getTemplate(tpl.id)
      .then(({ payload }) =>
        settle({
          ...base,
          items:
            "config" in payload
              ? payload.config.tasks.map((task) => ({
                  title: task.title,
                  detail: task.description,
                  points: task.points,
                }))
              : payload.content.questions.map((q) => {
                  const correct = q.correctChoiceIds ?? [q.correctChoiceId];
                  return {
                    title: q.text || q.internalTitle,
                    choices: q.choices.map((choice) => ({
                      text:
                        choice.text ||
                        (choice.media.length ? t("Image", "Image") : ""),
                      correct: correct.includes(choice.id),
                    })),
                    image: q.media[0] && {
                      workspaceId: payload.workspaceId,
                      id: q.media[0].id,
                      version: q.media[0].version,
                    },
                  };
                }),
        }),
      )
      .catch((error) => settle({ ...base, error }));
  };
  const edit = (tpl: SavedTemplate) => {
    setFailure(undefined);
    getTemplate(tpl.id)
      .then((full) =>
        setEditing({
          id: full.id,
          kind: full.kind,
          title: full.title,
          summary: full.summary,
          theme: full.theme,
          motif: full.motif,
          cover: full.cover,
          payload: full.payload,
        }),
      )
      .catch(setFailure);
  };

  return (
    <Shell>
      <PageHead
        title={t("Modèles", "Templates")}
        intro={t(
          "Des activités prêtes à l’emploi. Utiliser un modèle crée votre propre copie, que vous adaptez avant de lancer la partie.",
          "Ready-to-use activities. Using a template creates your own copy, which you adapt before starting the game.",
        )}
      />
      <div className="org-toolbar">
        <div
          className="org-tabs"
          role="group"
          aria-label={t("Filtrer les modèles", "Filter templates")}
        >
          {(
            [
              ["all", t("Tous", "All")],
              ["challenge", t("Défis", "Challenges")],
              ["quiz", t("Quiz", "Quiz")],
              ["images", t("Avec images", "With images")],
              ["text", t("Texte seul", "Text only")],
            ] as [Filter, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="org-tabs"
          role="group"
          aria-label={t("Filtrer par thème", "Filter by theme")}
        >
          {(
            [
              ["all", t("Tous les thèmes", "All themes")],
              ...templateThemes.map((item) => [item.id, item.label[locale]]),
            ] as [TemplateTheme | "all", string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={theme === value}
              onClick={() => setTheme(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {failure !== undefined && <ErrorNotice error={failure} />}
      {own.length > 0 && (
        <section
          className="org-template-section"
          aria-labelledby="own-templates"
        >
          <h2 id="own-templates">{t("Vos modèles", "Your templates")}</h2>
          <div className="org-template-grid">
            {own.map((tpl) => (
              <TemplateCard
                key={tpl.id}
                id={"modele-perso-" + tpl.id}
                cover={<SavedCover tpl={tpl} />}
                title={tpl.title}
                summary={tpl.summary}
                meta={[
                  themeLabel(tpl.theme),
                  kindLabel(tpl.kind),
                  tpl.kind === "quiz"
                    ? t(
                        `${tpl.itemCount} questions`,
                        `${tpl.itemCount} questions`,
                      )
                    : t(
                        `${tpl.itemCount} défis`,
                        `${tpl.itemCount} challenges`,
                      ),
                  mediaLabel(tpl.kind, tpl.visual),
                ]}
                preview={tpl.preview}
                url={savedTemplateUrl(tpl)}
                onPreview={() => previewSaved(tpl)}
                menu={
                  <RowMenu
                    label={t(
                      `Autres actions pour ${tpl.title}`,
                      `More actions for ${tpl.title}`,
                    )}
                  >
                    <button
                      type="button"
                      className="org-menu-item"
                      onClick={() => edit(tpl)}
                    >
                      <Pencil size={16} />
                      {t(
                        "Modifier le nom et la couverture",
                        "Edit name and cover",
                      )}
                    </button>
                    <button
                      type="button"
                      className="org-menu-item danger"
                      onClick={() => setRemoving(tpl)}
                    >
                      <Trash2 size={16} />
                      {t("Supprimer", "Delete")}
                    </button>
                  </RowMenu>
                }
              />
            ))}
          </div>
        </section>
      )}
      {shown.length === 0 && own.length === 0 && (
        <div className="org-template-empty">
          <p>
            {t(
              "Aucun modèle ne correspond à ces deux filtres.",
              "No template matches both filters.",
            )}
          </p>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setFilter("all");
              setTheme("all");
            }}
          >
            {t("Voir tous les modèles", "See all templates")}
          </button>
        </div>
      )}
      {shown.length > 0 && (
        <section
          className="org-template-section"
          aria-labelledby={own.length ? "joumble-templates" : undefined}
        >
          {own.length > 0 && (
            <h2 id="joumble-templates">
              {t("Modèles Joumble", "Joumble templates")}
            </h2>
          )}
          <div className="org-template-grid">
            {shown.map((tpl) => (
              <TemplateCard
                key={tpl.id}
                id={"modele-" + tpl.id}
                selected={selected === tpl.id}
                cover={<TemplateCover tpl={tpl} />}
                title={tpl.title[locale]}
                summary={tpl.summary[locale]}
                meta={[
                  themeLabel(tpl.theme),
                  kindLabel(tpl.kind),
                  tpl.kind === "quiz"
                    ? t(
                        `${tpl.questions.length} questions`,
                        `${tpl.questions.length} questions`,
                      )
                    : t(
                        `${tpl.tasks.length} défis · ${tpl.durationMinutes} min`,
                        `${tpl.tasks.length} challenges · ${tpl.durationMinutes} min`,
                      ),
                  mediaLabel(tpl.kind, visual(tpl)),
                ]}
                preview={
                  tpl.kind === "quiz"
                    ? tpl.questions.slice(0, 2).map((q) => q.text[locale])
                    : tpl.tasks.slice(0, 2).map((task) => task.title[locale])
                }
                url={templateUrl(tpl)}
                onPreview={() => previewBuiltIn(tpl)}
              />
            ))}
          </div>
        </section>
      )}
      <TemplatePreview view={view} onClose={() => setView(undefined)} />
      <SaveTemplateDialog
        draft={editing}
        onClose={() => setEditing(undefined)}
        onSaved={(tpl) => {
          setEditing(undefined);
          notice({
            tone: "success",
            text: t(
              `Modèle « ${tpl.title} » enregistré.`,
              `Template “${tpl.title}” saved.`,
            ),
          });
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={t(
          `Supprimer le modèle « ${removing?.title ?? ""} » ?`,
          `Delete the template “${removing?.title ?? ""}”?`,
        )}
        confirm={t("Supprimer", "Delete")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          await deleteTemplate(removing.id);
          setRemoving(undefined);
        }}
        onClose={() => setRemoving(undefined)}
      >
        <p>
          {t(
            "Les activités déjà créées à partir de ce modèle restent intactes. Le modèle ne pourra pas être récupéré.",
            "Activities already created from this template stay as they are. The template cannot be recovered.",
          )}
        </p>
      </ConfirmDialog>
    </Shell>
  );
}

function TemplateCard({
  id,
  selected,
  cover,
  title,
  summary,
  meta,
  preview,
  url,
  onPreview,
  menu,
}: {
  id: string;
  selected?: boolean;
  cover: ReactNode;
  title: string;
  summary: string;
  meta: string[];
  preview: string[];
  url: string;
  onPreview: () => void;
  menu?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <article className="org-template" id={id} data-selected={selected}>
      <div className="org-template-cover" aria-hidden="true">
        {cover}
      </div>
      <h3>{title}</h3>
      {summary && <p>{summary}</p>}
      <div className="org-template-meta">
        {meta.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      {preview.length > 0 && (
        <ul className="org-template-preview">
          {preview.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}
      <div className="org-template-actions" data-menu={Boolean(menu)}>
        <button
          type="button"
          className="button secondary"
          aria-label={t(`Aperçu de ${title}`, `Preview ${title}`)}
          onClick={onPreview}
        >
          <Eye size={17} aria-hidden="true" />
          {t("Aperçu", "Preview")}
        </button>
        <Link className="button" to={url}>
          {t("Utiliser", "Use")}
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
        {menu}
      </div>
    </article>
  );
}

/** The whole content of a template, read before it becomes an activity. */
function TemplatePreview({
  view,
  onClose,
}: {
  view?: PreviewView;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const open = Boolean(view);
  useFoldSound(open);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="org-dialog org-template-view"
      aria-labelledby="template-view-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      {view && (
        <div className="org-dialog-body">
          <header className="org-dialog-head">
            <div>
              <h2 id="template-view-title">{view.title}</h2>
              {view.summary && <p>{view.summary}</p>}
            </div>
            <button
              type="button"
              className="org-icon-button"
              aria-label={t("Fermer", "Close")}
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </header>
          {view.error !== undefined ? (
            <ErrorNotice error={view.error} />
          ) : !view.items ? (
            <p className="org-cover-note" role="status">
              {t("Chargement du contenu…", "Loading the content…")}
            </p>
          ) : (
            <ol className="org-template-items">
              {view.items.map((item, index) => (
                <li key={index}>
                  <div className="org-template-item-text">
                    <strong>{item.title}</strong>
                    {item.detail && <p>{item.detail}</p>}
                    {item.choices && (
                      <ul>
                        {item.choices.map((choice, c) => (
                          <li key={c} data-correct={choice.correct}>
                            {choice.correct && (
                              <Check size={14} aria-hidden="true" />
                            )}
                            {choice.text}
                            {choice.correct && (
                              <span className="visually-hidden">
                                {t(" (bonne réponse)", " (correct answer)")}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {item.note && <small>{item.note}</small>}
                  </div>
                  {item.svg && (
                    <span
                      className="org-template-item-picture"
                      aria-hidden="true"
                      dangerouslySetInnerHTML={{ __html: item.svg }}
                    />
                  )}
                  {item.image && (
                    <span className="org-template-item-picture">
                      <CoverImage cover={item.image} />
                    </span>
                  )}
                  {item.points !== undefined && (
                    <span className="org-template-points">
                      {t(`${item.points} pts`, `${item.points} pts`)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          <footer className="org-dialog-actions">
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
            >
              {t("Fermer", "Close")}
            </button>
            <Link className="button" to={view.url}>
              {t("Utiliser ce modèle", "Use this template")}
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </footer>
        </div>
      )}
    </dialog>
  );
}
