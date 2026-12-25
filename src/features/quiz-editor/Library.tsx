import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Archive, FileQuestion, Play } from "lucide-react";
import { quizIsQuiz, type QuizListing } from "../../../shared/quiz.ts";
import { quizGet } from "../../lib/quiz-client.ts";
import { createEditorCommands } from "../../lib/quiz-editor-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { createOperationScope } from "../organizer-flow/operation.ts";
import { QuizError } from "./Feedback.tsx";
import { createQuizDuplicator } from "./model.ts";
import { matchesCatalogue } from "../organizer-flow/catalogue.ts";
export function FormatChoice() {
  const { t } = useLocale();
  return (
    <section className="form-panel quiz-format-panel">
      <h2>{t("Choisissez votre format", "Choose a format")}</h2>
      <div className="quiz-format-choice">
        <Link className="button secondary" to="/app/new">
          {t("Défis avec validation", "Reviewed challenges")}
        </Link>
        <Link className="button secondary" to="/app/quiz/new">
          {t("Quiz en direct", "Live quiz")}
        </Link>
      </div>
      <p className="help">
        {t(
          "Défis : réalisation et validation humaine. Quiz : une question commune, des choix modifiables jusqu’à la fin du chrono.",
          "Challenges: complete tasks with human review. Quiz: a shared question, with choices changeable until the timer ends.",
        )}
      </p>
    </section>
  );
}
export function QuizLibrary({
  archive,
  query,
  view,
  listing,
  setListing,
}: {
  listing: QuizListing | undefined;
  setListing: (listing: QuizListing) => void;
  archive: boolean;
  query: string;
  view: "activities" | "games";
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [refreshFailure, setRefreshFailure] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const scope = useRef(createOperationScope());
  const send = useRef(createEditorCommands());
  const duplicator = useRef(createQuizDuplicator());
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    void current.run(() => quizGet<QuizListing>("/activities"), {
      success: setListing,
      error: setError,
    });
    return () => current.dispose();
  }, [attempt, setListing]);
  const act = (operation: () => Promise<void>) =>
    scope.current.run(
      async () => {
        setBusy(true);
        setError(undefined);
        await operation();
      },
      { error: setError, settled: () => setBusy(false) },
    );
  const activities =
    listing?.activities.filter(
      (a) =>
        quizIsQuiz(a.content) &&
        Boolean(a.archivedAt) === archive &&
        matchesCatalogue(query, a.content.title, a.content.description),
    ) ?? [];
  const summaries = (listing?.activitySummaries ?? []).filter(
    (a) =>
      !a.mode &&
      Boolean(a.archivedAt) === archive &&
      matchesCatalogue(query, a.title, a.description) &&
      !listing?.activities.some(
        (privateActivity) => privateActivity.id === a.id,
      ),
  );
  const sessions =
    listing?.sessions.filter(
      (s) =>
        Boolean(s.archivedAt) === archive &&
        matchesCatalogue(query, s.title, s.code),
    ) ?? [];
  const refresh = async () => {
    try {
      const latest = await quizGet<QuizListing>("/activities");
      if (scope.current.active) {
        setListing(latest);
        setRefreshFailure(undefined);
      }
    } catch (error) {
      if (scope.current.active) setRefreshFailure(error);
    }
  };
  return (
    <div className="quiz-library">
      <div className="section-heading">
        <h2>
          {view === "games"
            ? t("Parties de quiz", "Quiz games")
            : t("Quiz en direct", "Live quizzes")}
        </h2>
        {listing && (
          <span>
            {view === "games"
              ? sessions.length
              : activities.length + summaries.length}
          </span>
        )}
      </div>
      {Boolean(error) && (
        <QuizError
          error={error}
          readOnly={!listing}
          retry={() => {
            setError(undefined);
            setAttempt((a) => a + 1);
          }}
        />
      )}
      {Boolean(refreshFailure) && (
        <div className="notice error" role="alert">
          <p>
            {t(
              "L’action a été confirmée. La liste affichée reste ancienne : actualisez avant une nouvelle action.",
              "The action was confirmed. The displayed list is stale: refresh before another action.",
            )}
          </p>
          <Button
            className="secondary"
            disabled={busy}
            onClick={() => void act(refresh)}
          >
            {t("Actualiser uniquement", "Refresh only")}
          </Button>
        </div>
      )}
      {!listing && !error && (
        <p role="status">{t("Chargement des quiz…", "Loading quizzes…")}</p>
      )}
      {listing &&
        (view === "games"
          ? !sessions.length
          : !activities.length && !summaries.length) && (
          <p className="help">
            {query.trim()
              ? t(
                  "Aucun résultat pour cette recherche.",
                  "No results for this search.",
                )
              : view === "games"
                ? t("Aucune partie de quiz ici.", "No quiz games here yet.")
                : t("Aucun questionnaire ici.", "No questionnaires here yet.")}
          </p>
        )}
      {view === "activities" && (
        <div className="organizer-activity-grid">
          {summaries.map((a) => (
            <article className="activity-row" key={a.id}>
              <span className="row-icon">
                <FileQuestion size={24} />
              </span>
              <div className="row-title">
                <h3>
                  {a.title ||
                    t("Questionnaire sans titre", "Untitled questionnaire")}
                </h3>
                <p>
                  {t("Quiz en direct", "Live quiz")} · {a.questionCount}{" "}
                  {t("questions", "questions")} ·{" "}
                  {a.ready
                    ? t("Prêt à configurer", "Ready to configure")
                    : t("Préparation incomplète", "Preparation incomplete")}
                </p>
                <p className="help">{a.description}</p>
              </div>
              <div className="organizer-row-actions">
                {!archive && (
                  <Button
                    disabled={busy || Boolean(refreshFailure) || !a.ready}
                    onClick={() =>
                      void act(async () => {
                        const result = await send.current("create_session", {
                          activityId: a.id,
                        });
                        if (!result.sessionId)
                          throw new Error("service_unavailable");
                        if (scope.current.active)
                          navigate(`/app/quiz/prepare/${result.sessionId}`);
                      })
                    }
                  >
                    <Play size={16} />
                    {t("Configurer une partie", "Configure a game")}
                  </Button>
                )}
                <p className="help">
                  {archive
                    ? t(
                        "Le rétablissement du questionnaire demande le droit de préparation.",
                        "Restoring the questionnaire requires preparation permission.",
                      )
                    : a.ready
                      ? t(
                          "Réglez les durées et l’ordre de votre copie de partie. Les corrigés restent privés.",
                          "Set timing and order in your game copy. Corrections stay private.",
                        )
                      : t(
                          "Un membre avec le droit de préparation doit compléter ce questionnaire avant la création d’une partie.",
                          "A member with preparation permission must complete this questionnaire before a game can be created.",
                        )}
                </p>
              </div>
            </article>
          ))}
          {activities.map((a) => (
            <article className="activity-row" key={a.id}>
              <span className="row-icon">
                <FileQuestion size={24} />
              </span>
              <div className="row-title">
                <h3>
                  {a.content.title ||
                    t("Brouillon sans titre", "Untitled draft")}
                </h3>
                <p>
                  {t("Quiz", "Quiz")} · {a.content.questions.length}{" "}
                  {t("questions", "questions")}
                </p>
              </div>
              <div className="organizer-row-actions">
                {archive ? (
                  <Button
                    className="secondary"
                    disabled={busy || Boolean(refreshFailure)}
                    onClick={() =>
                      void act(async () => {
                        await send.current("restore_activity", {
                          activityId: a.id,
                          expectedRevision: a.revision,
                        });
                        await refresh();
                      })
                    }
                  >
                    {t("Restaurer", "Restore")}
                  </Button>
                ) : (
                  <>
                    <Link
                      className="button secondary"
                      to={`/app/quiz/edit/${a.id}`}
                    >
                      {t("Modifier", "Edit")}
                    </Link>
                    <Button
                      className="secondary"
                      disabled={busy || Boolean(refreshFailure)}
                      onClick={() =>
                        void act(async () => {
                          const payload = duplicator.current.prepare(a);
                          const result = await send.current(
                            "save_activity",
                            payload,
                          );
                          if (!result.activityId)
                            throw new Error("service_unavailable");
                          duplicator.current.confirm(payload);
                          if (scope.current.active)
                            navigate(`/app/quiz/edit/${result.activityId}`, {
                              state: { duplicated: true },
                            });
                        })
                      }
                    >
                      {t(
                        "Dupliquer le questionnaire",
                        "Duplicate questionnaire",
                      )}
                    </Button>
                    <Button
                      disabled={busy || Boolean(refreshFailure)}
                      onClick={() =>
                        void act(async () => {
                          const result = await send.current("create_session", {
                            activityId: a.id,
                          });
                          if (!result.sessionId)
                            throw new Error("service_unavailable");
                          if (scope.current.active)
                            navigate(`/app/quiz/prepare/${result.sessionId}`);
                        })
                      }
                    >
                      <Play size={16} />
                      {t("Préparer une partie", "Prepare a game")}
                    </Button>
                    <Button
                      className="secondary"
                      disabled={busy || Boolean(refreshFailure)}
                      onClick={() =>
                        void act(async () => {
                          await send.current("archive_activity", {
                            activityId: a.id,
                            expectedRevision: a.revision,
                          });
                          await refresh();
                        })
                      }
                    >
                      <Archive size={16} />
                      {t("Archiver", "Archive")}
                    </Button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {view === "games" && sessions.length > 0 && (
        <>
          {sessions.map((s) => (
            <article className="activity-row" key={s.id}>
              <span className="row-icon">
                <Play size={20} />
              </span>
              <div className="row-title">
                <h3>{s.title || t("Partie sans titre", "Untitled game")}</h3>
                <p>
                  {s.code} · {t("Phase", "Phase")} :{" "}
                  {
                    {
                      draft: t("Préparation", "Preparation"),
                      lobby: t("Lobby", "Lobby"),
                      countdown: t("Décompte", "Countdown"),
                      question: t("Question", "Question"),
                      reveal: t("Correction", "Correction"),
                      intermission: t("Pause", "Break"),
                      results: t("Résultats", "Results"),
                      finished: t("Terminée", "Finished"),
                    }[s.phase]
                  }
                </p>
              </div>
              <div className="quiz-actions">
                {archive ? (
                  <Button
                    className="secondary"
                    disabled={busy || Boolean(refreshFailure)}
                    onClick={() =>
                      void act(async () => {
                        await send.current("restore_session", {
                          sessionId: s.id,
                          expectedRevision: s.revision,
                        });
                        await refresh();
                      })
                    }
                  >
                    {t("Restaurer", "Restore")}
                  </Button>
                ) : (
                  <>
                    <Link
                      className="button secondary"
                      to={
                        s.phase === "draft"
                          ? `/app/quiz/prepare/${s.id}`
                          : `/app/quiz/session/${s.id}`
                      }
                    >
                      {s.phase === "draft"
                        ? t("Préparer", "Prepare")
                        : t("Ouvrir", "Open")}
                    </Link>
                    {s.phase === "draft" && (
                      <Link
                        className="button secondary"
                        to={`/app/quiz/session/${s.id}`}
                      >
                        {t("Console d’animation", "Hosting console")}
                      </Link>
                    )}
                    {(s.phase === "draft" || s.phase === "finished") && (
                      <Button
                        className="secondary"
                        disabled={busy || Boolean(refreshFailure)}
                        onClick={() =>
                          void act(async () => {
                            await send.current("archive_session", {
                              sessionId: s.id,
                              expectedRevision: s.revision,
                            });
                            await refresh();
                          })
                        }
                      >
                        {t("Archiver", "Archive")}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </article>
          ))}
        </>
      )}
      {archive && (
        <p className="help">
          {t(
            "Archiver conserve le questionnaire et ses parties. Les parties actives doivent être terminées avant archivage.",
            "Archiving preserves the questionnaire and its games. Active games must finish before archiving.",
          )}
        </p>
      )}
    </div>
  );
}
