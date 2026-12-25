import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, X } from "lucide-react";
import type { QuizMediaRef } from "../../../shared/quiz.ts";
import type { QuizMedia } from "../../../shared/quiz-access.ts";
import { quizMediaBlob } from "../../lib/quiz-client.ts";
import {
  createQuizAccessCommands,
  listQuizMedia,
  quizImagePayload,
} from "../../lib/quiz-editor-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Field, Select } from "../../ui/components.tsx";
import { createOperationScope } from "../organizer-flow/operation.ts";
import { moveItem, replaceMediaVersion } from "./model.ts";
import { QuizError } from "./Feedback.tsx";
import { ImageSearch } from "./ImageSearch.tsx";
import { appConfig } from "../../lib/client.ts";
export function PrivateImage({ media }: { media: QuizMediaRef }) {
  const { t } = useLocale();
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    setUrl(undefined);
    setFailed(false);
    void quizMediaBlob(media)
      .then((blob) => {
        if (active) {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media.id, media.version, attempt]);
  return (
    <figure
      className={`quiz-media-preview quiz-image quiz-image-${media.fit === "cover" ? "cover" : "contain"}`}
    >
      {url && !failed ? (
        <img src={url} alt={media.alt} onError={() => setFailed(true)} />
      ) : !failed ? (
        <p role="status">{t("Chargement de l’image…", "Loading image…")}</p>
      ) : null}
      {failed && (
        <p role="status">
          {t("Image indisponible.", "Image unavailable.")}{" "}
          <Button
            className="secondary"
            onClick={() => setAttempt((a) => a + 1)}
          >
            {t("Réessayer", "Try again")}
          </Button>
        </p>
      )}
      {media.credit && (
        <figcaption className="quiz-image-credit">{media.credit}</figcaption>
      )}
    </figure>
  );
}
export function MediaField({
  label,
  hideLabel,
  workspaceId,
  value,
  onChange,
  openRequest,
}: {
  label: string;
  /** The section title already names the field. */
  hideLabel?: boolean;
  workspaceId: string;
  value: QuizMediaRef[];
  onChange: (value: QuizMediaRef[]) => void;
  /** A new value opens the picker on its first tab, from the stage. */
  openRequest?: number;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [media, setMedia] = useState<QuizMedia[]>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [replacement, setReplacement] = useState<{
    id: string;
    index: number;
  }>();
  type Tab = "upload" | "search" | "library";
  const [tab, setTab] = useState<Tab>(
    appConfig()?.imageBank?.length ? "search" : "library",
  );
  const [over, setOver] = useState(false);
  const pickerId = useId();
  const scope = useRef(createOperationScope());
  const commands = useRef(createQuizAccessCommands());
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    setMedia(undefined);
    setError(undefined);
    return () => current.dispose();
  }, [workspaceId]);
  const load = () =>
    scope.current.run(
      async () => {
        setBusy(true);
        setError(undefined);
        return listQuizMedia(workspaceId);
      },
      {
        success: (result) => setMedia(result.media),
        error: setError,
        settled: () => setBusy(false),
      },
    );
  const attach = (image: QuizMedia, alt = "", credit?: string) => {
    const { value: current, onChange: change } = latest.current;
    if (!replacement && current.length >= 8) return;
    const ref: QuizMediaRef = {
      id: image.id,
      version: image.version,
      alt,
      ...(credit ? { credit } : {}),
    };
    if (replacement) {
      // A new version of the same image keeps its description; another
      // image takes the place and the framing, with a description to write.
      change(
        current.map((m, index) =>
          index !== replacement.index || m.id !== replacement.id
            ? m
            : image.id === m.id
              ? replaceMediaVersion(m, ref)
              : { ...ref, ...(m.fit ? { fit: m.fit } : {}) },
        ),
      );
    } else change([...current, ref]);
    close();
  };
  const close = () => {
    setOpen(false);
    setReplacement(undefined);
    setError(undefined);
  };
  /** A chosen file is uploaded at once: choosing it was the decision. */
  const pickFile = (file: File | undefined) => {
    if (!file || busy) return;
    void scope.current.run(
      async () => {
        setBusy(true);
        setError(undefined);
        return commands.current<QuizMedia>(
          "/media/import",
          await quizImagePayload(file, workspaceId, replacement?.id),
        );
      },
      {
        success: (image) => {
          attach(image);
          setMedia(undefined);
          if (input.current) input.current.value = "";
        },
        error: setError,
        settled: () => setBusy(false),
      },
    );
  };
  // Upload comes last: the stage frame already opens the file picker.
  // Replacing usually means an image already kept: the library comes first.
  const search: [Tab, string][] = appConfig()?.imageBank?.length
    ? [["search", t("Rechercher", "Search")]]
    : [];
  const library: [Tab, string] = ["library", t("Médiathèque", "Library")];
  const tabs: [Tab, string][] = [
    ...(replacement ? [library, ...search] : [...search, library]),
    ["upload", t("Importer", "Upload")],
  ];
  const chooseTab = (next: Tab) => {
    setTab(next);
    setError(undefined);
    if (next === "library" && !media) void load();
  };
  const firstTab: Tab = appConfig()?.imageBank?.length ? "search" : "library";
  const dialog = useRef<HTMLDialogElement>(null);
  const seenRequest = useRef(openRequest);
  useEffect(() => {
    if (openRequest === seenRequest.current) return;
    seenRequest.current = openRequest;
    if (latest.current.value.length >= 8) return;
    setReplacement(undefined);
    setOpen(true);
    chooseTab(firstTab);
    // Only a new request opens the picker, whatever else changed.
  }, [openRequest]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      node.showModal();
      node
        .querySelector<HTMLElement>("[role=tab][aria-selected=true]")
        ?.focus();
    }
    if (!open && node.open) node.close();
  }, [open]);
  const startPicking = (target?: { id: string; index: number }) => {
    setReplacement(target);
    chooseTab(target ? "library" : firstTab);
    setOpen(true);
  };
  return (
    <div className="quiz-media-field">
      {!hideLabel && <strong>{label}</strong>}
      {value.length > 0 && (
        <ol className="quiz-media-list">
          {value.map((m, i) => (
            <li key={`${m.id}:${m.version}:${i}`}>
              <PrivateImage media={m} />
              <Field
                label={t(
                  "Alternative textuelle (décrire l’information utile)",
                  "Alternative text (describe useful information)",
                )}
                hint={t(
                  "Lue sur les téléphones pendant la question : sans la réponse.",
                  "Read on phones during the question: leave the answer out.",
                )}
                value={m.alt}
                maxLength={500}
                onChange={(e) =>
                  onChange(
                    value.map((x, j) =>
                      i === j ? { ...x, alt: e.target.value } : x,
                    ),
                  )
                }
              />
              <label className="field">
                <span>{t("Affichage de cette image", "Image framing")}</span>
                <Select
                  value={m.fit ?? "contain"}
                  onChange={(e) =>
                    onChange(
                      value.map((x, j) =>
                        i === j
                          ? { ...x, fit: e.target.value as "contain" | "cover" }
                          : x,
                      ),
                    )
                  }
                >
                  <option value="contain">
                    {t("Montrer l’image entière", "Show full image")}
                  </option>
                  <option value="cover">
                    {t("Recadrage centré (16:9)", "Centered crop (16:9)")}
                  </option>
                </Select>
              </label>
              <div className="quiz-actions">
                {value.length > 1 && (
                  <>
                    <Button
                      className="secondary icon-button"
                      disabled={i === 0 || busy}
                      aria-label={t("Monter l’image", "Move image up")}
                      onClick={() => onChange(moveItem(value, i, -1))}
                    >
                      ↑
                    </Button>
                    <Button
                      className="secondary icon-button"
                      disabled={i === value.length - 1 || busy}
                      aria-label={t("Descendre l’image", "Move image down")}
                      onClick={() => onChange(moveItem(value, i, 1))}
                    >
                      ↓
                    </Button>
                  </>
                )}
                <Button
                  className="secondary"
                  disabled={busy}
                  onClick={() => startPicking({ id: m.id, index: i })}
                >
                  {t("Remplacer", "Replace")}
                </Button>
                <Button
                  className="secondary"
                  disabled={busy}
                  onClick={() => onChange(value.filter((_, j) => i !== j))}
                >
                  {t("Retirer", "Remove")}
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {value.length < 8 && (
        <Button
          className="secondary"
          disabled={!workspaceId || busy}
          aria-haspopup="dialog"
          onClick={() => startPicking()}
        >
          <ImagePlus size={16} aria-hidden="true" />
          {value.length
            ? t("Ajouter une autre image", "Add another image")
            : t("Ajouter une image", "Add an image")}
        </Button>
      )}
      {/* Out of the folded sections, where a closed <details> would hide it. */}
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="quiz-media-dialog"
            aria-labelledby={`${pickerId}-title`}
            onClose={close}
            onCancel={(event) => busy && event.preventDefault()}
            onClick={(event) => {
              if (event.target === dialog.current && !busy) close();
            }}
          >
            <div className="quiz-media-dialog-head">
              <div>
                <h2 id={`${pickerId}-title`}>
                  {replacement
                    ? t("Remplacer l’image", "Replace the image")
                    : t("Ajouter une image", "Add an image")}
                </h2>
                <p>{label}</p>
              </div>
              <Button
                className="text-button icon-button"
                aria-label={t("Fermer", "Close")}
                disabled={busy}
                onClick={close}
              >
                <X size={20} aria-hidden="true" />
              </Button>
            </div>
            <div className="quiz-media-picker">
              <div
                className="quiz-media-tabs"
                role="tablist"
                aria-label={t("Origine de l’image", "Image source")}
                onKeyDown={(e) => {
                  const order = tabs.map(([id]) => id);
                  const at = order.indexOf(tab);
                  const next =
                    e.key === "ArrowRight"
                      ? order[(at + 1) % order.length]
                      : e.key === "ArrowLeft"
                        ? order[(at + order.length - 1) % order.length]
                        : undefined;
                  if (!next) return;
                  e.preventDefault();
                  chooseTab(next);
                  document.getElementById(`${pickerId}-${next}`)?.focus();
                }}
              >
                {tabs.map(([id, name]) => (
                  <button
                    key={id}
                    id={`${pickerId}-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    aria-controls={`${pickerId}-panel`}
                    tabIndex={tab === id ? 0 : -1}
                    onClick={() => chooseTab(id)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div
                id={`${pickerId}-panel`}
                role="tabpanel"
                aria-labelledby={`${pickerId}-${tab}`}
                className="quiz-media-tabpanel"
              >
                {tab === "upload" && (
                  <>
                    {replacement && (
                      <p className="notice">
                        {t(
                          "Le fichier créera une nouvelle version ; les anciennes parties gardent leur image.",
                          "The file will create a new version; existing games keep their image.",
                        )}
                      </p>
                    )}
                    <label
                      className="quiz-media-drop"
                      data-over={over || undefined}
                      onDragOver={(e) => {
                        if (!e.dataTransfer.types.includes("Files")) return;
                        e.preventDefault();
                        setOver(true);
                      }}
                      onDragLeave={() => setOver(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setOver(false);
                        pickFile(e.dataTransfer.files[0]);
                      }}
                    >
                      <ImagePlus size={24} aria-hidden="true" />
                      <span>
                        {busy
                          ? t("Import…", "Uploading…")
                          : replacement
                            ? t(
                                "Choisir la nouvelle version",
                                "Choose the new version",
                              )
                            : t(
                                "Choisir un fichier ou le déposer ici",
                                "Choose a file or drop it here",
                              )}
                      </span>
                      <input
                        ref={input}
                        className="editor-sr"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={busy}
                        onChange={(e) => pickFile(e.target.files?.[0])}
                      />
                    </label>
                    <p className="help">
                      {t(
                        "PNG, JPEG ou WebP · allégées automatiquement",
                        "PNG, JPEG or WebP · lightened automatically",
                      )}
                    </p>
                  </>
                )}
                {tab === "search" && (
                  <ImageSearch
                    workspaceId={workspaceId}
                    disabled={busy || (value.length >= 8 && !replacement)}
                    onPick={(image, _description, credit) => {
                      // The source title often names the subject: the
                      // alternative text, sent to phones, is left to the author.
                      attach(image, "", credit);
                      setMedia(undefined);
                    }}
                  />
                )}
                {tab === "library" && (
                  <>
                    {busy && !media && (
                      <p role="status">
                        {t(
                          "Chargement de la médiathèque…",
                          "Loading the library…",
                        )}
                      </p>
                    )}
                    {media && media.length === 0 && (
                      <p>
                        {t(
                          "Aucune image dans cet espace pour l’instant. Celles que vous importez ou choisissez dans la recherche y sont gardées.",
                          "No images in this workspace yet. Those you upload or pick from search are kept here.",
                        )}
                      </p>
                    )}
                    <div className="quiz-media-gallery">
                      {media?.map((m) => (
                        <article key={`${m.id}:${m.version}`}>
                          <PrivateImage
                            media={{
                              id: m.id,
                              version: m.version,
                              alt: m.name,
                            }}
                          />
                          <p>{m.name}</p>
                          <Button
                            className="secondary"
                            disabled={
                              busy || (value.length >= 8 && !replacement)
                            }
                            onClick={() => attach(m)}
                          >
                            {t("Utiliser", "Use")}
                          </Button>
                        </article>
                      ))}
                    </div>
                  </>
                )}
                {Boolean(error) && <QuizError error={error} />}
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </div>
  );
}

/** Uploads one image file into the workspace, as the library's own import does. */
export function useImageUpload(workspaceId: string) {
  const commands = useRef(createQuizAccessCommands());
  return async (file: File) =>
    commands.current<QuizMedia>(
      "/media/import",
      await quizImagePayload(file, workspaceId),
    );
}

/**
 * The empty image frame on the stage: a click opens the computer's file
 * picker, and a file can be dropped on it. Searching and the library stay in
 * the settings column.
 */
export function ImageDropZone({
  workspaceId,
  label,
  onAdd,
  onMore,
}: {
  workspaceId: string;
  label: string;
  onAdd: (image: QuizMedia) => void;
  onMore: () => void;
}) {
  const { t } = useLocale();
  const upload = useImageUpload(workspaceId);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const send = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      onAdd(await upload(file));
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="quiz-stage-drop">
      <button
        type="button"
        className="quiz-stage-media quiz-stage-media-empty"
        data-over={over || undefined}
        disabled={!workspaceId || busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void send(e.dataTransfer.files[0]);
        }}
      >
        <ImagePlus size={32} aria-hidden="true" />
        <span>
          {busy ? t("Import de l’image…", "Uploading image…") : label}
        </span>
        <small>
          {t(
            "Cliquez pour choisir un fichier, ou déposez-le ici",
            "Click to choose a file, or drop it here",
          )}
        </small>
        <small className="quiz-stage-formats">
          {t(
            "PNG, JPEG ou WebP · allégées automatiquement",
            "PNG, JPEG or WebP · lightened automatically",
          )}
        </small>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => void send(e.target.files?.[0])}
      />
      <Button className="quiz-stage-more text-button" onClick={onMore}>
        {t(
          "Chercher une image ou choisir dans la médiathèque",
          "Search for an image or pick from the media library",
        )}
      </Button>
      {Boolean(error) && <QuizError error={error} />}
    </div>
  );
}
