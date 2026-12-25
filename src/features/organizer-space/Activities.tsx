import { useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Archive,
  BookmarkPlus,
  Copy,
  Pencil,
  Play,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { ErrorNotice, ProductIllustration } from "../../ui/components.tsx";
import { matchesCatalogue } from "../organizer-flow/catalogue.ts";
import { NewActivityButton, Shell } from "./Shell.tsx";
import {
  catalog,
  editUrl,
  gameList,
  refreshOrganizerData,
  useOrganizerData,
  type CatalogItem,
  isLiveKind,
  type GameItem,
  type ItemKind,
} from "./data.ts";
import {
  archive,
  archiveGame,
  canDelete,
  duplicate,
  launch,
  remove,
  removeGame,
  restore,
  restoreGame,
} from "./actions.ts";
import {
  ConfirmDialog,
  IconAction,
  KindIcon,
  ListSkeleton,
  PageHead,
  RowMenu,
  StatusChip,
  useDateFormat,
  useKindLabel,
} from "./ui.tsx";
import { useNotice } from "./Undo.tsx";
import { SortSelect, sortRows, useSortOrder } from "./SortOrder.tsx";
import { SaveTemplateDialog } from "./SaveTemplate.tsx";
import type { TemplateDraft } from "./saved-templates.ts";
import { quizIsQuiz } from "../../../shared/quiz.ts";

/** A template named after the activity, with a drawing as cover to start from. */
function templateDraft(item: CatalogItem): TemplateDraft | undefined {
  if (item.challenge) {
    const a = item.challenge;
    return {
      kind: "challenge",
      title: a.title.slice(0, 120),
      summary: a.description.slice(0, 300),
      theme: "atelier",
      motif: "checklist",
      cover: null,
      payload: { title: a.title, description: a.description, config: a.config },
    };
  }
  // A word cloud or a poll has no template yet.
  if (item.quiz && quizIsQuiz(item.quiz.content)) {
    const content = item.quiz.content;
    return {
      kind: "quiz",
      title: content.title.slice(0, 120),
      summary: content.description.slice(0, 300),
      theme: "culture",
      motif: "book",
      cover: null,
      payload: { workspaceId: item.quiz.workspaceId, content },
    };
  }
}

type Filter = "all" | "live" | "ready" | "draft";
type Pending =
  | { type: "archive" | "delete"; item: CatalogItem }
  | { type: "archive-game" | "delete-game"; game: GameItem };

/** One table for both formats; the archive page reuses it with restore and delete. */
export default function Activities({
  archived = false,
}: {
  archived?: boolean;
}) {
  const { t, locale } = useLocale();
  const [order, setOrder] = useSortOrder("activities");
  const navigate = useNavigate();
  const notice = useNotice();
  const data = useOrganizerData();
  const date = useDateFormat();
  const [filter, setFilter] = useState<Filter>("all");
  const [chosenKind, setKind] = useState<ItemKind | "all">("all");
  const everything = catalog(data);
  const all = everything.filter(
    (item) => (item.status === "archived") === archived,
  );
  // The word cloud and poll filters appear only when this view lists one.
  const kinds: ItemKind[] = [
    "challenge",
    "quiz",
    ...(["wordcloud", "poll"] as const).filter((k) =>
      all.some((item) => item.kind === k),
    ),
  ];
  const kind = kinds.includes(chosenKind as ItemKind) ? chosenKind : "all";
  const [query, setQuery] = useState("");
  // Nothing created yet, as opposed to filters that hide everything.
  const firstUse =
    !archived && !query.trim() && filter === "all" && kind === "all";
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState<Pending>();
  const [asTemplate, setAsTemplate] = useState<TemplateDraft>();
  const counts = {
    all: all.length,
    live: all.filter((i) => i.status === "live").length,
    ready: all.filter((i) => i.status === "ready").length,
    draft: all.filter((i) => i.status === "draft").length,
  };
  const matching = all.filter(
    (item) =>
      (archived || filter === "all" || item.status === filter) &&
      (kind === "all" || item.kind === kind) &&
      matchesCatalogue(
        query,
        item.title || t("Sans nom", "Untitled"),
        item.description,
      ),
  );
  // Archives go by the archiving date; the others by their last change.
  const items = sortRows(
    matching,
    order,
    (item) => (archived ? item.date : (item.edited ?? item.date)),
    locale,
  );
  const games = archived
    ? sortRows(
        gameList(data).filter(
          (g) =>
            g.archived &&
            (kind === "all" || g.kind === kind) &&
            matchesCatalogue(query, g.title, g.code),
        ),
        order,
        (g) => g.date,
        locale,
      )
    : [];
  const loading = !data.loadedAt && data.loading;
  const failure =
    data.errors.challenges ?? data.errors.quiz ?? data.errors.workspace;
  const run = (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    setError(undefined);
    work()
      .catch(setError)
      .finally(() => setBusy(undefined));
  };
  const kindLabel = useKindLabel();
  const sizeLabel = (item: CatalogItem) => {
    const live = item.quiz?.content;
    if (item.kind === "wordcloud") {
      const n =
        live && "cloud" in live ? (live.cloud?.wordsPerParticipant ?? 0) : 0;
      return n
        ? t(
            `${n} ${n > 1 ? "mots" : "mot"} par participant`,
            `${n} ${n === 1 ? "word" : "words"} per participant`,
          )
        : "";
    }
    if (item.kind === "poll") {
      const n = live?.questions[0]?.choices.length ?? 0;
      return n ? t(`${n} réponses`, `${n} answers`) : "";
    }
    return sizeOf(item);
  };
  const sizeOf = (item: CatalogItem) =>
    item.kind === "quiz"
      ? t(
          `${item.size} ${item.size > 1 ? "questions" : "question"}`,
          `${item.size} ${item.size === 1 ? "question" : "questions"}`,
        )
      : t(
          `${item.size} ${item.size > 1 ? "défis" : "défi"}`,
          `${item.size} ${item.size === 1 ? "challenge" : "challenges"}`,
        );
  const kindLine = (item: CatalogItem) =>
    [kindLabel(item.kind), sizeLabel(item)].filter(Boolean).join(" · ");
  const name = (item: CatalogItem) => item.title || t("Sans nom", "Untitled");
  const canLaunch = (item: CatalogItem) =>
    !item.draftId &&
    !isLiveKind(item.kind) &&
    item.status !== "archived" &&
    (item.kind === "challenge" || item.status !== "draft");

  return (
    <Shell>
      <PageHead
        title={
          archived ? t("Archives", "Archives") : t("Activités", "Activities")
        }
        intro={
          archived
            ? t(
                "Les activités et parties archivées sont conservées ici. Vous pouvez les restaurer, ou les supprimer définitivement.",
                "Archived activities and games are kept here. You can restore them, or delete them permanently.",
              )
            : t(
                "Vos défis et vos quiz, avec leurs brouillons. Lancez une partie depuis l’activité prête.",
                "Your challenges and quizzes, with their drafts. Start a game from a ready activity.",
              )
        }
      >
        {!archived && <NewActivityButton />}
      </PageHead>

      <div className="org-toolbar">
        {!archived && (
          <div
            className="org-tabs"
            role="group"
            aria-label={t("Filtrer par état", "Filter by status")}
          >
            {(
              [
                ["all", t("Toutes", "All")],
                ["live", t("En cours", "Live")],
                ["ready", t("Prêtes", "Ready")],
                ["draft", t("Brouillons", "Drafts")],
              ] as [Filter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
                <span>{counts[value]}</span>
              </button>
            ))}
          </div>
        )}
        <div
          className="org-tabs"
          role="group"
          aria-label={t("Filtrer par format", "Filter by format")}
        >
          {(
            [
              ["all", t("Tous formats", "All formats")],
              ...kinds.map((k) => [
                k,
                k === "poll" ? t("Sondages", "Polls") : kindLabel(k),
              ]),
            ] as [ItemKind | "all", string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="org-filter">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("Rechercher dans la liste", "Search the list")}
            placeholder={t("Rechercher par nom", "Search by name")}
          />
        </label>
        <SortSelect order={order} onChange={setOrder} edited={!archived} />
      </div>

      {Boolean(failure) && (
        <ErrorNotice
          error={failure}
          retry={() => void refreshOrganizerData()}
        />
      )}
      {Boolean(error) && <ErrorNotice error={error} />}

      {loading ? (
        <ListSkeleton rows={6} />
      ) : !items.length ? (
        <div className={`org-panel${firstUse ? " org-first-use" : ""}`}>
          {firstUse && <ProductIllustration kind="activities" />}
          <p className="org-empty">
            {query.trim() || filter !== "all" || kind !== "all"
              ? t(
                  "Aucune activité ne correspond à ces filtres.",
                  "No activity matches these filters.",
                )
              : archived
                ? t("Aucune activité archivée.", "No archived activity.")
                : t(
                    "Aucune activité pour l’instant. Créez-en une, ou partez d’un modèle.",
                    "No activity yet. Create one, or start from a template.",
                  )}
          </p>
          {firstUse && (
            <div className="org-page-actions">
              <NewActivityButton />
              <Link className="button secondary" to="/app/modeles">
                {t("Voir les modèles", "See templates")}
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="org-table-wrap">
          <table className="org-table">
            <thead>
              <tr>
                <th scope="col">{t("Activité", "Activity")}</th>
                <th scope="col">{t("État", "Status")}</th>
                <th scope="col">{t("Parties", "Games")}</th>
                <th scope="col">
                  {archived
                    ? t("Archivée le", "Archived on")
                    : t("Mise à jour", "Updated")}
                </th>
                <th scope="col">
                  <span className="sr-only">{t("Actions", "Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.key}>
                  <td>
                    <div className="org-cell-title">
                      <KindIcon kind={item.kind} />
                      <div>
                        {archived ? (
                          <strong>{name(item)}</strong>
                        ) : (
                          <Link to={editUrl(item)}>{name(item)}</Link>
                        )}
                        <small>{kindLine(item)}</small>
                      </div>
                    </div>
                  </td>
                  <td data-label={t("État", "Status")}>
                    <StatusChip status={item.status} />
                  </td>
                  <td data-label={t("Parties", "Games")} className="org-num">
                    <div>
                      {item.games}
                      {item.liveGames > 0 && (
                        <small className="org-cell-note">
                          {t(
                            `dont ${item.liveGames} en cours`,
                            `${item.liveGames} live`,
                          )}
                        </small>
                      )}
                    </div>
                  </td>
                  <td
                    data-label={
                      archived
                        ? t("Archivée le", "Archived on")
                        : t("Mise à jour", "Updated")
                    }
                    className="org-num"
                  >
                    {date(item.date) || "–"}
                  </td>
                  <td>
                    <div className="org-row-actions">
                      {archived ? (
                        <>
                          <IconAction
                            label={t("Restaurer", "Restore")}
                            disabled={busy === item.key}
                            onClick={() =>
                              run(item.key, () =>
                                restore(item).then(() =>
                                  notice({
                                    text: t(
                                      `« ${name(item)} » est restaurée.`,
                                      `“${name(item)}” restored.`,
                                    ),
                                    tone: "success",
                                  }),
                                ),
                              )
                            }
                          >
                            <RotateCcw size={17} />
                          </IconAction>
                          <IconAction
                            label={t("Supprimer", "Delete")}
                            onClick={() => setPending({ type: "delete", item })}
                          >
                            <Trash2 size={17} />
                          </IconAction>
                        </>
                      ) : (
                        <>
                          {canLaunch(item) && (
                            <IconAction
                              primary
                              label={
                                busy === item.key
                                  ? t("Création…", "Creating…")
                                  : item.kind === "quiz"
                                    ? t("Préparer une partie", "Prepare a game")
                                    : t("Créer une partie", "Create a game")
                              }
                              disabled={busy === item.key}
                              onClick={() =>
                                run(item.key, () =>
                                  launch(item).then((to) => navigate(to)),
                                )
                              }
                            >
                              <Play size={17} />
                            </IconAction>
                          )}
                          {(item.draftId || item.challenge || item.quiz) && (
                            <IconAction
                              label={
                                item.draftId
                                  ? t("Reprendre", "Resume")
                                  : t("Modifier", "Edit")
                              }
                              to={editUrl(item)}
                            >
                              <Pencil size={17} />
                            </IconAction>
                          )}
                          <RowMenu
                            label={t(
                              `Autres actions pour ${name(item)}`,
                              `More actions for ${name(item)}`,
                            )}
                          >
                            {(item.challenge || item.quiz) && (
                              <button
                                type="button"
                                className="org-menu-item"
                                onClick={() =>
                                  run(item.key, () =>
                                    duplicate(
                                      item,
                                      t("(copie)", "(copy)"),
                                    ).then((to) => navigate(to)),
                                  )
                                }
                              >
                                <Copy size={16} />
                                {t("Dupliquer", "Duplicate")}
                              </button>
                            )}
                            {!item.draftId &&
                              (item.challenge || item.kind === "quiz") && (
                                <button
                                  type="button"
                                  className="org-menu-item"
                                  onClick={() =>
                                    setAsTemplate(templateDraft(item))
                                  }
                                >
                                  <BookmarkPlus size={16} />
                                  {t(
                                    "Enregistrer comme modèle",
                                    "Save as a template",
                                  )}
                                </button>
                              )}
                            {!item.draftId && (item.challenge || item.quiz) && (
                              <button
                                type="button"
                                className="org-menu-item"
                                onClick={() =>
                                  setPending({ type: "archive", item })
                                }
                              >
                                <Archive size={16} />
                                {t("Archiver", "Archive")}
                              </button>
                            )}
                            {canDelete(item) && (
                              <button
                                type="button"
                                className="org-menu-item danger"
                                onClick={() =>
                                  setPending({ type: "delete", item })
                                }
                              >
                                <Trash2 size={16} />
                                {item.draftId
                                  ? t("Supprimer le brouillon", "Delete draft")
                                  : t("Supprimer", "Delete")}
                              </button>
                            )}
                          </RowMenu>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {archived && (
        <section className="org-section">
          <div className="org-section-head">
            <h2>{t("Parties archivées", "Archived games")}</h2>
          </div>
          {!games.length ? (
            <div className="org-panel">
              <p className="org-empty">
                {t("Aucune partie archivée.", "No archived game.")}
              </p>
            </div>
          ) : (
            <div className="org-table-wrap">
              <table className="org-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Partie", "Game")}</th>
                    <th scope="col">{t("Code", "Code")}</th>
                    <th scope="col">{t("Archivée le", "Archived on")}</th>
                    <th scope="col">
                      <span className="sr-only">{t("Actions", "Actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {games.map((game) => (
                    <tr key={game.key}>
                      <td>
                        <div className="org-cell-title">
                          <KindIcon kind={game.kind} />
                          <div>
                            <strong>
                              {game.title ||
                                t("Partie sans titre", "Untitled game")}
                            </strong>
                            <small>{kindLabel(game.kind)}</small>
                          </div>
                        </div>
                      </td>
                      <td data-label={t("Code", "Code")} className="org-num">
                        {game.code}
                      </td>
                      <td
                        data-label={t("Archivée le", "Archived on")}
                        className="org-num"
                      >
                        {date(game.date) || "–"}
                      </td>
                      <td>
                        <div className="org-row-actions">
                          <IconAction
                            label={t("Restaurer", "Restore")}
                            disabled={busy === game.key}
                            onClick={() =>
                              run(game.key, () =>
                                restoreGame(game).then(() =>
                                  notice({
                                    text: t(
                                      "La partie est restaurée.",
                                      "The game is restored.",
                                    ),
                                    tone: "success",
                                  }),
                                ),
                              )
                            }
                          >
                            <RotateCcw size={17} />
                          </IconAction>
                          <IconAction
                            label={t("Supprimer", "Delete")}
                            onClick={() =>
                              setPending({ type: "delete-game", game })
                            }
                          >
                            <Trash2 size={17} />
                          </IconAction>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <PendingDialog pending={pending} onClose={() => setPending(undefined)} />
      <SaveTemplateDialog
        draft={asTemplate}
        onClose={() => setAsTemplate(undefined)}
        onSaved={(saved) => {
          setAsTemplate(undefined);
          notice({
            tone: "success",
            text: t(
              `Modèle « ${saved.title} » enregistré. Il se trouve dans Modèles.`,
              `Template “${saved.title}” saved. It is in Templates.`,
            ),
          });
        }}
      />
    </Shell>
  );
}

/** Archive and permanent deletion both ask first; only the archive can be undone afterwards. */
export function PendingDialog({
  pending,
  onClose,
}: {
  pending: Pending | undefined;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const notice = useNotice();
  const item = pending && "item" in pending ? pending.item : undefined;
  const game = pending && "game" in pending ? pending.game : undefined;
  const title = item?.title || game?.title || t("Sans nom", "Untitled");
  const content = (() => {
    switch (pending?.type) {
      case "archive":
        return {
          heading: t(`Archiver « ${title} » ?`, `Archive “${title}”?`),
          body: (
            <p>
              {t(
                "L’activité quitte votre liste et rejoint les archives, avec ses parties terminées. Vous pourrez la restaurer à tout moment.",
                "The activity leaves your list and moves to the archives, with its finished games. You can restore it at any time.",
              )}
              {item?.liveGames
                ? " " +
                  t(
                    "Une partie est encore en cours : terminez-la d’abord, sinon l’archivage sera refusé.",
                    "A game is still live: finish it first, otherwise archiving will be refused.",
                  )
                : ""}
            </p>
          ),
          confirm: t("Archiver", "Archive"),
          danger: false,
          action: () =>
            archive(item!).then(() =>
              notice({
                text: t(`« ${title} » est archivée.`, `“${title}” archived.`),
                tone: "success",
                undo: () => restore(item!),
              }),
            ),
        };
      case "delete":
        return {
          heading: item?.draftId
            ? t(
                `Supprimer le brouillon « ${title} » ?`,
                `Delete the draft “${title}”?`,
              )
            : t(
                `Supprimer définitivement « ${title} » ?`,
                `Permanently delete “${title}”?`,
              ),
          body: (
            <p>
              {item?.draftId
                ? t(
                    "Le brouillon et son contenu seront effacés. Cette action est sans retour.",
                    "The draft and its content will be erased. This cannot be undone.",
                  )
                : item?.games && item.status !== "archived"
                  ? t(
                      "L’activité et ses parties en préparation seront effacées. Cette action est sans retour.",
                      "The activity and its games being prepared will be erased. This cannot be undone.",
                    )
                  : item?.games
                    ? t(
                        `L’activité et ses ${item.games} parties seront effacées, avec les réponses, preuves et scores des participants. Cette action est sans retour.`,
                        `The activity and its ${item.games} games will be erased, with participants’ answers, proofs and scores. This cannot be undone.`,
                      )
                    : t(
                        "L’activité sera effacée. Cette action est sans retour.",
                        "The activity will be erased. This cannot be undone.",
                      )}
            </p>
          ),
          confirm: t("Supprimer définitivement", "Delete permanently"),
          danger: true,
          action: () =>
            remove(item!).then(() =>
              notice({
                text: t(`« ${title} » est supprimée.`, `“${title}” deleted.`),
                tone: "success",
              }),
            ),
        };
      case "archive-game":
        return {
          heading: t(
            `Archiver la partie « ${title} » ?`,
            `Archive the game “${title}”?`,
          ),
          body: (
            <p>
              {t(
                "La partie rejoint les archives avec ses résultats. Vous pourrez la restaurer à tout moment.",
                "The game moves to the archives with its results. You can restore it at any time.",
              )}
            </p>
          ),
          confirm: t("Archiver", "Archive"),
          danger: false,
          action: () =>
            archiveGame(game!).then(() =>
              notice({
                text: t("La partie est archivée.", "The game is archived."),
                tone: "success",
                undo: () => restoreGame(game!),
              }),
            ),
        };
      case "delete-game":
        return {
          heading: t(
            `Supprimer définitivement la partie « ${title} » ?`,
            `Permanently delete the game “${title}”?`,
          ),
          body: (
            <p>
              {game?.archived
                ? t(
                    `La partie ${game.code} sera effacée avec les réponses, preuves et scores de ses participants. Cette action est sans retour.`,
                    `Game ${game.code} will be erased with its participants’ answers, proofs and scores. This cannot be undone.`,
                  )
                : t(
                    `La partie ${game?.code ?? ""} n’a pas encore été ouverte. Elle sera effacée, sans retour.`,
                    `Game ${game?.code ?? ""} has not been opened yet. It will be erased, which cannot be undone.`,
                  )}
            </p>
          ),
          confirm: t("Supprimer définitivement", "Delete permanently"),
          danger: true,
          action: () =>
            removeGame(game!).then(() =>
              notice({
                text: t("La partie est supprimée.", "The game is deleted."),
                tone: "success",
              }),
            ),
        };
      default:
        return undefined;
    }
  })();
  return (
    <ConfirmDialog
      open={Boolean(content)}
      title={content?.heading ?? ""}
      confirm={content?.confirm ?? ""}
      danger={content?.danger}
      onConfirm={() => content?.action() ?? Promise.resolve()}
      onClose={onClose}
    >
      {content?.body}
    </ConfirmDialog>
  );
}

export type { Pending };
