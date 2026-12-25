import { Link, Navigate, useSearchParams } from "react-router";
import {
  CheckCircle2,
  FilePen,
  Library,
  Play,
  LayoutTemplate,
} from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { useProfile } from "../../lib/account.ts";
import { ErrorNotice } from "../../ui/components.tsx";
import { NewActivityButton, Shell } from "./Shell.tsx";
import {
  catalog,
  editUrl,
  gameList,
  gameUrl,
  refreshOrganizerData,
  useOrganizerData,
} from "./data.ts";
import { pickUpList } from "./pick-up.ts";
import type { JournalEntry } from "../../lib/workspace.ts";
import { KindIcon, PageHead, StatusChip, useDateFormat } from "./ui.tsx";
import { needsReview, usePhaseLabel } from "./Games.tsx";
import { Guide } from "../help/Guide.tsx";

export function useJournalLabel() {
  const { t } = useLocale();
  return (entry: JournalEntry) => {
    const name = entry.title || t("Sans nom", "Untitled");
    const game = entry.kind.endsWith("-game");
    const labels: Record<string, [string, string]> = game
      ? {
          created: [`Partie créée : ${name}`, `Game created: ${name}`],
          started: [`Partie lancée : ${name}`, `Game started: ${name}`],
          finished: [`Partie terminée : ${name}`, `Game finished: ${name}`],
          archived: [`Partie archivée : ${name}`, `Game archived: ${name}`],
        }
      : {
          created: [`Activité créée : ${name}`, `Activity created: ${name}`],
          updated: [`Activité modifiée : ${name}`, `Activity edited: ${name}`],
          archived: [
            `Activité archivée : ${name}`,
            `Activity archived: ${name}`,
          ],
        };
    return t(
      ...(labels[entry.event] ?? [
        `${name} (${entry.event})`,
        `${name} (${entry.event})`,
      ]),
    );
  };
}

/** Old dashboard links keep working: they lead to the page that replaced each view. */
export default function OverviewRoute() {
  const [search] = useSearchParams();
  if (search.get("archive") === "1")
    return <Navigate to="/app/archives" replace />;
  if (search.get("view") === "games")
    return <Navigate to="/app/parties" replace />;
  if (search.get("view") === "team")
    return <Navigate to="/app/equipe" replace />;
  if (search.get("view") === "activities")
    return <Navigate to="/app/activites" replace />;
  return <Overview />;
}

