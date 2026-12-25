import { useRef, useState } from "react";
import {
  IMAGE_BANK_SOURCE_NAMES,
  defaultImageBankSources,
  imageBankSourceLimit,
  type ImageBankProvider,
  type ImageBankResults,
} from "../../../shared/image-bank.ts";
import type { QuizMedia } from "../../../shared/quiz-access.ts";
import { ApiError, appConfig } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import {
  createQuizAccessCommands,
  searchImageBank,
} from "../../lib/quiz-editor-client.ts";
import { Button, Field } from "../../ui/components.tsx";
import { QuizError } from "./Feedback.tsx";

/**
 * Search of the image bank, in the media library. The thumbnails come from
 * Joumble, and the chosen image is copied into the workspace before use.
 */
export function ImageSearch({
  workspaceId,
  disabled,
  onPick,
}: {
  workspaceId: string;
  disabled: boolean;
  onPick: (image: QuizMedia, description: string, credit: string) => void;
}) {
  const { t, locale } = useLocale();
  const offered = appConfig()?.imageBank ?? [];
  const limit = imageBankSourceLimit(offered.length);
  const [sources, setSources] = useState<ImageBankProvider[]>(() =>
    rememberedSources(offered, limit),
  );
  const toggle = (source: ImageBankProvider) =>
    setSources((current) => {
      const next = current.includes(source)
        ? current.filter((s) => s !== source)
        : // Past the limit, the source chosen first gives way.
          [...current, source].slice(-limit);
      if (next.length) localStorage.setItem(SOURCES_KEY, next.join(","));
      return next.length ? next : current;
    });
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ImageBankResults>();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string>();
  const [importing, setImporting] = useState<string>();
  const [importError, setImportError] = useState<unknown>();
  const commands = useRef(createQuizAccessCommands());
  const search = async (page: number) => {
    const words = query.trim();
    if (!words) return;
    setSearching(true);
    setSearchError(undefined);
    try {
      const next = await searchImageBank(
        workspaceId,
        words,
        page,
        locale,
        sources,
      );
      setResults((previous) =>
        page > 1 && previous
          ? { ...next, hits: [...previous.hits, ...next.hits] }
          : next,
      );
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      setSearchError(
        code === "source_busy"
          ? t(
              "Cette source reçoit trop de demandes pour le moment. Choisissez-en une autre ou réessayez plus tard.",
              "This source is receiving too many requests right now. Pick another one or try again later.",
            )
          : code === "rate_limited"
            ? t(
                "Beaucoup de recherches d’un coup. Réessayez dans quelques secondes.",
                "Many searches at once. Try again in a few seconds.",
              )
            : t(
                "La recherche d’images ne répond pas pour le moment. Réessayez, ou importez un fichier.",
                "Image search is not responding right now. Try again, or upload a file.",
              ),
      );
    } finally {
      setSearching(false);
    }
  };
  const use = async (id: string, description: string, credit: string) => {
    setImporting(id);
    setImportError(undefined);
    try {
      const image = await commands.current<QuizMedia>("/image-bank/import", {
        workspaceId,
        imageId: id,
      });
      onPick(image, description, credit);
    } catch (error) {
      setImportError(error);
    } finally {
      setImporting(undefined);
    }
  };
  const busy = disabled || searching || Boolean(importing);
  return (
    <section className="quiz-image-search">
      <form
        className="quiz-image-search-form"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search(1);
        }}
      >
        <Field
          label={t("Chercher une image", "Search for an image")}
          type="search"
          maxLength={100}
          value={query}
          placeholder={t("Exemple : baobab", "Example: baobab")}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button
          type="submit"
          className="secondary"
          disabled={busy || !query.trim()}
        >
          {searching ? t("Recherche…", "Searching…") : t("Chercher", "Search")}
        </Button>
      </form>
      {offered.length > 1 && (
        <div
          className="quiz-image-sources"
          role="group"
          aria-label={t("Sources de la recherche", "Search sources")}
        >
          {offered.map((source) => (
            <button
              key={source}
              type="button"
              aria-pressed={sources.includes(source)}
              disabled={busy}
              onClick={() => toggle(source)}
            >
              {IMAGE_BANK_SOURCE_NAMES[source]}
            </button>
          ))}
          <span className="help">
            {limit > 1
              ? t("Deux sources au plus à la fois.", "Two sources at most.")
              : t("Une source à la fois.", "One source at a time.")}
          </span>
        </div>
      )}
      {searchError && (
        <p className="notice error" role="alert">
          {searchError}
        </p>
      )}
      {Boolean(importError) && <QuizError error={importError} />}
      {results?.unavailable?.length ? (
        <p className="help" role="status">
          {t(
            `${results.unavailable.map((s) => IMAGE_BANK_SOURCE_NAMES[s]).join(", ")} n’a pas répondu : résultats des autres sources seulement.`,
            `${results.unavailable.map((s) => IMAGE_BANK_SOURCE_NAMES[s]).join(", ")} did not answer: results from the other sources only.`,
          )}
        </p>
      ) : null}
      {results && results.hits.length === 0 && (
        <p role="status">
          {t(
            "Aucune image ne correspond. Essayez un autre mot.",
            "No image matches. Try another word.",
          )}
        </p>
      )}
      {results && results.hits.length > 0 && (
        <ul className="quiz-image-results">
          {results.hits.map((hit) => (
            <li key={hit.id}>
              <img src={hit.thumbnail} alt={hit.description} />
              <p className="quiz-image-credit" title={hit.credit}>
                {hit.credit}
              </p>
              <Button
                className="secondary"
                disabled={busy}
                aria-label={`${t("Utiliser", "Use")} : ${hit.description}`}
                onClick={() => void use(hit.id, hit.description, hit.credit)}
              >
                {importing === hit.id
                  ? t("Ajout…", "Adding…")
                  : t("Utiliser", "Use")}
              </Button>
              {hit.source !== "demo" && (
                <a href={hit.pageUrl} target="_blank" rel="noreferrer">
                  {t("Voir la source", "View source")}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {results?.hasMore && (
        <Button
          className="secondary"
          disabled={busy}
          onClick={() => void search(results.page + 1)}
        >
          {t("Plus de résultats", "More results")}
        </Button>
      )}
      <p className="help">
        {offered.includes("demo")
          ? t(
              "Démonstration locale : quelques illustrations de Joumble, sans recherche en ligne.",
              "Local demonstration: a few Joumble illustrations, no online search.",
            )
          : t(
              "Légende (auteur, site, licence) affichée à la correction. Vérifiez la licence avant un usage public.",
              "Caption (author, site, licence) shown at the correction. Check the licence before public use.",
            )}
      </p>
    </section>
  );
}

// Renamed when the default became Wikimedia with Openverse: an older choice is
// dropped once, so everyone starts from the new default.
const SOURCES_KEY = "joumble.imageSources.v2";
/** The sources chosen last time, still offered and within the limit. */
function rememberedSources(
  offered: ImageBankProvider[],
  limit: number,
): ImageBankProvider[] {
  let saved: string[] = [];
  try {
    saved = (localStorage.getItem(SOURCES_KEY) ?? "").split(",");
  } catch {
    saved = [];
  }
  const kept = offered.filter((s) => saved.includes(s)).slice(0, limit);
  return kept.length ? kept : defaultImageBankSources(offered);
}
