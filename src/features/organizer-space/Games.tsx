import { useState } from "react";
import { Link } from "react-router";
import { Archive, Eye, Pencil, Play, Search, Trash2 } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { ErrorNotice, ProductIllustration } from "../../ui/components.tsx";
import { matchesCatalogue } from "../organizer-flow/catalogue.ts";
import { Shell } from "./Shell.tsx";
import {
  gameList,
  gameUrl,
  refreshOrganizerData,
  useOrganizerData,
  type GameItem,
} from "./data.ts";
import { canArchiveGame, canDeleteGame } from "./actions.ts";
import { PendingDialog, type Pending } from "./Activities.tsx";
import { SortSelect, sortRows, useSortOrder } from "./SortOrder.tsx";
import {
  IconAction,
  KindIcon,
  ListSkeleton,
  PageHead,
  RowMenu,
  useDateFormat,
} from "./ui.tsx";

type Filter = "live" | "prepared" | "finished" | "all";

/** Three stages only; what the organizer must act on is flagged apart. */
export function usePhaseLabel() {
  const { t } = useLocale();
  return (game: GameItem) =>
    game.phase === "draft"
      ? t("En préparation", "Being prepared")
      : game.finished
        ? t("Terminée", "Finished")
        : t("En cours", "Live");
}

/**
 * A challenge game whose time is over waits for its proofs to be reviewed;
 * it cannot be closed before, so a finished game has nothing left to review.
 */
export const needsReview = (game: GameItem) =>
  !game.archived && game.phase === "review";

export default function Games() {
  const { t, locale } = useLocale();
  const [order, setOrder] = useSortOrder("games");
  const data = useOrganizerData();
  const date = useDateFormat();
  const phase = usePhaseLabel();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Pending>();
  const all = gameList(data).filter((g) => !g.archived);
  const prepared = (g: GameItem) => g.phase === "draft";
  const counts = {
    all: all.length,
    live: all.filter((g) => g.live && !prepared(g)).length,
    prepared: all.filter(prepared).length,
    finished: all.filter((g) => g.finished).length,
  };
  const matching = all.filter(
    (g) =>
      (filter === "all" ||
        (filter === "live" && g.live && !prepared(g)) ||
        (filter === "prepared" && prepared(g)) ||
        (filter === "finished" && g.finished)) &&
      matchesCatalogue(query, g.title, g.code),
  );
  // Games under way stay on top in either date order.
  const games = sortRows(matching, order, (g) => g.date, locale).sort((a, b) =>
    order === "title" ? 0 : Number(b.live) - Number(a.live),
  );
  const failure = data.errors.challenges ?? data.errors.quiz;
  return (
    <Shell>
      <PageHead
        title={t("Parties", "Games")}
        intro={t(
          "Les parties créées depuis vos activités. Ouvrez une partie pour l’animer, la projeter ou suivre les corrections.",
          "Games created from your activities. Open a game to host it, project it or follow reviews.",
        )}
      />
      <div className="org-toolbar">
        <div
          className="org-tabs"
          role="group"
          aria-label={t("Filtrer par état", "Filter by status")}
        >
          {(
            [
              ["all", t("Toutes", "All")],
              ["live", t("En cours", "Live")],
              ["prepared", t("En préparation", "Being prepared")],
              ["finished", t("Terminées", "Finished")],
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
        <label className="org-filter">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("Rechercher une partie", "Search a game")}
            placeholder={t("Nom ou code de partie", "Game name or code")}
          />
        </label>
        <SortSelect order={order} onChange={setOrder} edited={false} />
      </div>
      {Boolean(failure) && (
        <ErrorNotice
          error={failure}
          retry={() => void refreshOrganizerData()}
        />
      )}
      {!data.loadedAt && data.loading ? (
        <ListSkeleton rows={6} />
      ) : !games.length ? (
        <div
          className={`org-panel${!query.trim() && filter === "all" ? " org-first-use" : ""}`}
        >
          {!query.trim() && filter === "all" && (
            <ProductIllustration kind="waiting" />
          )}
          <p className="org-empty">
            {query.trim() || filter !== "all"
              ? t("Aucune partie ne correspond.", "No matching game.")
              : t(
                  "Aucune partie pour l’instant. Créez-en une depuis une activité prête.",
                  "No game yet. Create one from a ready activity.",
                )}
          </p>
          {!query.trim() && filter === "all" && (
            <Link className="button secondary" to="/app/activites">
              {t("Voir mes activités", "See my activities")}
            </Link>
          )}
        </div>
      ) : (
        <div className="org-table-wrap">
          <table className="org-table">
            <thead>
              <tr>
                <th scope="col">{t("Partie", "Game")}</th>
                <th scope="col">{t("Code", "Code")}</th>
                <th scope="col">{t("Étape", "Stage")}</th>
                <th scope="col">{t("Date", "Date")}</th>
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
                        <Link to={gameUrl(game)}>
                          {game.title ||
                            t("Partie sans titre", "Untitled game")}
                        </Link>
                        <small>
                          {game.kind === "quiz"
                            ? t("Quiz", "Quiz")
                            : t("Défis", "Challenges")}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td data-label={t("Code", "Code")} className="org-num">
                    {game.code}
                  </td>
                  <td data-label={t("Étape", "Stage")}>
                    <div>
                      <span
                        className={
                          "org-status " +
                          (game.finished
                            ? "archived"
                            : game.live
                              ? "live"
                              : "draft")
                        }
                      >
                        {phase(game)}
                      </span>
                      {needsReview(game) && (
                        <span className="org-flag">
                          {t("Corrections à faire", "Reviews to do")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label={t("Date", "Date")} className="org-num">
                    {date(game.date, true) || "–"}
                  </td>
                  <td>
                    <div className="org-row-actions">
                      <IconAction
                        primary={game.live}
                        label={
                          prepared(game)
                            ? t("Préparer", "Prepare")
                            : game.finished
                              ? t("Voir", "View")
                              : t("Animer", "Host")
                        }
                        to={gameUrl(game)}
                      >
                        {prepared(game) ? (
                          <Pencil size={17} />
                        ) : game.finished ? (
                          <Eye size={17} />
                        ) : (
                          <Play size={17} />
                        )}
                      </IconAction>
                      {(canArchiveGame(game) || canDeleteGame(game)) && (
                        <RowMenu
                          label={t(
                            `Autres actions pour la partie ${game.code}`,
                            `More actions for game ${game.code}`,
                          )}
                        >
                          {canArchiveGame(game) && (
                            <button
                              type="button"
                              className="org-menu-item"
                              onClick={() =>
                                setPending({ type: "archive-game", game })
                              }
                            >
                              <Archive size={16} />
                              {t("Archiver", "Archive")}
                            </button>
                          )}
                          {canDeleteGame(game) && (
                            <button
                              type="button"
                              className="org-menu-item danger"
                              onClick={() =>
                                setPending({ type: "delete-game", game })
                              }
                            >
                              <Trash2 size={16} />
                              {t("Supprimer", "Delete")}
                            </button>
                          )}
                        </RowMenu>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <PendingDialog pending={pending} onClose={() => setPending(undefined)} />
    </Shell>
  );
}
