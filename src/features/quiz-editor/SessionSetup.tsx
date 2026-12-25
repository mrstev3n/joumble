import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowUp, ArrowDown } from "lucide-react";
import type {
  QuizSessionSetup,
  QuizSnapshot,
  QuizConfigureSessionInput,
} from "../../../shared/quiz.ts";
import {
  createEditorCommands,
  getQuizSetup,
  listQuizSpaces,
} from "../../lib/quiz-editor-client.ts";
import { quizGet } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Field } from "../../ui/components.tsx";
import { Shell } from "../organizer-space/Shell.tsx";
import { createOperationScope } from "../organizer-flow/operation.ts";
import { TimingSettings, QuestionTiming } from "./Timing.tsx";
import { moveItem } from "./model.ts";
import { QuizError } from "./Feedback.tsx";
import { LaunchChoice } from "./LaunchChoice.tsx";
export function SessionPreparationRoute({
  sessionId,
  renderEditor,
}: {
  sessionId?: string;
  renderEditor: (id: string) => ReactNode;
}) {
  const { t } = useLocale();
  const [loaded, setLoaded] = useState<{
    setup: QuizSessionSetup;
    prepare: boolean;
  }>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const scope = createOperationScope();
    void scope.run(
      async () => {
        if (!sessionId) throw new Error("not_found");
        const spaces = await listQuizSpaces();
        const setup = await getQuizSetup(sessionId);
        const permissions = spaces.find(
          (s) => s.id === setup.workspaceId,
        )?.permissions;
        if (!permissions || (!permissions.prepare && !permissions.animate))
          throw new Error("forbidden");
        return { setup, prepare: permissions.prepare };
      },
      { success: setLoaded, error: setError },
    );
    return () => scope.dispose();
  }, [sessionId, attempt]);
  if (loaded)
    return loaded.prepare ? (
      renderEditor(loaded.setup.sessionId)
    ) : (
      <SessionSetupForm key={loaded.setup.sessionId} initial={loaded.setup} />
    );
  return (
    <Shell>
      <div className="organizer quiz-editor">
        <Link to="/app/parties">
          {t("Retour aux parties", "Back to games")}
        </Link>
        {Boolean(error) ? (
          <QuizError
            error={error}
            readOnly
            retry={() => {
              setError(undefined);
              setAttempt((a) => a + 1);
            }}
          />
        ) : (
          <p role="status">
            {t(
              "Chargement de la configuration de partie…",
              "Loading game settings…",
            )}
          </p>
        )}
      </div>
    </Shell>
  );
}
export function sessionSetupPayload(
  setup: QuizSessionSetup,
): QuizConfigureSessionInput {
  return {
    sessionId: setup.sessionId,
    expectedRevision: setup.revision,
    title: setup.title,
    description: setup.description,
    settings: setup.settings,
    questions: setup.questions.map(({ id, timing }) => ({ id, timing })),
  };
}
export function SessionSetupForm({ initial }: { initial: QuizSessionSetup }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [setup, setSetup] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const scope = useRef(createOperationScope());
  const send = useRef(createEditorCommands());
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    return () => current.dispose();
  }, []);
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [dirty]);
  const change = (next: QuizSessionSetup) => {
    setSetup(next);
    setDirty(true);
    setSaved(false);
  };
  const act = (operation: () => Promise<void>) =>
    scope.current.run(
      async () => {
        setBusy(true);
        setError(undefined);
        await operation();
      },
      { error: setError, settled: () => setBusy(false) },
    );
  const save = () =>
    act(async () => {
      const result = await send.current(
        "configure_session",
        sessionSetupPayload(setup),
      );
      if (scope.current.active) {
        if (result.revision === undefined)
          throw new Error("service_unavailable");
        setSetup({ ...setup, revision: result.revision });
        setDirty(false);
        setSaved(true);
      }
    });
  const reload = () => {
    if (
      dirty &&
      !window.confirm(
        t(
          "Remplacer vos réglages non enregistrés par la version serveur ?",
          "Replace your unsaved settings with the server version?",
        ),
      )
    )
      return;
    void act(async () => {
      const fresh = await getQuizSetup(setup.sessionId);
      if (scope.current.active) {
        setSetup(fresh);
        setDirty(false);
        setSaved(false);
      }
    });
  };
  const open = () =>
    act(async () => {
      if (dirty) return;
      if (
        !window.confirm(
          t(
            "Ouvrir le lobby fige les questions, corrigés, médias, ordre et règles de cette partie. Continuer ?",
            "Opening the lobby freezes this game's questions, corrections, media, order and rules. Continue?",
          ),
        )
      )
        return;
      let current = await quizGet<QuizSnapshot>(
        `/sessions/${encodeURIComponent(setup.sessionId)}`,
      );
      if (current.session.phase !== "draft") {
        if (scope.current.active)
          navigate(`/app/quiz/session/${setup.sessionId}`);
        return;
      }
      if (!current.control?.canDrive) {
        const claimed = await send.current("claim_driver", {
          sessionId: setup.sessionId,
          phaseRevision: current.session.phaseRevision,
          driverEpoch: current.session.driverEpoch,
          questionId: null,
        });
        current =
          claimed.snapshot ??
          (await quizGet<QuizSnapshot>(
            `/sessions/${encodeURIComponent(setup.sessionId)}`,
          ));
      }
      await send.current("open", {
        sessionId: setup.sessionId,
        phaseRevision: current.session.phaseRevision,
        driverEpoch: current.session.driverEpoch,
        questionId: null,
      });
      if (scope.current.active)
        navigate(`/app/quiz/session/${setup.sessionId}`);
    });
  return (
    <Shell>
      <div className="organizer quiz-editor">
        <Link
          to="/app/parties"
          onClick={(e) => {
            if (
              dirty &&
              !window.confirm(
                t(
                  "Quitter sans enregistrer vos réglages ?",
                  "Leave without saving your settings?",
                ),
              )
            )
              e.preventDefault();
          }}
        >
          {t("Retour aux parties", "Back to games")}
        </Link>
        <header className="page-heading">
          <div>
            <span className="organizer-eyebrow">
              {t(
                "Préparation de la partie · Animation",
                "Game preparation · Hosting",
              )}
            </span>
            <h1>
              {t("Réglez le rythme de votre groupe.", "Set your group's pace.")}
            </h1>
            <p>
              {t(
                "Vous pouvez configurer cette partie et l’animer. Le contenu et les corrigés restent sous la responsabilité des membres disposant du droit de préparation.",
                "You can configure and host this game. Content and corrections remain under the responsibility of members with preparation permission.",
              )}
            </p>
          </div>
        </header>
        {Boolean(error) && <QuizError error={error} />}
        <div className="quiz-actions quiz-editor-toolbar">
          <Button className="secondary" disabled={busy} onClick={reload}>
            {t("Recharger les réglages enregistrés", "Reload saved settings")}
          </Button>
          <Link
            className="button secondary"
            to={`/app/quiz/session/${setup.sessionId}`}
            onClick={(e) => {
              if (
                dirty &&
                !window.confirm(
                  t(
                    "Quitter sans enregistrer vos réglages ?",
                    "Leave without saving your settings?",
                  ),
                )
              )
                e.preventDefault();
            }}
          >
            {t("Console d’animation", "Hosting console")}
          </Link>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset className="quiz-form-lock" disabled={busy} aria-busy={busy}>
            <section className="form-panel">
              <h2>{t("Cette partie", "This game")}</h2>
              <Field
                label={t("Titre de la partie", "Game title")}
                value={setup.title}
                maxLength={200}
                onChange={(e) => change({ ...setup, title: e.target.value })}
              />
              <label className="field">
                <span>{t("Description de la partie", "Game description")}</span>
                <textarea
                  maxLength={4000}
                  value={setup.description}
                  onChange={(e) =>
                    change({ ...setup, description: e.target.value })
                  }
                />
              </label>
            </section>
            <section className="form-panel">
              <LaunchChoice
                heading
                settings={setup.settings}
                onChange={(settings) => change({ ...setup, settings })}
              />
            </section>
            <TimingSettings
              content={setup}
              launch
              onChange={(settings) => change({ ...setup, settings })}
            />
            <section className="form-panel">
              <h2>
                {t(
                  "Ordre et exceptions des questions",
                  "Question order and overrides",
                )}
              </h2>
              <p className="help">
                {t(
                  "Réordonnez les questions sans modifier leur contenu. Chaque question garde son corrigé privé associé.",
                  "Reorder questions without changing their content. Each keeps its associated private correction.",
                )}
              </p>
              {setup.questions.map((q, i) => (
                <article className="quiz-choice-editor" key={q.id}>
                  <div className="section-heading">
                    <strong>
                      {i + 1} ·{" "}
                      {q.text ||
                        t("Question illustrée", "Illustrated question")}
                    </strong>
                    <div className="quiz-actions">
                      <Button
                        className="secondary icon-button"
                        aria-label={`${t("Monter la question", "Move question up")} ${i + 1}`}
                        disabled={i === 0}
                        onClick={() =>
                          change({
                            ...setup,
                            questions: moveItem(setup.questions, i, -1),
                          })
                        }
                      >
                        <ArrowUp size={16} />
                      </Button>
                      <Button
                        className="secondary icon-button"
                        aria-label={`${t("Descendre la question", "Move question down")} ${i + 1}`}
                        disabled={i === setup.questions.length - 1}
                        onClick={() =>
                          change({
                            ...setup,
                            questions: moveItem(setup.questions, i, 1),
                          })
                        }
                      >
                        <ArrowDown size={16} />
                      </Button>
                    </div>
                  </div>
                  <QuestionTiming
                    content={setup}
                    question={q}
                    onChange={(timing) =>
                      change({
                        ...setup,
                        questions: setup.questions.map((item) =>
                          item.id === q.id ? { ...item, timing } : item,
                        ),
                      })
                    }
                  />
                </article>
              ))}
            </section>
            <section className="form-panel">
              <p
                className="quiz-save-status"
                data-state={
                  busy
                    ? "pending"
                    : dirty
                      ? "dirty"
                      : saved
                        ? "saved"
                        : "loaded"
                }
                role="status"
                aria-live="polite"
              >
                {busy
                  ? t("Opération en cours…", "Operation in progress…")
                  : dirty
                    ? t("Réglages non enregistrés.", "Unsaved settings.")
                    : saved
                      ? t(
                          "Réglages enregistrés sur le serveur.",
                          "Settings saved on the server.",
                        )
                      : t(
                          "Réglages enregistrés chargés.",
                          "Saved settings loaded.",
                        )}
              </p>
              {dirty && (
                <p className="help">
                  {t(
                    "Enregistrez vos réglages avant d’ouvrir le lobby.",
                    "Save your settings before opening the lobby.",
                  )}
                </p>
              )}
              <div className="quiz-actions">
                <Button
                  type="submit"
                  className={dirty ? "quiz-primary" : "secondary"}
                >
                  {t(
                    "Enregistrer les réglages de partie",
                    "Save game settings",
                  )}
                </Button>
                <Button
                  className={dirty ? "secondary" : "quiz-primary"}
                  disabled={dirty}
                  onClick={() => void open()}
                >
                  {t(
                    "Ouvrir le lobby et figer la partie",
                    "Open lobby and freeze game",
                  )}
                </Button>
              </div>
              <p className="help">
                {t(
                  "L’ouverture vérifie à nouveau la disponibilité du contenu et des médias. Après ouverture, ces réglages sont figés pour cette partie.",
                  "Opening rechecks content and media availability. Once open, these settings are frozen for this game.",
                )}
              </p>
            </section>
          </fieldset>
        </form>
      </div>
    </Shell>
  );
}
