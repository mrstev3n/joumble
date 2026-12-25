import {
  ParticipationControl,
  Presence,
} from "./participation/ParticipationControl.tsx";
import type { ParticipationMergePreview } from "../../shared/participation.ts";
import { ControlShell } from "./organizer-flow/ControlShell.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import {
  CircleCheck,
  Clock3,
  CircleX,
  Circle,
  MonitorPlay,
  Play,
  Flag,
  Archive,
  Copy,
  Users,
  LayoutDashboard,
  ListChecks,
} from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { armSound, arrivalSound, playSound } from "../lib/sound.ts";
import { useSession } from "../lib/session.ts";
import { notifyRankingCorrection } from "../lib/ranking-corrections.ts";
import { command } from "../lib/client.ts";
import {
  Button,
  ErrorNotice,
  Leaderboard,
  Status,
  Field,
  Timer,
} from "../ui/components.tsx";
import type { Command, Pending, TaskProof } from "../../shared/contracts.ts";
import { ProofView } from "./challenge-proof/ProofView.tsx";
import { Avatar } from "../ui/avatar/Avatar.tsx";
import { ExtendTime } from "./organizer-flow/ExtendTime.tsx";
import { Keepsake } from "./keepsake/Keepsake.tsx";
import "./organizer.css";
import "./organizer-flow/control-layout.css";
import { createOperationScope } from "./organizer-flow/operation.ts";
import { participantReviews, reviewIdentity } from "./organizer-flow/review.ts";
import { Guide } from "./help/Guide.tsx";
import { HelpLink } from "./help/HelpLink.tsx";
function Review({
  review,
  proof,
  disabled,
  onReview,
}: {
  review: Pending;
  proof?: TaskProof;
  disabled: boolean;
  onReview: (
    points: number,
    status: "accepted" | "refused",
    feedback: string,
  ) => void;
}) {
  const { t, locale } = useLocale();
  const [points, setPoints] = useState(review.basePoints ?? review.maxPoints);
  const [feedback, setFeedback] = useState(review.feedback);
  const [rejecting, setRejecting] = useState(false);
  const reasons = [
    t("Le travail n’est pas terminé.", "The work is not finished."),
    t("Il manque une preuve à montrer.", "Something to show is missing."),
    t(
      "Ce n’est pas ce que demandait le défi.",
      "This is not what the challenge asked for.",
    ),
  ];
  return (
    <form
      className="review-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) onReview(points, "accepted", feedback);
      }}
    >
      <div className="review-person">
        <Avatar
          avatar={review.avatar}
          name={review.participantName}
          size="md"
        />
        <div>
          <strong>
            <bdi>{review.participantName}</bdi>
          </strong>
          <small>
            {new Date(review.receivedAt).toLocaleTimeString(locale, {
              hour: "2-digit",
              minute: "2-digit",
            })}{" "}
            · {t("Tentative", "Attempt")} {review.attempt}
          </small>
        </div>
      </div>
      <h3>{review.taskTitle}</h3>
      {proof && proof !== "onsite" && (
        <ProofView submissionId={review.id} proof={proof} />
      )}
      <p>
        {t("Points accordés", "Awarded points")} · {points}/{review.maxPoints}
      </p>
      <details className="review-adjust" open={review.status === "accepted"}>
        <summary>
          {t("Points et retour privé", "Points and private feedback")}
        </summary>
        <Field
          label={t("Points accordés", "Points awarded")}
          type="number"
          min={0}
          max={review.maxPoints}
          step={1}
          required
          disabled={disabled}
          value={points}
          onChange={(e) => setPoints(Number(e.target.value))}
        />
        <label className="field">
          <span>
            {t(
              "Retour privé au participant (facultatif)",
              "Private feedback to participant (optional)",
            )}
          </span>
          <textarea
            maxLength={500}
            disabled={disabled}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
        </label>
      </details>
      {rejecting ? (
        <div className="review-reject" role="group">
          <p className="review-reject-title">
            {t(
              "Pourquoi refuser ? Le participant verra ce message.",
              "Why reject? The participant will see this message.",
            )}
          </p>
          <div className="review-reasons">
            {reasons.map((reason) => (
              <button
                key={reason}
                type="button"
                aria-pressed={feedback === reason}
                disabled={disabled}
                onClick={() => setFeedback(reason)}
              >
                {reason}
              </button>
            ))}
          </div>
          <label className="field">
            <span>{t("Motif", "Reason")}</span>
            <textarea
              maxLength={500}
              disabled={disabled}
              value={feedback}
              placeholder={t(
                "Expliquez ce qui manque (facultatif)",
                "Explain what is missing (optional)",
              )}
              onChange={(e) => setFeedback(e.target.value)}
            />
          </label>
          <div className="actions">
            <Button
              className="danger"
              disabled={disabled}
              onClick={() => onReview(0, "refused", feedback.trim())}
            >
              {t("Refuser le défi", "Reject challenge")}
            </Button>
            <Button
              className="text-button"
              disabled={disabled}
              onClick={() => setRejecting(false)}
            >
              {t("Annuler", "Cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <Button type="submit" disabled={disabled}>
            {review.status === "accepted"
              ? t("Corriger", "Update")
              : t("Valider", "Accept")}
          </Button>
          <Button
            className="text-button"
            disabled={disabled}
            onClick={() => setRejecting(true)}
          >
            {t("Refuser", "Reject")}
          </Button>
        </div>
      )}
    </form>
  );
}
export default function SessionControl() {
  const { key } = useParams();
  return <SessionPanel key={key} sessionKey={key} />;
}
function SessionPanel({ sessionKey }: { sessionKey: string | undefined }) {
  const { t } = useLocale();
  const { data, error, connected, refresh, seconds } = useSession(
    sessionKey,
    "organizer",
  );
  const [busy, setBusy] = useState(false);
  /** The request being decided: only its card waits, the others stay still. */
  const [deciding, setDeciding] = useState<string>();
  const [confirmStop, setConfirmStop] = useState(false);
  const [actionError, setActionError] = useState<unknown>();
  const [showAccepted, setShowAccepted] = useState(false);
  const [chosenView, setView] = useState<
    "overview" | "participants" | "reviews"
  >();
  const [focusReview, setFocusReview] = useState<string>();
  const [copyOutcome, setCopyOutcome] = useState<"copied" | "failed">();
  const scope = useRef(createOperationScope());
  useEffect(() => armSound("organizer"), []);
  const players = useRef<number>();
  const playerCount = data?.participants?.length ?? data?.leaderboard.length;
  useEffect(() => {
    if (playerCount === undefined) return;
    if (data?.session.state === "lobby")
      arrivalSound(players.current, playerCount, "organizer");
    players.current = playerCount;
  }, [playerCount, data?.session.state]);
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    return () => current.dispose();
  }, []);
  const run = async (
    action: Command,
    payload: Record<string, unknown> = {},
  ) => {
    if (!data || error) return false;
    const current = scope.current;
    return current.run(
      async () => {
        setBusy(true);
        setActionError(undefined);
        try {
          await command(action, { sessionId: data.session.id, ...payload });
        } catch (e) {
          // Reconcile business conflicts and ambiguous transport failures before retry.
          if (current.active) await refresh();
          throw e;
        }
        if (current.active && action !== "archive_session") await refresh();
      },
      {
        success: () => {
          if (action === "archive_session") location.assign("/app");
        },
        error: setActionError,
        settled: () => setBusy(false),
      },
    );
  };
  const byPerson = useMemo(
    () => participantReviews(data?.reviews),
    [data?.reviews],
  );
  const disabled = busy || Boolean(error);
  const pending = data?.reviews?.filter((x) => x.status === "pending") || [];
  const reviews =
    data?.reviews?.filter(
      (x) =>
        x.status === "pending" || (showAccepted && x.status === "accepted"),
    ) || [];
  const state = data?.session.state;
  const joinUrl = data ? location.origin + "/join/" + data.session.code : "";
  const view = chosenView ?? (state === "review" ? "reviews" : "overview");
  const editable = state === "running" || state === "review";
  const openReview = (item: Pending) => {
    setFocusReview(item.id);
    setShowAccepted(item.status === "accepted");
    setView("reviews");
  };
  useEffect(() => {
    if (view === "reviews" && focusReview) {
      document.getElementById("review-" + focusReview)?.focus();
      setFocusReview(undefined);
    }
  }, [view, focusReview]);

  return (
    <ControlShell>
      <div className="organizer organizer-control">
        {Boolean(error) && (
          <ErrorNotice error={error} retry={() => void refresh()} />
        )}
        {!data && !error && (
          <p role="status">{t("Chargement de la partie…", "Loading game…")}</p>
        )}
        {data && (
          <>
            <div
              className="conductor-bar"
              aria-label={t("Conduite de la partie", "Game controls")}
            >
              <div className="conductor-state">
                <Status state={data.session.state} />
                <Timer
                  seconds={
                    state === "running" && seconds !== 0 ? seconds : null
                  }
                  plannedSeconds={
                    state === "lobby" || state === "draft"
                      ? data.session.durationMinutes * 60
                      : undefined
                  }
                  state={
                    (state === "running" && seconds === 0) ||
                    state === "review" ||
                    state === "finished"
                      ? "finished"
                      : undefined
                  }
                  label={
                    state === "running" && seconds === 0
                      ? t("La phase se termine", "Phase ending")
                      : state === "finished"
                        ? t("Partie terminée", "Game finished")
                        : undefined
                  }
                />
              </div>
              <div className="conductor-actions">
                {state === "running" && (
                  <ExtendTime
                    disabled={disabled || seconds === 0}
                    endsAt={data.session.endsAt}
                    onExtend={(minutes) => run("extend", { minutes })}
                  />
                )}
                {state === "draft" && (
                  <Button disabled={disabled} onClick={() => void run("open")}>
                    <Play size={17} />
                    {t("Ouvrir le salon", "Open lobby")}
                  </Button>
                )}
                {state === "lobby" && (
                  <Button
                    data-guide="console-start"
                    disabled={disabled}
                    onClick={() => void run("start")}
                  >
                    <Play size={17} />
                    {t("Démarrer la partie", "Start game")}
                  </Button>
                )}
                {state === "running" &&
                  (confirmStop ? (
                    <span className="conductor-confirm" role="group">
                      <span>
                        {t(
                          "Plus aucun défi ne pourra être envoyé.",
                          "No more challenges can be sent.",
                        )}
                      </span>
                      <Button
                        disabled={disabled}
                        onClick={() => {
                          setConfirmStop(false);
                          void run("stop");
                        }}
                      >
                        {t("Fermer maintenant", "Close now")}
                      </Button>
                      <Button
                        className="text-button"
                        onClick={() => setConfirmStop(false)}
                      >
                        {t("Annuler", "Cancel")}
                      </Button>
                    </span>
                  ) : (
                    <Button
                      disabled={disabled}
                      onClick={() => setConfirmStop(true)}
                    >
                      {t("Fermer les soumissions", "Close submissions")}
                    </Button>
                  ))}
                {state === "review" && (
                  <Button
                    disabled={disabled || !data.reviews || pending.length > 0}
                    onClick={() => {
                      if (
                        window.confirm(
                          t(
                            "Publier les résultats définitifs ? Les points et les retours ne pourront plus être corrigés.",
                            "Publish final results? Points and feedback can no longer be corrected.",
                          ),
                        )
                      )
                        void run("finalize");
                    }}
                  >
                    <Flag size={17} />
                    {t("Publier les résultats", "Publish results")}
                  </Button>
                )}
                {state === "finished" && (
                  <Keepsake
                    title={data.session.title}
                    scores={data.leaderboard}
                  />
                )}
                {state === "finished" && (
                  <Button
                    className="secondary"
                    disabled={disabled}
                    onClick={() => void run("archive_session")}
                  >
                    <Archive size={17} />
                    {t("Archiver", "Archive")}
                  </Button>
                )}
              </div>
            </div>
            <header className="control-title">
              <h1>{data.session.title}</h1>
              <Link
                className="button secondary"
                data-guide="console-projection"
                to={"/screen/" + data.session.id}
                target="_blank"
                rel="noreferrer"
              >
                <MonitorPlay size={18} />
                {t("Ouvrir la projection", "Open projection")}
              </Link>
              <HelpLink
                article="animer-des-defis"
                label={t("animer des défis", "hosting challenges")}
              />
            </header>
            {Boolean(actionError) && <ErrorNotice error={actionError} />}
            {/* Announced without pushing the page down while it lasts. */}
            <p role="status" className="visually-hidden">
              {busy ? t("Action en cours…", "Action in progress…") : ""}
            </p>
            <nav
              className="control-views"
              aria-label={t("Vues du pilotage", "Control views")}
            >
              <Button
                className="secondary"
                aria-pressed={view === "overview"}
                onClick={() => setView("overview")}
              >
                <LayoutDashboard size={16} />
                {t("Aperçu", "Overview")}
              </Button>
              <Button
                className="secondary"
                aria-pressed={view === "participants"}
                onClick={() => setView("participants")}
              >
                <Users size={16} />
                {t("Participants", "Participants")} ({data.leaderboard.length})
              </Button>
              <Button
                className="secondary"
                data-guide="console-reviews"
                aria-pressed={view === "reviews"}
                onClick={() => setView("reviews")}
              >
                <ListChecks size={16} />
                {t("Validations", "Reviews")}
                {data.reviews &&
                  ` (${pending.length + (data.participationRequests?.length ?? 0)})`}
              </Button>
            </nav>
            {state === "review" && (
              <p className="control-notice">
                {pending.length
                  ? t(
                      "Traitez les demandes en attente avant de publier. ",
                      "Resolve pending reviews before publishing. ",
                    )
                  : ""}
                {t(
                  "Publier rend le classement définitif et ferme les corrections.",
                  "Publishing makes the leaderboard final and closes reviews. This action cannot be undone.",
                )}
              </p>
            )}
            {view === "overview" && (
              <div className="conductor-layout">
                <div className="control-stack">
                  {(state === "lobby" || state === "running") && (
                    <section
                      className="control-invite control-panel"
                      data-guide="console-invite"
                    >
                      <QRCodeSVG
                        value={joinUrl}
                        size={112}
                        marginSize={4}
                        title={t("Lien de participation", "Join link")}
                      />
                      <div>
                        <h2>{t("Rejoindre la partie", "Join game")}</h2>
                        <strong className="join-code">
                          {data.session.code}
                        </strong>
                        <div className="conductor-actions">
                          <a href={joinUrl} target="_blank" rel="noreferrer">
                            {t("Ouvrir le lien", "Open link")}
                          </a>
                          <Button
                            className="secondary"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(joinUrl);
                                setCopyOutcome("copied");
                              } catch {
                                setCopyOutcome("failed");
                              }
                            }}
                          >
                            <Copy size={16} />
                            {t("Copier le lien", "Copy link")}
                          </Button>
                        </div>
                        {copyOutcome && (
                          <small role="status">
                            {copyOutcome === "copied"
                              ? t("Lien copié.", "Link copied.")
                              : t(
                                  "La copie a échoué. Utilisez le lien de participation.",
                                  "Copy failed. Use the join link.",
                                )}
                          </small>
                        )}
                      </div>
                    </section>
                  )}
                  <section className="control-panel">
                    <h2>
                      {t("Défis", "Challenges")} ({data.session.tasks.length})
                    </h2>
                    <ol className="control-list">
                      {data.session.tasks.map((task) => (
                        <li key={task.id}>
                          <span>{task.title}</span>
                          <strong>{task.points} pts</strong>
                        </li>
                      ))}
                    </ol>
                    {state === "draft" && (
                      <Button
                        className="text-button"
                        disabled={disabled}
                        onClick={() => void run("archive_session")}
                      >
                        <Archive size={16} />
                        {t("Archiver la partie", "Archive game")}
                      </Button>
                    )}
                  </section>
                </div>
                <section className="control-panel">
                  <h2>
                    {state === "finished"
                      ? t("Classement final", "Final ranking")
                      : state === "lobby" || state === "draft"
                        ? t("Participants", "Participants")
                        : t("Classement provisoire", "Provisional leaderboard")}
                  </h2>
                  <Leaderboard scores={data.leaderboard} />
                  <p className="help">
                    {!connected && state !== "finished"
                      ? t("Reconnexion en cours.", "Reconnecting.")
                      : state === "finished"
                        ? t(
                            "Les corrections sont closes. Les résultats sont définitifs.",
                            "Reviews are closed. Results are final.",
                          )
                        : data.session.speedBonus
                          ? t(
                              "Le bonus de rapidité suit l’ordre de soumission.",
                              "The speed bonus follows submission order.",
                            )
                          : t(
                              "Le classement suit les points accordés.",
                              "Ranking is based on awarded points.",
                            )}
                  </p>
                </section>
              </div>
            )}
            {data.reviews &&
              (view === "participants" ||
                (view === "reviews" && state !== "finished")) &&
              state !== "draft" &&
              !data.session.archivedAt && (
                <ParticipationControl
                  key={state === "finished" ? "finished" : "active"}
                  requests={
                    view === "reviews" ? data.participationRequests : undefined
                  }
                  controls={view === "participants"}
                  finished={state === "finished"}
                  people={data.leaderboard}
                  latestMergeId={data.latestMergeId}
                  serverNow={data.serverNow}
                  run={async (action, payload) => {
                    const reply = await command<{
                      mergePreview?: ParticipationMergePreview;
                    }>(action, { sessionId: data.session.id, ...payload });
                    if (
                      action === "merge_participants" ||
                      action === "undo_participant_merge"
                    )
                      notifyRankingCorrection(data.session.id);
                    if (action !== "preview_participant_merge") await refresh();
                    return reply;
                  }}
                />
              )}
            {view === "participants" && (
              <section
                aria-label={t("Suivi des participants", "Participant progress")}
                className="control-people"
              >
                {!data.leaderboard.length && (
                  <p>
                    {t(
                      "Les participants apparaîtront ici.",
                      "Participants will appear here.",
                    )}
                  </p>
                )}
                {data.leaderboard.map((person) => {
                  const latest = byPerson?.get(person.id);
                  const accepted = [...(latest?.values() ?? [])].filter(
                    (item) => item.status === "accepted",
                  ).length;
                  return (
                    <article key={person.id} className="control-panel">
                      <div className="control-person">
                        <Avatar
                          avatar={person.avatar}
                          name={person.name}
                          size="md"
                        />
                        <div>
                          <h2>
                            <bdi>{person.name}</bdi>
                          </h2>
                          <small>
                            #{person.rank} · {person.score} pts
                            {byPerson && (
                              <>
                                {" "}
                                · {accepted}/{data.session.tasks.length}{" "}
                                {t("défis validés", "challenges approved")}
                              </>
                            )}
                          </small>
                        </div>
                      </div>
                      <Presence
                        {...data.participants?.find((p) => p.id === person.id)}
                        serverNow={data.serverNow}
                      />
                      {byPerson ? (
                        <ul className="control-list">
                          {data.session.tasks.map((task) => {
                            const item = latest?.get(task.id);
                            const icon =
                              item?.status === "accepted" ? (
                                <CircleCheck />
                              ) : item?.status === "pending" ? (
                                <Clock3 />
                              ) : item?.status === "refused" ? (
                                <CircleX />
                              ) : (
                                <Circle />
                              );
                            const label =
                              item?.status === "accepted"
                                ? t("Validé", "Approved")
                                : item?.status === "pending"
                                  ? t("En attente", "Pending")
                                  : item?.status === "refused"
                                    ? t("Refusé", "Declined")
                                    : t("Non soumis", "Not submitted");
                            return (
                              <li key={task.id}>
                                <span className="control-task">
                                  <span
                                    aria-hidden="true"
                                    data-state={item?.status}
                                  >
                                    {icon}
                                  </span>
                                  <span>
                                    {task.title}
                                    <small>{label}</small>
                                  </span>
                                </span>
                                {editable &&
                                item &&
                                item.status !== "refused" ? (
                                  <Button
                                    className="secondary"
                                    onClick={() => openReview(item)}
                                  >
                                    {item.status === "accepted"
                                      ? t("Corriger", "Amend")
                                      : t("Vérifier", "Review")}
                                  </Button>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="help">
                          {t(
                            "Le détail par personne est indisponible. Retrouvez les demandes dans Validations.",
                            "Individual progress is unavailable. Requests are listed in Reviews.",
                          )}
                        </p>
                      )}
                    </article>
                  );
                })}
              </section>
            )}
            {view === "reviews" && (
              <section
                aria-label={t("Demandes de validation", "Review requests")}
              >
                {editable && (
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={showAccepted}
                      onChange={(e) => setShowAccepted(e.target.checked)}
                    />
                    {t(
                      "Afficher les validations à corriger",
                      "Show accepted work for correction",
                    )}
                  </label>
                )}
                {editable && reviews.length ? (
                  <div className="control-people control-reviews">
                    {reviews.map((r) => (
                      <div
                        key={reviewIdentity(r)}
                        id={"review-" + r.id}
                        className="control-review"
                        tabIndex={-1}
                      >
                        <Review
                          review={r}
                          proof={
                            data.session.tasks.find((x) => x.id === r.taskId)
                              ?.proof
                          }
                          disabled={
                            Boolean(error) || (busy && deciding === r.id)
                          }
                          onReview={(points, status, feedback) => {
                            if (busy) return;
                            playSound("stamp", "organizer");
                            setDeciding(r.id);
                            void run("evaluate", {
                              submissionId: r.id,
                              points,
                              status,
                              feedback,
                            }).finally(() => setDeciding(undefined));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="control-panel">
                    <p>
                      {!data.reviews && state !== "finished"
                        ? t(
                            "Les demandes sont indisponibles. Actualisez avant de poursuivre.",
                            "Requests are unavailable. Refresh before continuing.",
                          )
                        : state === "finished"
                          ? t(
                              "Les corrections sont closes. Les résultats sont définitifs.",
                              "Reviews are closed. Results are final.",
                            )
                          : t(
                              "Aucune demande en attente.",
                              "No pending requests.",
                            )}
                    </p>
                    {!data.reviews && state !== "finished" && (
                      <Button
                        className="secondary"
                        disabled={busy}
                        onClick={() => void refresh()}
                      >
                        {t("Actualiser", "Refresh")}
                      </Button>
                    )}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
      <Guide id="challenge-console" active={data?.session.state === "lobby"} />
    </ControlShell>
  );
}
