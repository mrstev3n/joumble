import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { X } from "lucide-react";
import type { QuizMedia } from "../../../shared/quiz-access.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { quizMediaBlob } from "../../lib/quiz-client.ts";
import { listQuizMedia, listQuizSpaces } from "../../lib/quiz-editor-client.ts";
import { useFoldSound } from "../../lib/sound.ts";
import { Button, ErrorNotice, Field, Select } from "../../ui/components.tsx";
import { TemplateArt, templateMotifs } from "./TemplateArt.tsx";
import {
  saveTemplate,
  type SavedTemplate,
  type TemplateCoverImage,
  type TemplateDraft,
} from "./saved-templates.ts";
import { templateThemes, type TemplateMotif } from "./template-types.ts";

const motifLabels: Record<TemplateMotif, [string, string]> = {
  book: ["Livre", "Book"],
  camera: ["Appareil photo", "Camera"],
  speech: ["Bulle de parole", "Speech bubble"],
  magnifier: ["Loupe", "Magnifier"],
  lock: ["Cadenas", "Padlock"],
  globe: ["Globe", "Globe"],
  pyramid: ["Pyramide", "Pyramid"],
  flask: ["Fiole", "Flask"],
  leaf: ["Feuille", "Leaf"],
  ball: ["Ballon", "Ball"],
  music: ["Note de musique", "Musical note"],
  pen: ["Stylo", "Pen"],
  heart: ["Cœur", "Heart"],
  people: ["Personnes", "People"],
  badge: ["Badge", "Badge"],
  checklist: ["Liste à cocher", "Checklist"],
  paw: ["Empreinte de patte", "Paw print"],
};

/** A library image shown as a cover, read through the organizer's access. */
export function CoverImage({ cover }: { cover: TemplateCoverImage }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    setUrl(undefined);
    quizMediaBlob(cover)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [cover.id, cover.version]);
  return url ? (
    <img className="org-template-photo" src={url} alt="" />
  ) : (
    <span className="org-template-photo" />
  );
}

/** The cover of a saved template: its library image, or its drawing. */
export function SavedCover({ tpl }: { tpl: SavedTemplate | TemplateDraft }) {
  return tpl.cover ? (
    <CoverImage cover={tpl.cover} />
  ) : (
    <TemplateArt motif={tpl.motif} theme={tpl.theme} />
  );
}

/**
 * Names a template made from an activity and gives it a cover: one of the
 * catalogue's drawings, or an image of the space's library.
 */