function Overview() {
  const { t } = useLocale();
  const profile = useProfile();
  const data = useOrganizerData();
  const date = useDateFormat();
  const phase = usePhaseLabel();
  const journalLabel = useJournalLabel();
  const items = catalog(data);
  const games = gameList(data);
  const live = games.filter((g) => g.live && g.phase !== "draft");
  const prepared = games.filter((g) => !g.archived && g.phase === "draft");
  const drafts = items.filter((i) => i.status === "draft");
  const ready = items.filter(
    (i) => i.status === "ready" || i.status === "live",
  );
  const finished = games.filter((g) => g.finished);
  const pickUp = pickUpList(items);
  const journal = data.workspace?.journal.slice(0, 6) ?? [];
  const failure =
    data.errors.challenges ?? data.errors.quiz ?? data.errors.workspace;
  const loading = !data.loadedAt && data.loading;
  const value = (n: number) => (loading ? "–" : String(n));
  return (
    <Shell>
      <PageHead
        title={t("Vue d’ensemble", "Overview")}
        intro={t(
          "Ce qui se passe dans votre espace, et ce qui attend votre attention.",
          "What is happening in your space, and what needs your attention.",
        )}
      >
        <Link className="button secondary" to="/app/modeles">
          <LayoutTemplate size={18} />
          {t("Modèles", "Templates")}
        </Link>
        <NewActivityButton />
      </PageHead>

      {Boolean(failure) && (
        <ErrorNotice
          error={failure}
          retry={() => void refreshOrganizerData()}
        />
      )}

      <div className="org-metrics">
        <Link className="org-metric citrus" to="/app/parties">
          <Play size={22} aria-hidden="true" />
          <strong>{value(live.length)}</strong>
          <span>{t("Parties en cours", "Live games")}</span>
          <small>
            {prepared.length
              ? t(
                  `${prepared.length} en préparation`,
                  `${prepared.length} being prepared`,
                )
              : t("Aucune en préparation", "None being prepared")}
          </small>
        </Link>
        <Link className="org-metric lilac" to="/app/activites">
          <Library size={22} aria-hidden="true" />
          <strong>{value(ready.length)}</strong>
          <span>{t("Activités prêtes", "Ready activities")}</span>
          <small>
            {t(
              `${items.filter((i) => i.kind === "challenge" && i.status !== "archived" && !i.draftId).length} défis · ${items.filter((i) => i.kind === "quiz" && i.status !== "archived" && !i.draftId).length} quiz`,
              `${items.filter((i) => i.kind === "challenge" && i.status !== "archived" && !i.draftId).length} challenges · ${items.filter((i) => i.kind === "quiz" && i.status !== "archived" && !i.draftId).length} quizzes`,
            )}
          </small>
        </Link>
        <Link className="org-metric apricot" to="/app/activites">
          <FilePen size={22} aria-hidden="true" />
          <strong>{value(drafts.length)}</strong>
          <span>{t("Brouillons", "Drafts")}</span>
          <small>
            {t("À terminer avant de lancer", "To finish before starting")}
          </small>
        </Link>
        <Link className="org-metric aqua" to="/app/parties">
          <CheckCircle2 size={22} aria-hidden="true" />
          <strong>{value(finished.length)}</strong>
          <span>{t("Parties terminées", "Finished games")}</span>
          <small>
            {t(
              "Résultats et souvenirs disponibles",
              "Results and keepsakes available",
            )}
          </small>
        </Link>
      </div>

      {profile?.admin && (profile.pendingRequests ?? 0) > 0 && (
        <div className="org-panel org-attention">
          <p>
            {t(
              `${profile.pendingRequests} ${profile.pendingRequests === 1 ? "demande de compte attend" : "demandes de compte attendent"} votre réponse.`,
              `${profile.pendingRequests} account ${profile.pendingRequests === 1 ? "request is" : "requests are"} waiting for your answer.`,
            )}
          </p>
          <Link className="button secondary" to="/app/admin">
            {t("Répondre", "Answer")}
          </Link>
        </div>
      )}

      <div className="org-grid-2 org-section">
        <section className="org-panel">
          <div className="org-section-head">
            <h2>{t("En ce moment", "Right now")}</h2>
            <Link to="/app/parties">
              {t("Toutes les parties", "All games")}
            </Link>
          </div>
          {[...live, ...prepared].length ? (
            <ul className="org-list">
              {[...live, ...prepared].slice(0, 5).map((game) => (
                <li key={game.key}>
                  <Link className="org-list-row" to={gameUrl(game)}>
                    <KindIcon kind={game.kind} />
                    <div>
                      <strong>
                        {game.title || t("Partie sans titre", "Untitled game")}
                      </strong>
                      <small>
                        {game.code} ·{" "}
                        {needsReview(game)
                          ? t("Corrections à faire", "Reviews to do")
                          : phase(game)}
                      </small>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="org-empty">
              {loading
                ? t("Chargement…", "Loading…")
                : t("Aucune partie en cours.", "No live game.")}
            </p>
          )}
        </section>

        <section className="org-panel">
          <div className="org-section-head">
            <h2>{t("À reprendre", "To pick up")}</h2>
            <Link to="/app/activites">
              {t("Toutes les activités", "All activities")}
            </Link>
          </div>
          {pickUp.length ? (
            <ul className="org-list">
              {pickUp.slice(0, 5).map((item) => (
                <li key={item.key}>
                  <Link className="org-list-row" to={editUrl(item)}>
                    <KindIcon kind={item.kind} />
                    <div>
                      <strong>{item.title || t("Sans nom", "Untitled")}</strong>
                      <small>{date(item.date)}</small>
                    </div>
                    <StatusChip status={item.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="org-empty">
              {loading
                ? t("Chargement…", "Loading…")
                : t(
                    "Rien à reprendre pour l’instant.",
                    "Nothing to pick up for now.",
                  )}
            </p>
          )}
        </section>
      </div>

      <section className="org-section org-panel">
        <div className="org-section-head">
          <h2>{t("Dernières actions", "Latest actions")}</h2>
          <Link to="/app/journal">
            {t("Ouvrir le journal", "Open the log")}
          </Link>
        </div>
        {journal.length ? (
          <ul className="org-list">
            {journal.map((entry, index) => (
              <li key={entry.id + entry.event + index}>
                <div className="org-list-row">
                  <span className="org-journal-time">{date(entry.at)}</span>
                  <div>
                    <strong>{journalLabel(entry)}</strong>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="org-empty">
            {loading
              ? t("Chargement…", "Loading…")
              : t("Aucune action enregistrée.", "No action recorded.")}
          </p>
        )}
      </section>
      <Guide id="organizer-space" active={!loading} />
    </Shell>
  );
}
