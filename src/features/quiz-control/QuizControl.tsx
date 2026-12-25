import {
  ParticipationControl,
  Presence,
} from "../participation/ParticipationControl.tsx";
import { ControlShell } from "../organizer-flow/ControlShell.tsx";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import {
  ChartNoAxesColumn,
  LayoutDashboard,
  MonitorUp,
  UsersRound,
} from "lucide-react";
import { CopyValue } from "../organizer-flow/CopyValue.tsx";
import { QRCodeSVG } from "qrcode.react";
import { QuizAvatar } from "../quiz-play/QuizAvatar.tsx";
import {
  quizAdmissionStatus,
  quizCanManageAdmissions,
  type QuizControlAction,
  type QuizMediaRef,
} from "../../../shared/quiz.ts";
import { quizExpected, useQuizSession } from "../../lib/quiz-session.ts";
import { notifyRankingCorrection } from "../../lib/ranking-corrections.ts";
import { quizCommand } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Timer } from "../../ui/components.tsx";
import { QuizMedia } from "../quiz-play/QuizMedia.tsx";
import { QuizError } from "../quiz-play/QuizError.tsx";
import {
  QuizConnection,
  QuizCorrectionView,
  QuizPhaseLabel,
  QuizRanking,
} from "../quiz-play/view.tsx";
import { availableQuizCommands } from "./commands.ts";
import { pairProjectionWindow } from "./pair-projection.ts";
import { QuizResults } from "./QuizResults.tsx";
import { QuizSelfConsole } from "./QuizSelfConsole.tsx";
import "../organizer-flow/control-layout.css";
import "./control.css";
import { arrivalSound } from "../../lib/sound.ts";
import { Guide } from "../help/Guide.tsx";
import { HelpLink } from "../help/HelpLink.tsx";
export default function QuizControl() {
  const { key } = useParams();
  return <QuizConsole key={key} sessionKey={key} />;
}
function QuizConsole({ sessionKey }: { sessionKey?: string }) {
  const { t } = useLocale();
  const {
    data,
    error,
    presenceError,
    refresh,
    seconds,
    stale,
    online,
    updatedAt,
    degraded,
  } = useQuizSession(sessionKey, "organizer");
  const players = useRef<number>();
  const playerCount = data?.control?.participants.length;
  useEffect(() => {
    if (playerCount === undefined) return;
    if (data?.session.phase === "lobby")
      arrivalSound(players.current, playerCount, "organizer");
    players.current = playerCount;
  }, [playerCount, data?.session.phase]);
  const [busy, setBusy] = useState<QuizControlAction>();
  const [failure, setFailure] = useState<unknown>();
  const [view, setView] = useState<"overview" | "people" | "answers">(
    "overview",
  );
  const gate = useRef(false);
  const alive = useRef(true);
  const pairing = useRef<AbortController>();
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      pairing.current?.abort();
    };
  }, []);
  const labels: Partial<Record<QuizControlAction, readonly [string, string]>> =
    {
      claim_driver: ["Prendre la conduite", "Take control"],
      open: ["Ouvrir le salon", "Open lobby"],
      start: ["Démarrer le quiz", "Start quiz"],
      pause: ["Pause", "Pause"],
      resume: ["Reprendre la phase", "Resume this phase"],
      close_question: ["Fermer les réponses", "Close answers"],
      cancel_question: ["Annuler cette question", "Cancel this question"],
      hold:
        data?.session.phase === "results"
          ? ["Maintenir les résultats", "Hold results"]
          : ["Maintenir la correction", "Hold correction"],
      release_hold: ["Libérer le maintien", "Release hold"],
      next: ["Passer à la suite", "Continue"],
      stop: ["Arrêter le quiz", "Stop quiz"],
    };
  const act = async (action: QuizControlAction, extra: object = {}) => {
    if (!data || gate.current || stale) return;
    const confirmations: Partial<
      Record<QuizControlAction, readonly [string, string]>
    > = {
      claim_driver: [
        "Prendre la conduite remplace le conducteur actuel et met la partie active en pause. Continuer ?",
        "Taking control replaces the current conductor and pauses active play. Continue?",
      ],
      close_question: data.session.assessment
        ? [
            "Fermer maintenant bloque les changements. Les participants ne verront pas la correction. Continuer ?",
            "Closing now stops changes. Participants will not see the correction. Continue?",
          ]
        : [
            "Fermer maintenant bloque les changements et révèle la correction à tous. Continuer ?",
            "Closing now stops changes and reveals the correction to everyone. Continue?",
          ],
      cancel_question: [
        "Annuler retire cette question du score et du départage pour tous. Continuer ?",
        "Cancelling removes this question from everyone’s score and tie-break. Continue?",
      ],
      stop: [
        "Arrêter termine le quiz avec les résultats des seules manches révélées. Continuer ?",
        "Stopping ends the quiz with results from revealed rounds only. Continue?",
      ],
      exclude: [
        "Exclure cette participation bloque sa reconnexion. Continuer ?",
        "Excluding this participant blocks re-entry. Continue?",
      ],
    };
    const confirmation = confirmations[action];
    if (confirmation && !window.confirm(t(...confirmation))) return;
    gate.current = true;
    setBusy(action);
    setFailure(undefined);
    try {
      await quizCommand(action, { ...quizExpected(data), ...extra });
    } catch (e) {
      if (alive.current) setFailure(e);
    } finally {
      if (alive.current) await refresh();
      gate.current = false;
      if (alive.current) setBusy(undefined);
    }
  };
  const openProjection = async () => {
    if (!data || gate.current || stale || !data.control?.canDrive) return;
    const projection = window.open(
      `/quiz/screen/${encodeURIComponent(data.session.id)}`,
      "_blank",
      "popup,width=1280,height=800",
    );
    if (!projection) {
      setFailure(new Error("projection_popup_blocked"));
      return;
    }
    gate.current = true;
    setBusy("claim_projection");
    setFailure(undefined);
    try {
      pairing.current = new AbortController();
      await pairProjectionWindow(
        projection,
        data.session.id,
        async () => {
          const result = await quizCommand(
            "claim_projection",
            quizExpected(data),
          );
          if (!result.projectionToken)
            throw new Error("missing_projection_lease");
          return result.projectionToken;
        },
        pairing.current.signal,
      );
    } catch (e) {
      projection.close();
      if (alive.current) setFailure(e);
    } finally {
      if (alive.current) await refresh();
      gate.current = false;
      if (alive.current) setBusy(undefined);
    }
  };
  const media = (refs: QuizMediaRef[]) => (
    <QuizMedia
      refs={refs}
      sessionKey={data!.session.id}
      actor="organizer"
      phaseScope={String(data!.session.phaseRevision)}
    />
  );
  const timing =
    data?.session.effectiveTiming ?? data?.control?.timing.settings;
  const settings = data?.control?.timing.settings;
  const inherited = (
    field:
      "answerSeconds" | "revealSeconds" | "intermissionSeconds" | "progression",
  ) =>
    data?.control?.timing.overrides[field] === undefined
      ? t("hérité", "inherited")
      : t("exception", "override");
  const commands = data ? availableQuizCommands(data) : [];
  const primaryAction = (
    [
      "claim_driver",
      "open",
      "start",
      "resume",
      "next",
      "close_question",
      "release_hold",
    ] as const
  ).find((action) => commands.includes(action));
  // Launch: a remote game needs no room screen and has no player on stage.
  const remote = data?.session.delivery === "remote";
  const assessment = Boolean(data?.session.assessment);
  const renderCommand = (action: QuizControlAction, primary = false) => (
    <Button
      key={action}
      aria-label={
        action === "pause"
          ? t("Mettre en pause commune", "Pause for everyone")
          : undefined
      }
      disabled={
        Boolean(busy) ||
        stale ||
        (["start", "resume"].includes(action) &&
          !remote &&
          data?.control?.projectionConnected === false)
      }
      className={
        primary
          ? "quiz-primary"
          : ["stop", "cancel_question"].includes(action)
            ? "secondary quiz-danger"
            : "secondary"
      }
      onClick={() => void act(action)}
    >
      {busy === action
        ? t("Commande en cours…", "Command in progress…")
        : t(...labels[action]!)}
    </Button>
  );
  // Rythme libre: nobody conducts, the console follows each run instead.
  if (data?.session.selfPace)
    return (
      <ControlShell>
        <div className="quiz-runtime quiz-control">
          <div className="quiz-console-body">
            {Boolean(error) && <QuizError error={error} retry={refresh} />}
            <QuizSelfConsole
              data={data}
              refresh={refresh}
              stale={stale}
              online={online}
              degraded={degraded}
              updatedAt={updatedAt}
            />
          </div>
        </div>
      </ControlShell>
    );
  const ending =
    data?.session.deadline != null &&
    seconds === 0 &&
    !data.session.paused &&
    !data.session.hold;
  return (
    <ControlShell>
      <div className="quiz-runtime quiz-control">
        <div className="quiz-console-body">
          {!data && !error && (
            <p role="status">{t("Lecture de la partie…", "Loading game…")}</p>
          )}
          {Boolean(error) && <QuizError error={error} retry={refresh} />}
          {Boolean(failure) && <QuizError error={failure} retry={refresh} />}
          {Boolean(presenceError) && (
            <QuizError error={presenceError} retry={refresh} />
          )}
          {data && (
            <>
              <div className="conductor-bar">
                <div className="conductor-state">
                  {data.session.phase === "question" && !data.session.paused ? (
                    <span className="quiz-phase">
                      {t("Réponses ouvertes", "Answers open")}
                    </span>
                  ) : (
                    <QuizPhaseLabel data={data} />
                  )}
                  <Timer
                    seconds={
                      ending || data.session.phase === "finished"
                        ? null
                        : seconds
                    }
                    state={
                      data.session.paused
                        ? "paused"
                        : ending || data.session.phase === "finished"
                          ? "finished"
                          : undefined
                    }
                    label={
                      ending
                        ? t("La phase se termine", "Phase ending")
                        : data.session.phase === "finished"
                          ? t("Partie terminée", "Game finished")
                          : data.session.hold
                            ? t("Affichage maintenu", "Display on hold")
                            : seconds === null &&
                                data.session.phase === "reveal"
                              ? t(
                                  "En attente de la suite",
                                  "Waiting to continue",
                                )
                              : undefined
                    }
                  />
                </div>
                <div className="conductor-actions" data-guide="console-start">
                  {commands.includes("pause") && renderCommand("pause")}
                  {primaryAction && renderCommand(primaryAction, true)}
                </div>
              </div>
              <div className="control-title">
                <h1>
                  {data?.session.title || t("Console du quiz", "Quiz console")}
                </h1>
                {(remote || assessment) && (
                  <p className="control-launch">
                    {[
                      remote ? t("À distance", "Remote") : "",
                      assessment ? t("Évaluation", "Assessment") : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {data.session.phase !== "draft" && (
                  <div className="quiz-actions">
                    {data.control?.canDrive && (
                      <Button
                        className="secondary"
                        data-guide="console-projection"
                        disabled={Boolean(busy) || stale}
                        onClick={() => void openProjection()}
                      >
                        <MonitorUp aria-hidden="true" />
                        {t(
                          "Ouvrir la projection désignée",
                          "Open designated projection",
                        )}
                      </Button>
                    )}
                    <Link
                      to={`/quiz/screen/${data.session.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t("Vue publique seule", "Public view only")}
                    </Link>
                    <HelpLink
                      article="animer-un-quiz"
                      label={t("animer un quiz", "hosting a quiz")}
                    />
                  </div>
                )}
              </div>

              {data.session.phase !== "draft" &&
                data.session.phase !== "finished" &&
                data.control?.canDrive &&
                !remote &&
                data.control.projectionConnected !== undefined && (
                  <p className="control-projection-status" role="status">
                    <span
                      className="control-presence-dot"
                      data-connected={data.control.projectionConnected}
                      aria-hidden="true"
                    />
                    {data.control.projectionConnected
                      ? t("Projection connectée", "Projection connected")
                      : t(
                          "Ouvrez la projection désignée pour démarrer ou reprendre la partie.",
                          "Open the designated projection to start or resume the game.",
                        )}
                  </p>
                )}
              <nav
                className="control-views"
                aria-label={t("Vues de pilotage du quiz", "Quiz control views")}
              >
                <Button
                  className="secondary"
                  aria-pressed={view === "overview"}
                  onClick={() => setView("overview")}
                >
                  <LayoutDashboard aria-hidden="true" />
                  {t("Aperçu", "Overview")}
                </Button>
                <Button
                  className="secondary"
                  data-guide="console-people"
                  aria-pressed={view === "people"}
                  onClick={() => setView("people")}
                >
                  <UsersRound aria-hidden="true" />
                  {t("Participants", "Participants")}{" "}
                  <span>{data.participantCount}</span>
                </Button>
                <Button
                  className="secondary"
                  aria-pressed={view === "answers"}
                  onClick={() => setView("answers")}
                >
                  <ChartNoAxesColumn aria-hidden="true" />
                  {t("Réponses et corrigé", "Answers and corrections")}
                  {Boolean(data.control?.participationRequests?.length) && (
                    <span>{data.control?.participationRequests?.length}</span>
                  )}
                </Button>
              </nav>
              {busy === "claim_projection" && (
                <p role="status">
                  {t(
                    "Appairage en cours. Gardez la projection ouverte.",
                    "Pairing in progress. Keep the projection open.",
                  )}
                </p>
              )}
              {data.session.paused && (
                <p className="control-notice" role="status">
                  {data.session.pauseReason === "presence_lost" && remote
                    ? t(
                        "Présence de la console perdue. Gardez cette page ouverte, puis reprenez la partie.",
                        "Console presence lost. Keep this page open, then resume the game.",
                      )
                    : data.session.pauseReason === "presence_lost"
                      ? t(
                          "Présence de la console ou de la projection perdue. Rétablissez les deux écrans avant de reprendre.",
                          "Console or projection presence lost. Restore both screens before resuming.",
                        )
                      : t(
                          "Le temps et les choix sont conservés pendant la pause.",
                          "Time and choices are preserved during the pause.",
                        )}
                </p>
              )}
              {data.session.interrupted && (
                <p className="control-notice">
                  {t("Partie interrompue.", "Game interrupted.")}
                </p>
              )}

              {data.control &&
                !data.session.archivedAt &&
                (data.session.phase === "finished"
                  ? data.control.canMergeParticipants && view === "people"
                  : data.control.canDrive &&
                    data.session.phase !== "draft" &&
                    (view === "answers" || view === "people")) && (
                  <ParticipationControl
                    key={
                      data.session.phase === "finished" ? "finished" : "active"
                    }
                    requests={
                      view === "answers"
                        ? data.control.participationRequests
                        : undefined
                    }
                    controls={view === "people"}
                    finished={data.session.phase === "finished"}
                    people={data.control.participants
                      .filter((p) => !p.excluded)
                      .map((p) => ({
                        ...p,
                        score: data.leaderboard.find(
                          (entry) => entry.id === p.id,
                        )?.score,
                      }))}
                    latestMergeId={data.control.latestMergeId}
                    serverNow={data.serverNow}
                    run={async (action, payload) => {
                      const reply = await quizCommand(action, {
                        ...quizExpected(data),
                        ...payload,
                      });
                      if (
                        action === "merge_participants" ||
                        action === "undo_participant_merge"
                      )
                        notifyRankingCorrection(data.session.id);
                      if (action !== "preview_participant_merge")
                        await refresh();
                      return reply;
                    }}
                  />
                )}
              <div
                className={
                  view === "overview" ? "conductor-layout" : "control-stack"
                }
              >
                {view !== "people" && (
                  <div className="control-stack">
                    {view === "answers" && (
                      <header className="quiz-panel quiz-response-heading">
                        <h2>{t("Suivi des réponses", "Answer tracking")}</h2>
                        <p>
                          {data.session.roundIndex < 0
                            ? t(
                                "Le suivi commence à la première question.",
                                "Tracking begins with the first question.",
                              )
                            : data.session.phase === "question" ||
                                data.session.phase === "countdown"
                              ? t(
                                  "Le corrigé sera disponible à la fermeture des réponses.",
                                  "The correction will appear when answers close.",
                                )
                              : t(
                                  "Les scores sont calculés à partir des réponses des manches révélées.",
                                  "Scores are calculated from answers in revealed rounds.",
                                )}
                        </p>
                      </header>
                    )}
                    {data.session.roundIndex >= 0 && (
                      <p className="control-metrics">
                        {t("Question", "Question")}{" "}
                        {data.session.roundIndex + 1}/
                        {data.session.questionCount} · {data.responseCount}{" "}
                        {data.responseCount === 1
                          ? t("réponse reçue", "answer received")
                          : t("réponses reçues", "answers received")}
                      </p>
                    )}
                    {data.question && (
                      <section className="quiz-panel">
                        <h2 className="control-question">
                          <bdi>
                            {data.question.text ||
                              t("Question illustrée", "Illustrated question")}
                          </bdi>
                        </h2>
                        {media(data.question.media)}
                        <div className="quiz-choices">
                          {data.question.choices.map((choice, index) => (
                            <div className="quiz-choice" key={choice.id}>
                              <strong>{String.fromCharCode(65 + index)}</strong>
                              <bdi>{choice.text}</bdi>
                              {media(choice.media)}
                            </div>
                          ))}
                          {(data.question.pairs ?? []).map((pair) => (
                            <div className="quiz-choice" key={pair.id}>
                              <strong>=</strong>
                              <bdi>{pair.text}</bdi>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                    {data.control?.cloud && (
                      <section className="quiz-panel control-cloud">
                        <h2>{t("Mots du nuage", "Cloud words")}</h2>
                        <p className="help">
                          {t(
                            "Un mot masqué n’apparaît ni sur l’écran de la salle ni sur les téléphones.",
                            "A hidden word appears neither on the room screen nor on phones.",
                          )}
                        </p>
                        {data.control.cloud.length ? (
                          <ul className="quiz-roster">
                            {data.control.cloud.map((word) => (
                              <li
                                key={word.key}
                                data-hidden={word.hidden || undefined}
                              >
                                <span className="control-cloud-word">
                                  <bdi>{word.text}</bdi>
                                  <small>{word.count}</small>
                                </span>
                                {data.control?.canDrive && (
                                  <Button
                                    className="secondary"
                                    aria-label={
                                      (word.hidden
                                        ? t("Afficher", "Show")
                                        : t("Masquer", "Hide")) +
                                      " " +
                                      word.text
                                    }
                                    aria-pressed={word.hidden}
                                    disabled={Boolean(busy) || stale}
                                    onClick={() =>
                                      void act("hide_cloud_word", {
                                        word: word.text,
                                        hidden: !word.hidden,
                                      })
                                    }
                                  >
                                    {word.hidden
                                      ? t("Afficher", "Show")
                                      : t("Masquer", "Hide")}
                                  </Button>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="help">
                            {t(
                              "Aucun mot reçu pour l’instant.",
                              "No words received yet.",
                            )}
                          </p>
                        )}
                      </section>
                    )}
                    {data.correction && (
                      <QuizCorrectionView
                        correction={data.correction}
                        question={data.question}
                        media={media}
                        answered={data.responseCount}
                        mediaScope={{
                          sessionKey: data.session.id,
                          actor: "organizer",
                        }}
                      />
                    )}

                    {view === "overview" && (
                      <>
                        {data.session.phase === "draft" ? (
                          <Link to={`/app/quiz/prepare/${data.session.id}`}>
                            {t(
                              "Revenir à la préparation",
                              "Return to preparation",
                            )}
                          </Link>
                        ) : (
                          quizCanManageAdmissions(data.session.phase) && (
                            <section
                              className="quiz-panel quiz-control-invite"
                              data-guide="console-invite"
                            >
                              <QRCodeSVG
                                value={`${location.origin}/quiz/join/${encodeURIComponent(data.session.code)}`}
                                size={148}
                                marginSize={4}
                                title={t("Rejoindre le quiz", "Join quiz")}
                              />
                              <div>
                                <h2>
                                  {t(
                                    "Inviter à rejoindre",
                                    "Invite participants",
                                  )}
                                </h2>
                                <p className="quiz-join-code">
                                  <bdi>{data.session.code}</bdi>
                                </p>
                                <Link
                                  to={`/quiz/join/${encodeURIComponent(data.session.code)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {t(
                                    "Lien de participation",
                                    "Participant link",
                                  )}
                                </Link>
                                <CopyValue
                                  label={t("Copier le lien", "Copy link")}
                                  value={`${location.origin}/quiz/join/${encodeURIComponent(data.session.code)}`}
                                />
                                {remote && (
                                  <p className="help">
                                    {t(
                                      "Partagez ce lien dans votre visioconférence : chacun joue sur son écran, sans projection.",
                                      "Share this link in your video call: everyone plays on their own screen, without a projection.",
                                    )}
                                  </p>
                                )}
                              </div>
                            </section>
                          )
                        )}
                        <details className="quiz-panel control-details">
                          <summary>
                            {t("Commandes et durées", "Controls and timing")}
                          </summary>
                          {commands.some(
                            (action) =>
                              action !== primaryAction && action !== "pause",
                          ) && (
                            <div className="quiz-actions">
                              {commands
                                .filter(
                                  (action) =>
                                    action !== primaryAction &&
                                    action !== "pause",
                                )
                                .map((action) => renderCommand(action))}
                            </div>
                          )}
                          <p className="help">
                            {data.control?.canDrive
                              ? t(
                                  "Cette console conduit la partie.",
                                  "This console controls the game.",
                                )
                              : t(
                                  "Une autre console conduit la partie.",
                                  "Another console controls the game.",
                                )}
                          </p>
                          <dl className="quiz-timing">
                            {settings && (
                              <>
                                <div>
                                  <dt>{t("Décompte", "Countdown")}</dt>
                                  <dd>{settings.countdownSeconds} s</dd>
                                </div>
                                <div>
                                  <dt>
                                    {t("Affichage final", "Final display")}
                                  </dt>
                                  <dd>{settings.finalSeconds} s</dd>
                                </div>
                              </>
                            )}
                            {timing && (
                              <>
                                <div>
                                  <dt>{t("Réponse", "Answer")}</dt>
                                  <dd>
                                    {timing.answerSeconds} s ·{" "}
                                    {inherited("answerSeconds")}
                                  </dd>
                                </div>
                                <div>
                                  <dt>{t("Révélation", "Reveal")}</dt>
                                  <dd>
                                    {timing.revealSeconds} s ·{" "}
                                    {inherited("revealSeconds")}
                                  </dd>
                                </div>
                                <div>
                                  <dt>{t("Pause", "Break")}</dt>
                                  <dd>
                                    {timing.intermissionSeconds} s ·{" "}
                                    {inherited("intermissionSeconds")}
                                  </dd>
                                </div>
                                <div>
                                  <dt>{t("Progression", "Progression")}</dt>
                                  <dd>
                                    {timing.progression === "manual"
                                      ? t("Manuelle", "Manual")
                                      : t("Automatique", "Automatic")}{" "}
                                    · {inherited("progression")}
                                  </dd>
                                </div>
                              </>
                            )}
                          </dl>
                        </details>
                        <QuizConnection
                          degraded={degraded}
                          stale={stale}
                          online={online}
                          updatedAt={updatedAt}
                          refresh={refresh}
                        />
                      </>
                    )}
                    {data.control?.canViewResults &&
                      (["results", "finished"].includes(data.session.phase) ||
                        (view === "answers" &&
                          (data.session.roundIndex > 0 ||
                            ["reveal", "intermission"].includes(
                              data.session.phase,
                            )))) && (
                        <QuizResults
                          key={
                            data.session.phase === "finished"
                              ? `${data.session.id}:${data.session.revision}`
                              : data.session.id
                          }
                          sessionId={data.session.id}
                        />
                      )}
                  </div>
                )}
                {view !== "answers" && (
                  <div className="control-stack">
                    <section className="quiz-panel">
                      <h2>
                        {t("Participants", "Participants")}{" "}
                        <small>
                          {data.participantCount}/{data.session.capacity}
                        </small>
                      </h2>
                      <p>
                        {quizAdmissionStatus(data) === "full"
                          ? t("Partie complète", "Game full")
                          : data.session.admissionOpen &&
                              quizCanManageAdmissions(data.session.phase)
                            ? t(
                                "Nouvelles admissions ouvertes",
                                "New admissions open",
                              )
                            : t(
                                "Nouvelles admissions fermées",
                                "New admissions closed",
                              )}
                      </p>
                      {data.control?.canDrive &&
                        quizCanManageAdmissions(data.session.phase) && (
                          <Button
                            className="secondary"
                            disabled={Boolean(busy) || stale}
                            onClick={() =>
                              void act("set_admission", {
                                admissionOpen: !data.session.admissionOpen,
                              })
                            }
                          >
                            {data.session.admissionOpen
                              ? t(
                                  "Fermer les nouvelles admissions",
                                  "Close new admissions",
                                )
                              : t(
                                  "Ouvrir les nouvelles admissions",
                                  "Open new admissions",
                                )}
                          </Button>
                        )}
                      {data.stage && (
                        <p className="quiz-stage-status" role="status">
                          <QuizAvatar
                            avatar={data.stage.participant.avatar}
                            name={data.stage.participant.name}
                          />
                          <span>
                            <bdi>{data.stage.participant.name}</bdi>
                            {" · "}
                            {data.stage.status === "accepted"
                              ? t(
                                  "Sur scène, la salle voit sa partie.",
                                  "On stage, the room sees their game.",
                                )
                              : t(
                                  "Invitation sur scène envoyée, en attente de l’accord sur son téléphone.",
                                  "Stage invitation sent, waiting for consent on their phone.",
                                )}
                          </span>
                        </p>
                      )}
                      <ul className="quiz-roster">
                        {(view === "people"
                          ? data.control?.participants
                          : data.control?.participants.slice(0, 4)
                        )?.map((player) => (
                          <li key={player.id}>
                            <span className="quiz-person">
                              <QuizAvatar
                                avatar={player.avatar}
                                name={player.name}
                              />
                              <bdi>{player.name}</bdi>
                            </span>
                            {view === "people" && !player.excluded && (
                              <Presence
                                {...player}
                                serverNow={data.serverNow}
                              />
                            )}
                            {!player.excluded &&
                              view === "people" &&
                              data.control?.canDrive &&
                              !remote &&
                              !assessment &&
                              data.session.phase !== "draft" &&
                              data.session.phase !== "finished" && (
                                <Button
                                  className="secondary"
                                  aria-label={
                                    (data.stage?.participant.id === player.id
                                      ? t(
                                          "Faire descendre de scène",
                                          "Take off stage",
                                        )
                                      : t("Mettre sur scène", "Put on stage")) +
                                    " " +
                                    player.name
                                  }
                                  disabled={Boolean(busy) || stale}
                                  onClick={() =>
                                    void act("stage", {
                                      participantId:
                                        data.stage?.participant.id === player.id
                                          ? null
                                          : player.id,
                                    })
                                  }
                                >
                                  {data.stage?.participant.id === player.id
                                    ? t("Faire descendre", "Take off stage")
                                    : t("Mettre sur scène", "Put on stage")}
                                </Button>
                              )}
                            {player.excluded ? (
                              <span>{t("Exclu", "Excluded")}</span>
                            ) : (
                              view === "people" &&
                              data.control?.canDrive &&
                              quizCanManageAdmissions(data.session.phase) && (
                                <Button
                                  className="secondary"
                                  aria-label={
                                    t("Exclure", "Exclude") + " " + player.name
                                  }
                                  disabled={Boolean(busy) || stale}
                                  onClick={() =>
                                    void act("exclude", {
                                      participantId: player.id,
                                    })
                                  }
                                >
                                  {t("Exclure", "Exclude")}
                                </Button>
                              )
                            )}
                          </li>
                        ))}
                      </ul>
                      {data.control?.participants.length === 0 && (
                        <p className="help">
                          {t(
                            "Personne n’a encore rejoint le salon.",
                            "Nobody has joined the lobby yet.",
                          )}
                        </p>
                      )}
                      {view === "overview" &&
                        Boolean(data.control?.participants.length) && (
                          <Button
                            className="secondary"
                            onClick={() => setView("people")}
                          >
                            {t(
                              "Voir tous les participants",
                              "View all participants",
                            )}
                          </Button>
                        )}
                      <details className="control-details">
                        <summary>
                          {t("Règles d’admission", "Admission rules")}
                        </summary>{" "}
                        <p className="help">
                          {t(
                            "Vous pouvez ouvrir ou fermer les admissions pendant la partie. Une personne qui arrive peut répondre à la question en cours tant que le temps le permet. Les participants déjà admis peuvent se reconnecter, sauf en cas d’exclusion.",
                            "You can open or close admissions during play. New arrivals can answer the current question while time remains. Admitted participants can reconnect unless excluded.",
                          )}
                        </p>
                      </details>
                    </section>
                    {view === "overview" && (
                      <QuizRanking
                        data={data}
                        podium={["results", "finished"].includes(
                          data.session.phase,
                        )}
                      />
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <Guide
        id="quiz-console"
        active={data?.session.phase === "lobby"}
        remote={remote}
      />
    </ControlShell>
  );
}
