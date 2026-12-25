import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import type { QuizMedia, QuizSpace } from "../../../shared/quiz-access.ts";
import { appConfig } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import {
  createQuizAccessCommands,
  listQuizMedia,
  listQuizSpaces,
  quizImagePayload,
} from "../../lib/quiz-editor-client.ts";
import { ErrorNotice, Select } from "../../ui/components.tsx";
import { ImageSearch } from "../quiz-editor/ImageSearch.tsx";
import { PrivateImage } from "../quiz-editor/Media.tsx";
import { Shell } from "./Shell.tsx";
import { PageHead } from "./ui.tsx";
import "../quiz-editor/editor.css";
import "../quiz-play/quiz-theme.css";

/**
 * The images of a workspace, gathered before or while writing a quiz: files
 * from the computer and images found by search. Every quiz of the workspace
 * can then use them from its own library tab.
 */
export default function MediaLibrary() {
  const { t } = useLocale();
  const [spaces, setSpaces] = useState<QuizSpace[]>();
  const [workspaceId, setWorkspaceId] = useState("");
  const [media, setMedia] = useState<QuizMedia[]>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [added, setAdded] = useState(0);
  const commands = useRef(createQuizAccessCommands());
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    listQuizSpaces()
      .then((list) => {
        const usable = list.filter((s) => s.permissions.prepare);
        setSpaces(usable);
        setWorkspaceId((id) => id || usable[0]?.id || "");
      })
      .catch(setError);
  }, []);
  useEffect(() => {
    if (!workspaceId) return;
    let active = true;
    setMedia(undefined);
    listQuizMedia(workspaceId)
      .then((result) => active && setMedia(result.media))
      .catch((failure) => active && setError(failure));
    return () => {
      active = false;
    };
  }, [workspaceId, added]);
  const upload = async (files: FileList | null | undefined) => {
    if (!files?.length || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      // One after another: each file is checked and counted in the quota.
      for (const file of Array.from(files).slice(0, 20))
        await commands.current<QuizMedia>(
          "/media/import",
          await quizImagePayload(file, workspaceId),
        );
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
      setAdded((n) => n + 1);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <Shell>
      <PageHead
        title={t("Médiathèque", "Media library")}
        intro={t(
          "Les images de votre espace, à réutiliser dans tous vos quiz. Celles que vous importez ou trouvez par la recherche y sont gardées.",
          "Your workspace's images, ready for any of your quizzes. Those you upload or find by search are kept here.",
        )}
      />
      {spaces && spaces.length > 1 && (
        <label className="field media-library-space">
          <span>{t("Espace", "Workspace")}</span>
          <Select
            value={workspaceId}
            onChange={(e) => setWorkspaceId(e.target.value)}
          >
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      {spaces && spaces.length === 0 && (
        <p className="notice">
          {t(
            "Aucun espace ne vous permet de préparer des quiz pour l’instant.",
            "No workspace lets you prepare quizzes yet.",
          )}
        </p>
      )}
      {Boolean(error) && <ErrorNotice error={error} />}
      {workspaceId && (
        <div className="media-library-add">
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
              void upload(e.dataTransfer.files);
            }}
          >
            <ImagePlus size={24} aria-hidden="true" />
            <span>
              {busy
                ? t("Import…", "Uploading…")
                : t(
                    "Importer des images : choisissez-les ou déposez-les ici",
                    "Upload images: choose them or drop them here",
                  )}
            </span>
            <small>
              {t(
                "PNG, JPEG ou WebP · allégées automatiquement",
                "PNG, JPEG or WebP · lightened automatically",
              )}
            </small>
            <input
              ref={input}
              className="editor-sr"
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={(e) => void upload(e.target.files)}
            />
          </label>
          {Boolean(appConfig()?.imageBank?.length) && (
            <details className="media-library-search">
              <summary>
                {t("Chercher des images en ligne", "Search for images online")}
              </summary>
              <ImageSearch
                workspaceId={workspaceId}
                disabled={busy}
                onPick={() => setAdded((n) => n + 1)}
              />
            </details>
          )}
        </div>
      )}
      {workspaceId && !media && !error && (
        <p role="status">{t("Chargement…", "Loading…")}</p>
      )}
      {media && media.length === 0 && (
        <p>{t("Aucune image pour l’instant.", "No images yet.")}</p>
      )}
      {media && media.length > 0 && (
        <>
          <p className="help">
            {media.length > 1
              ? t(`${media.length} images`, `${media.length} images`)
              : t("1 image", "1 image")}
          </p>
          <div className="quiz-media-gallery media-library-grid">
            {media.map((m) => (
              <article key={`${m.id}:${m.version}`}>
                <PrivateImage
                  media={{ id: m.id, version: m.version, alt: m.name }}
                />
                <p>{m.name}</p>
              </article>
            ))}
          </div>
        </>
      )}
    </Shell>
  );
}