export function SaveTemplateDialog({
  draft,
  onClose,
  onSaved,
}: {
  draft?: TemplateDraft;
  onClose: () => void;
  onSaved: (saved: SavedTemplate) => void;
}) {
  const { t, locale } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const formId = useId();
  const open = Boolean(draft);
  const [value, setValue] = useState<TemplateDraft>();
  const [source, setSource] = useState<"drawing" | "image">("drawing");
  const [media, setMedia] = useState<QuizMedia[]>();
  const [mediaFailed, setMediaFailed] = useState(false);
  const [workspaceId, setWorkspaceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useFoldSound(open);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
    if (draft) {
      setValue(draft);
      setSource(draft.cover ? "image" : "drawing");
      setError(undefined);
      setMedia(undefined);
      setMediaFailed(false);
      setWorkspaceId(
        draft.cover?.workspaceId ??
          ("workspaceId" in draft.payload ? draft.payload.workspaceId : ""),
      );
    }
  }, [open, draft]);
  // The images come from the quiz's space, or else the first one the organizer prepares in.
  useEffect(() => {
    if (!open || source !== "image" || media) return;
    let active = true;
    (async () => {
      const space =
        workspaceId ||
        (await listQuizSpaces()).find((s) => s.permissions.prepare)?.id ||
        "";
      if (!space) return [];
      if (active) setWorkspaceId(space);
      return (await listQuizMedia(space)).media;
    })()
      .then((list) => active && setMedia(list))
      .catch(() => active && setMediaFailed(true));
    return () => {
      active = false;
    };
  }, [open, source, media, workspaceId]);
  const update = (patch: Partial<TemplateDraft>) =>
    setValue((current) => current && { ...current, ...patch });
  const submit = async () => {
    if (!value || busy || !value.title.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const saved = await saveTemplate({
        ...value,
        cover: source === "image" ? value.cover : null,
      });
      onSaved(saved);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  const editing = Boolean(draft?.id);
  return (
    <dialog
      ref={dialog}
      className="org-dialog org-save-template"
      aria-labelledby={formId + "-title"}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      {value && (
        <form
          className="org-dialog-body"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <header className="org-dialog-head">
            <div>
              <h2 id={formId + "-title"}>
                {editing
                  ? t("Modifier le modèle", "Edit the template")
                  : t("Enregistrer comme modèle", "Save as a template")}
              </h2>
              <p>
                {t(
                  "Le modèle garde le contenu de l’activité tel qu’il est maintenant. L’utiliser crée une nouvelle activité.",
                  "The template keeps the activity’s content as it is now. Using it creates a new activity.",
                )}
              </p>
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
          <div className="org-save-template-grid">
            <div className="org-save-template-fields">
              <Field
                label={t("Nom du modèle", "Template name")}
                value={value.title}
                maxLength={120}
                required
                onChange={(event) => update({ title: event.target.value })}
              />
              <div className="field">
                <label htmlFor={formId + "-summary"}>
                  {t("Description courte", "Short description")}
                </label>
                <textarea
                  id={formId + "-summary"}
                  value={value.summary}
                  maxLength={300}
                  rows={3}
                  onChange={(event) => update({ summary: event.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor={formId + "-theme"}>{t("Thème", "Theme")}</label>
                <Select
                  id={formId + "-theme"}
                  value={value.theme}
                  onChange={(event) =>
                    update({
                      theme: event.target.value as TemplateDraft["theme"],
                    })
                  }
                >
                  {templateThemes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label[locale]}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="org-save-template-cover" aria-hidden="true">
              <SavedCover
                tpl={{
                  ...value,
                  cover: source === "image" ? value.cover : null,
                }}
              />
            </div>
          </div>
          <fieldset className="org-save-template-picker">
            <legend>{t("Couverture", "Cover")}</legend>
            <div
              className="org-tabs"
              role="group"
              aria-label={t("Type de couverture", "Cover type")}
            >
              <button
                type="button"
                aria-pressed={source === "drawing"}
                onClick={() => setSource("drawing")}
              >
                {t("Dessin", "Drawing")}
              </button>
              <button
                type="button"
                aria-pressed={source === "image"}
                onClick={() => setSource("image")}
              >
                {t("Image de la médiathèque", "Library image")}
              </button>
            </div>
            {source === "drawing" ? (
              <div className="org-cover-choices">
                {templateMotifs.map((motif) => (
                  <label key={motif} className="org-cover-choice">
                    <input
                      type="radio"
                      name={formId + "-motif"}
                      value={motif}
                      checked={value.motif === motif}
                      onChange={() => update({ motif })}
                    />
                    <span className="visually-hidden">
                      {t(...motifLabels[motif])}
                    </span>
                    <TemplateArt motif={motif} theme={value.theme} />
                  </label>
                ))}
              </div>
            ) : mediaFailed ? (
              <p className="org-cover-note">
                {t(
                  "Les images de la médiathèque n’ont pas pu être chargées.",
                  "The library images could not be loaded.",
                )}
              </p>
            ) : !media ? (
              <p className="org-cover-note">
                {t("Chargement des images…", "Loading images…")}
              </p>
            ) : media.length === 0 ? (
              <p className="org-cover-note">
                {t(
                  "La médiathèque est vide. Ajoutez-y des images, puis revenez choisir la couverture.",
                  "The library is empty. Add images to it, then come back to pick the cover.",
                )}{" "}
                <Link to="/app/mediatheque">
                  {t("Ouvrir la médiathèque", "Open the library")}
                </Link>
              </p>
            ) : (
              <div className="org-cover-choices">
                {media.map((item) => (
                  <label key={item.id} className="org-cover-choice">
                    <input
                      type="radio"
                      name={formId + "-image"}
                      checked={value.cover?.id === item.id}
                      onChange={() =>
                        update({
                          cover: {
                            workspaceId: item.workspaceId,
                            id: item.id,
                            version: item.version,
                          },
                        })
                      }
                    />
                    <span className="visually-hidden">{item.name}</span>
                    <CoverImage cover={item} />
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          {error !== undefined && <ErrorNotice error={error} />}
          <footer className="org-dialog-actions">
            <Button className="secondary" onClick={onClose}>
              {t("Annuler", "Cancel")}
            </Button>
            <button
              type="submit"
              className="button"
              disabled={
                busy ||
                !value.title.trim() ||
                (source === "image" && !value.cover)
              }
            >
              {busy
                ? t("Enregistrement…", "Saving…")
                : editing
                  ? t("Enregistrer", "Save")
                  : t("Enregistrer le modèle", "Save the template")}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
