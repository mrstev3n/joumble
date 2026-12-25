import {
  RecoveryForm,
  ReturnCode,
  useParticipantPresence,
  type ParticipationCommand,
} from "./participation/Recovery.tsx";
import type { ParticipationRecovery } from "../../shared/participation.ts";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useNavigate, useParams, Link } from "react-router";
import {
  CheckCircle2,
  RotateCcw,
  Clock,
  ArrowRight,
  MessageSquareText,
  QrCode,
} from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { LegalNote } from "../ui/LegalNote.tsx";
import {
  api,
  ApiError,
  ensureParticipant,
  command,
  appConfig,
  token,
} from "../lib/client.ts";
import { HumanCheck } from "../ui/HumanCheck.tsx";
import { useSession } from "../lib/session.ts";
import {
  Brand,
  Languages,
  Button,
  Field,
  ErrorNotice,
  LocalNotice,
  Status,
  Leaderboard,
  Timer,
} from "../ui/components.tsx";
import type { Snapshot } from "../../shared/contracts.ts";
import { quizSnapshot } from "../lib/quiz-client.ts";
import {
  canSubmit,
  createActionGate,
  createSessionLookup,
  reopenParticipation,
} from "./participant-flow/state.ts";
import { Avatar, AvatarPicker } from "../ui/avatar/Avatar.tsx";
import { randomAvatar, type AvatarValue } from "../../shared/avatar.ts";
import { useTimeAdded } from "../lib/time-added.ts";
import { Keepsake } from "./keepsake/Keepsake.tsx";
import { armSound, playSound } from "../lib/sound.ts";
import { SoundPrompt } from "../ui/SoundPrompt.tsx";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { HelpLink } from "./help/HelpLink.tsx";
import { Guide } from "./help/Guide.tsx";
import { useReviewNotices } from "./participant-flow/review-notices.ts";
import { ReviewNoticeCard } from "./participant-flow/ReviewNotice.tsx";
import { ChallengeImage } from "./challenge-image/ChallengeImage.tsx";
import { ProofForm, type ProofPayload } from "./challenge-proof/ProofForm.tsx";
import "./quiz-play/quiz-theme.css";
import "./participant.css";

const recoverChallenge: ParticipationCommand = (action, payload) =>
  command(action, payload, "participant");

/** Where the code lives in the room: a small drawing of the projected screen,
 * then the same instruction in words for every reader. */
function JoinScreenHint() {
  const { t } = useLocale();
  return (
    <figure className="join-screen-hint">
      <div className="join-screen" aria-hidden="true">
        <span className="join-screen-title">
          {t("Écran de la salle", "Room screen")}
        </span>
        <div className="join-screen-access">
          <span className="join-screen-qr">
            <QrCode size={44} strokeWidth={1.5} />
          </span>
          <span className="join-screen-code">
            <small>{t("Code", "Code")}</small>
            AB12CD34
          </span>
        </div>
      </div>
      <figcaption>
        {t(
          "Le code et le QR code sont affichés ensemble. Avec le QR code, l’appareil photo du téléphone ouvre directement la partie.",
          "The code and the QR code are shown together. Scanning the QR code with the phone camera opens the game directly.",
        )}
      </figcaption>
    </figure>
  );
}

export function Join() {
  const { code } = useParams();
  return <JoinForm key={code || ""} initialCode={code || ""} />;
}
function JoinForm({ initialCode }: { initialCode: string }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [lookup] = useState(() =>
    createSessionLookup(async (code) => {
      try {
        return await api<Snapshot>("/projection/" + encodeURIComponent(code));
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "not_found")
          throw error;
        // Codes are dispatched only after an explicit public lookup. Legacy stays intact.
        await quizSnapshot(code, "projection");
        if (active.current && lookup.getSnapshot().code === code)
          navigate("/quiz/join/" + encodeURIComponent(code), { replace: true });
        throw error;
      }
    }, initialCode),
  );
  const {
    code,
    preview,
    status,
    error: lookupError,
  } = useSyncExternalStore(
    lookup.subscribe,
    lookup.getSnapshot,
    lookup.getSnapshot,
  );
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<AvatarValue>(randomAvatar);
  const [recovery, setRecovery] = useState<{
    name: string;
    sessionId: string;
  }>();
  const recoverNavigate = useCallback(() => {
    if (active.current && recovery) navigate("/play/" + recovery.sessionId);
  }, [navigate, recovery]);

  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [actions] = useState(createActionGate);
  useEffect(() => armSound("player"), []);
  const active = useRef(true);
  const [captcha, setCaptcha] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [needsIdentity, setNeedsIdentity] = useState(true);
  const protectedJoin =
    appConfig().mode !== "local" &&
    Boolean(appConfig().turnstileSiteKey) &&
    needsIdentity;
  useEffect(() => {
    active.current = true;
    void token("participant")
      .then((value) => {
        if (active.current) setNeedsIdentity(!value);
      })
      .catch((error) => {
        if (active.current) setError(error);
      });
    if (initialCode) {
      void lookup.search(initialCode);
      void token("participant")
        .then(async (access) => {
          if (!access || !active.current) return;
          const own = await api<Snapshot>(
            "/sessions/" + encodeURIComponent(initialCode),
            {},
            "participant",
          );
          if (!active.current || !own.participant) return;
          const seat = own.participant;
          try {
            await reopenParticipation(
              () =>
                command(
                  "participant_presence",
                  { sessionId: own.session.id },
                  "participant",
                ),
              () =>
                command(
                  "join",
                  { code: own.session.code, name: seat.name },
                  "participant",
                ),
            );
          } catch (error) {
            // Re-admission refused (full, admissions closed): the entry form says why.
            if (active.current) setError(error);
            return;
          }
          if (active.current)
            navigate("/play/" + own.session.id, { replace: true });
        })
        .catch(() => {
          // Missing identity or membership leaves the regular entry form available.
        });
    }
    return () => {
      active.current = false;
      lookup.invalidate();
    };
  }, [initialCode, lookup, navigate]);
  const check = () => {
    setError(undefined);
    const nextCode = code.trim();
    if (nextCode && nextCode !== initialCode) {
      navigate("/join/" + encodeURIComponent(nextCode), { replace: true });
      return;
    }
    return lookup.search(nextCode);
  };
  const join = () =>
    actions.run(async () => {
      const current = lookup.getSnapshot();
      if (
        current.status !== "ready" ||
        !current.preview ||
        !["lobby", "running", "review"].includes(current.preview.session.state)
      )
        return;
      setBusy(true);
      setError(undefined);
      try {
        await ensureParticipant(captcha || undefined, current.code);
        if (!active.current || recovery) return;
        setNeedsIdentity(false);
        const result = await command<{
          sessionId: string;
          participantId?: string;
          recovery?: ParticipationRecovery;
        }>(
          "join",
          {
            code: current.code,
            name,
            ...(current.preview.session.state === "review" ? {} : { avatar }),
          },
          "participant",
        );
        if (!active.current) return;
        if (result.recovery?.state === "name_taken") {
          setRecovery({
            name: result.recovery.name ?? name,
            sessionId: result.sessionId,
          });
          return;
        }
        if (!result.participantId) throw new Error("missing_session_receipt");
        playSound("entrance", "player");
        navigate("/play/" + result.sessionId);
      } catch (e) {
        if (!active.current) return;
        setError(e);
        playSound("error", "player");
        setCaptcha("");
        setCaptchaAttempt((value) => value + 1);
      } finally {
        if (active.current) setBusy(false);
      }
    });
  const joinOpen =
    preview && ["lobby", "running"].includes(preview.session.state);
  const reviewRecovery = preview?.session.state === "review";
  const formId = useId();
  // Arriving from the room's QR code: one screen, name and avatar, then in.
  const quickEntry = Boolean(preview && joinOpen && !recovery);
  return (
    <div
      className="participant-surface play-surface quiz-theme"
      data-theme="light"
    >
      <LocalNotice />
      <header className="simple-header play-header">
        <Brand />
        <Languages />
      </header>
      <main
        className="play-stage joumble-join"
        data-quick={quickEntry || undefined}
      >
        <form
          className="join-form"
          id={formId}
          aria-busy={busy || status === "loading"}
          onSubmit={(e) => {
            e.preventDefault();
            if (busy || status === "loading") return;
            if (!preview) return void check();
            void join();
          }}
        >
          <div className="join-form-heading">
            <h1 dir="auto">
              {preview
                ? preview.session.title
                : t("Rejoindre une partie", "Join a game")}
            </h1>
            {preview && (
              <div className="join-preview-meta">
                <span>
                  {t("Code", "Code")} <bdi>{preview.session.code}</bdi>
                </span>
                <Button
                  className="text-button join-change-code"
                  disabled={busy}
                  onClick={() => {
                    lookup.reset(code);
                    setRecovery(undefined);
                    setError(undefined);
                  }}
                >
                  {t("Changer", "Change")}
                </Button>
              </div>
            )}
          </div>
          {Boolean(error) && <ErrorNotice error={error} />}
          {status === "error" && (
            <ErrorNotice error={lookupError} retry={() => void check()} />
          )}
          {preview ? (
            <>
              {!joinOpen && (
                <div className="notice warning" role="status">
                  {reviewRecovery
                    ? t(
                        "Les défis sont terminés. Saisissez votre pseudo pour retrouver votre participation.",
                        "The challenges have ended. Enter your display name to recover your participation.",
                      )
                    : t(
                        "Cette partie n’accepte plus de participation. Vous pouvez essayer un autre code.",
                        "This game is no longer accepting participants. You can try another code.",
                      )}
                </div>
              )}
              {recovery ? (
                <RecoveryForm
                  {...recovery}
                  run={recoverChallenge}
                  onNewName={() => setRecovery(undefined)}
                  onRecovered={recoverNavigate}
                />
              ) : quickEntry ? (
                <AvatarPicker
                  compact
                  value={avatar}
                  onChange={setAvatar}
                  name={name}
                  disabled={busy}
                >
                  <Field
                    label={t("Votre pseudo", "Your display name")}
                    hint={t(
                      "Visible par toute la salle",
                      "Shown to the whole room",
                    )}
                    autoComplete="nickname"
                    maxLength={50}
                    required
                    disabled={busy}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </AvatarPicker>
              ) : (
                <Field
                  label={t("Votre pseudo", "Your display name")}
                  autoComplete="nickname"
                  maxLength={50}
                  required
                  disabled={busy}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
              {!reviewRecovery && <LegalNote kind="participant" />}
              {protectedJoin && (
                <HumanCheck key={captchaAttempt} onToken={setCaptcha} />
              )}
            </>
          ) : (
            <>
              <p className="join-lead">
                {t(
                  "Saisissez le code affiché sur l’écran de la salle.",
                  "Enter the code shown on the room’s screen.",
                )}
              </p>
              <Field
                className="join-code-input"
                label={t("Code de la partie", "Game code")}
                maxLength={40}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                required
                value={code}
                onChange={(e) => {
                  lookup.reset(e.target.value.toUpperCase());
                  setError(undefined);
                }}
                placeholder="AB12CD34"
              />
              {status === "loading" && (
                <p className="help" role="status">
                  {t("Recherche de la partie…", "Looking up the game…")}
                </p>
              )}
              <JoinScreenHint />
              <p className="join-organizer">
                {t("Vous animez la partie ?", "Running the game?")}{" "}
                <Link to="/login">{t("Se connecter", "Sign in")}</Link>
              </p>
            </>
          )}
        </form>
      </main>
      {!recovery && (
        <div className="play-action-bar">
          {preview ? (
            <Button
              type="submit"
              form={formId}
              className="large"
              disabled={
                busy ||
                (protectedJoin && !captcha) ||
                (!joinOpen && !reviewRecovery) ||
                !name.trim()
              }
            >
              {busy
                ? t("Connexion…", "Joining…")
                : reviewRecovery
                  ? t("Retrouver ma participation", "Recover my participation")
                  : t("Entrer dans la partie", "Enter the game")}
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="submit"
              form={formId}
              className="large"
              disabled={busy || status === "loading" || !code.trim()}
            >
              {status === "loading"
                ? t("Recherche…", "Searching…")
                : t("Continuer", "Continue")}
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default function Participant() {
  const { key } = useParams();
  return <ParticipantSession key={key} sessionKey={key} />;
}
function ParticipantSession({
  sessionKey,
}: {
  sessionKey: string | undefined;
}) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { data, error, refresh, seconds, connected } = useSession(
    sessionKey,
    "participant",
  );
  const [busy, setBusy] = useState<string>();
  const [actionError, setActionError] = useState<unknown>();
  const [showBoard, setShowBoard] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [actions] = useState(createActionGate);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const submit = (taskId: string, proof?: ProofPayload) =>
    actions.run(async () => {
      if (!data?.participant || !canSubmit(data, seconds)) return;
      setBusy(taskId);
      setActionError(undefined);
      try {
        await command(
          "submit",
          {
            sessionId: data.session.id,
            participantId: data.participant.id,
            taskId,
            ...proof,
          },
          "participant",
        );
        if (active.current) await refresh();
      } catch (e) {
        if (active.current) setActionError(e);
      } finally {
        if (active.current) setBusy(undefined);
      }
    });
  const leave = () =>
    actions.run(async () => {
      if (!data?.participant) return;
      setBusy("leave");
      setActionError(undefined);
      try {
        await command(
          "leave",
          { sessionId: data.session.id, participantId: data.participant.id },
          "participant",
        );
        if (active.current) navigate("/");
      } catch (error) {
        if (active.current) setActionError(error);
      } finally {
        if (active.current) setBusy(undefined);
      }
    });
  const p = data?.participant;
  const accessRecovery = Boolean(
    (data && !p) ||
    (!data &&
      error instanceof ApiError &&
      ["unauthenticated", "forbidden"].includes(error.code)),
  );
  const bonusPoints = p
    ? Math.max(
        0,
        p.score -
          p.submissions
            .filter((x) => x.status === "accepted")
            .reduce((sum, x) => sum + (x.basePoints || 0), 0),
      )
    : 0;
  const finished = data?.session.state === "finished";
  useParticipantPresence(
    data?.session.id,
    Boolean(p && !error && !finished),
    recoverChallenge,
    refresh,
    Boolean(p?.returnCode),
  );
  const boardVisible = finished || showBoard;
  const rank = data?.leaderboard.find((score) => score.id === p?.id)?.rank;
  const accepted = new Set(
    p?.submissions
      .filter((item) => item.status === "accepted")
      .map((item) => item.taskId),
  ).size;
  const inLobby = data?.session.state === "lobby";
  const added = useTimeAdded(data?.session.endsAt);
  const reviews = useReviewNotices(
    data?.session.id,
    p?.submissions,
    data?.session.tasks,
  );
  useEffect(() => armSound("player"), []);
  const showTask = (taskId: string) => {
    setShowBoard(false);
    window.setTimeout(() => {
      const card = document.getElementById("task-" + taskId);
      card?.scrollIntoView({ block: "center", behavior: "smooth" });
      card?.focus({ preventScroll: true });
    }, 60);
  };
  const decisions = (p?.submissions ?? [])
    .filter((s) => s.status !== "pending")
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
  const requestLabel = (refused: boolean) =>
    refused
      ? t("Demander une nouvelle validation", "Request another review")
      : t("Demander une validation", "Request review");
  return (
    <div
      className="participant-surface play-surface quiz-theme"
      data-theme="light"
    >
      <LocalNotice />
      {data && p ? (
        <header className="play-bar challenge-status-bar">
          <div className="play-bar-figures">
            <Status state={data.session.state} />
            <Timer
              seconds={finished ? null : seconds}
              state={finished ? "finished" : undefined}
              plannedSeconds={data.session.durationMinutes * 60}
              label={
                finished
                  ? t("Partie terminée", "Game finished")
                  : seconds === null
                    ? t("En attente du départ", "Waiting to start")
                    : undefined
              }
            />
            {added !== null && (
              <span className="play-time-added" role="status">
                {t(`+${added} min ajoutées`, `+${added} min added`)}
              </span>
            )}
            <p className="play-bar-score" hidden={inLobby}>
              <strong className="play-score-value">
                {p.score}
                <small>{p.score === 1 ? " pt" : " pts"}</small>
              </strong>
              <span id="participant-score-label">
                {finished
                  ? t("Votre score final", "Your final score")
                  : t("Votre score", "Your score")}
              </span>
            </p>
          </div>
        </header>
      ) : (
        <header className="simple-header play-header">
          <Brand />
          <Languages />
        </header>
      )}
      <main className="play-stage joumble-participant">
        {Boolean(error) && !accessRecovery && (
          <ErrorNotice error={error} retry={() => void refresh()} />
        )}
        {!data && !error && (
          <p className="notice" role="status">
            {t("Chargement de votre partie…", "Loading your game…")}
          </p>
        )}
        {accessRecovery && (
          <section className="play-recovery" role={error ? "alert" : undefined}>
            <span className="play-eyebrow">
              {t("Votre accès", "Your access")}
            </span>
            <h1>
              {t("Retrouvez votre participation", "Resume your participation")}
            </h1>
            <p>
              {t(
                "Votre participation n’est pas accessible ici. Reprenez le lien ou le code partagé par l’organisateur, avec le navigateur utilisé pour rejoindre la partie.",
                "Your participation is not accessible here. Use the organizer’s link or code in the browser you used to join the game.",
              )}
            </p>
            <p>
              {t(
                "Si l’identité de ce navigateur a été perdue, retrouver le même pseudo ne suffit pas à récupérer le score. Demandez de l’aide à l’organisateur.",
                "If this browser’s identity has been lost, using the same display name does not recover the score. Ask the organizer for help.",
              )}
            </p>
            <div className="actions">
              <Link
                className="button"
                to={
                  data
                    ? "/join/" + encodeURIComponent(data.session.code)
                    : "/join"
                }
              >
                {t("Rejoindre avec le code", "Join with the code")}
              </Link>
              {data && (
                <Button className="secondary" onClick={() => void refresh()}>
                  {t("Actualiser mon accès", "Refresh my access")}
                </Button>
              )}
            </div>
          </section>
        )}
        {data && p && (
          <>
            {inLobby ? (
              <section className="wait-screen">
                <span className="wait-avatar">
                  <Avatar avatar={p.avatar} name={p.name} size="xl" />
                </span>
                <h1>
                  <bdi>{p.name}</bdi>
                </h1>
                <p className="wait-status">
                  <span className="wait-dot" aria-hidden="true" />
                  {t(
                    "Vous êtes dans la partie. Elle va bientôt commencer.",
                    "You are in. The game will start soon.",
                  )}
                </p>
                <div className="wait-room">
                  <span className="wait-stack" aria-hidden="true">
                    {data.leaderboard
                      .filter((x) => x.id !== p.id)
                      .slice(-5)
                      .map((x) => (
                        <Avatar
                          key={x.id}
                          avatar={x.avatar}
                          name={x.name}
                          size="sm"
                        />
                      ))}
                  </span>
                  <span>
                    {data.leaderboard.length}{" "}
                    {data.leaderboard.length === 1
                      ? t("personne dans la partie", "person in the game")
                      : t("personnes dans la partie", "people in the game")}
                  </span>
                </div>
                <div className="wait-how">
                  <h2>{t("Comment ça se passe", "How it works")}</h2>
                  <p>
                    {t(
                      "Au départ, les défis s’affichent ici. Réalisez-les dans la salle, puis demandez leur validation : l’organisateur attribue les points.",
                      "When the game starts, challenges appear here. Do them in the room, then ask for review: the organizer awards the points.",
                    )}
                  </p>
                  {data.session.speedBonus && (
                    <p>
                      {t(
                        "Les trois premiers à faire valider un défi gagnent un bonus.",
                        "The first three people approved on a challenge earn a bonus.",
                      )}
                    </p>
                  )}
                  <Guide id="challenge-player" placement="inline" />
                  <p>
                    <HelpLink
                      article="relever-des-defis"
                      label={t("relever des défis", "taking on challenges")}
                    >
                      {t("Tout savoir sur les défis", "All about challenges")}
                    </HelpLink>
                  </p>
                </div>
              </section>
            ) : (
              <header className="challenge-identity">
                <p className="challenge-title" dir="auto">
                  {data.session.title}
                </p>
                <div className="challenge-me">
                  <Avatar avatar={p.avatar} name={p.name} size="md" />
                  <div>
                    <strong>
                      <bdi>{p.name}</bdi>
                    </strong>
                  </div>
                  {rank !== undefined && !inLobby && (
                    <span
                      className="challenge-rank"
                      data-top={rank === 1 || undefined}
                      key={rank}
                    >
                      <span className="challenge-rank-label">
                        {t("Rang", "Rank")}
                      </span>
                      {rank}
                    </span>
                  )}
                </div>
              </header>
            )}
            {!inLobby && !finished && (
              <div className="challenge-progress">
                <label htmlFor="challenge-progress">
                  {t("Défis validés", "Challenges accepted")}{" "}
                  <strong>
                    {accepted}/{data.session.tasks.length}
                  </strong>
                </label>
                <progress
                  id="challenge-progress"
                  value={accepted}
                  max={Math.max(1, data.session.tasks.length)}
                />
              </div>
            )}
            {(data.session.state === "review" ||
              (data.session.state === "running" && seconds === 0)) && (
              <section className="notice play-review" role="status">
                <Clock size={20} aria-hidden="true" />
                <div>
                  <h2>
                    {t(
                      "Le jeu est terminé, les corrections continuent.",
                      "Play has ended. Reviews continue.",
                    )}
                  </h2>
                  <p>
                    {t(
                      "Plus de nouvelle demande. Les scores restent provisoires jusqu’à la publication des résultats.",
                      "No new requests can be sent. Scores stay provisional until results are published.",
                    )}
                  </p>
                </div>
              </section>
            )}
            {finished && (
              <section className="play-outcome">
                <h2>{t("Votre bilan", "Your results")}</h2>
                <dl className="challenge-final-facts">
                  {rank !== undefined && (
                    <div>
                      <dt>{t("Votre rang", "Your rank")}</dt>
                      <dd>#{rank}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t("Score final", "Final score")}</dt>
                    <dd>{p.score}</dd>
                  </div>
                  <div>
                    <dt>{t("Défis validés", "Challenges accepted")}</dt>
                    <dd>
                      {accepted}/{data.session.tasks.length}
                    </dd>
                  </div>
                </dl>
                {(() => {
                  const me = data.leaderboard.find((x) => x.id === p.id);
                  return (
                    <Keepsake
                      title={data.session.title}
                      scores={data.leaderboard}
                      me={
                        me ?? {
                          id: p.id,
                          name: p.name,
                          avatar: p.avatar,
                          score: p.score,
                          rank: rank ?? data.leaderboard.length,
                        }
                      }
                      done={accepted}
                      challenges={data.session.tasks.length}
                    />
                  );
                })()}
              </section>
            )}
            {Boolean(actionError) && <ErrorNotice error={actionError} />}
            {boardVisible && (
              <section
                className="play-board"
                id="participant-leaderboard"
                aria-labelledby="participant-board-title"
              >
                <h2 id="participant-board-title">
                  {finished
                    ? t("Résultats définitifs", "Final results")
                    : t("Classement provisoire", "Provisional leaderboard")}
                </h2>
                <p>
                  {t(
                    "À score égal, même rang.",
                    "Equal scores share the same rank.",
                  )}
                </p>
                <Leaderboard scores={data.leaderboard} ownId={p.id} />
              </section>
            )}
            {!inLobby && (finished || !showBoard) && (
              <section
                className="play-challenges"
                aria-labelledby="participant-tasks-title"
              >
                <div className="play-section-heading">
                  <h2 id="participant-tasks-title">
                    {t("Vos défis", "Your challenges")}
                  </h2>
                </div>
                <div className="participant-tasks">
                  {data.session.tasks.map((task, i) => {
                    const latest = p.submissions
                      .filter((s) => s.taskId === task.id)
                      .sort((a, b) => b.attempt - a.attempt)[0];
                    return (
                      <article
                        className={
                          "participant-task " + (latest?.status || "available")
                        }
                        key={task.id}
                        id={"task-" + task.id}
                        tabIndex={-1}
                      >
                        <span className="step-number" aria-hidden="true">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <div className="task-top">
                          <h3 dir="auto">{task.title}</h3>
                          {task.image && (
                            <ChallengeImage
                              image={task.image}
                              actor="participant"
                            />
                          )}
                          <p dir="auto">{task.description}</p>
                        </div>
                        <div className="play-task-state">
                          <strong className="task-points">
                            {latest?.status === "accepted"
                              ? `${latest.basePoints} / ${task.points}`
                              : task.points}
                            <small> pts</small>
                          </strong>
                          {latest?.status === "accepted" ? (
                            <span className="task-status accepted">
                              <CheckCircle2 size={16} aria-hidden="true" />
                              {latest.basePoints === task.points
                                ? t("Validé", "Accepted")
                                : t(
                                    "Partiellement validé",
                                    "Partially accepted",
                                  )}
                            </span>
                          ) : latest?.status === "pending" ? (
                            <span className="task-status pending">
                              <Clock size={16} aria-hidden="true" />
                              {t("En attente de validation", "Pending review")}
                            </span>
                          ) : (
                            latest?.status === "refused" && (
                              <span className="task-status refused">
                                {t("À reprendre", "Please revise")}
                              </span>
                            )
                          )}
                        </div>
                        {latest?.feedback && (
                          <div className="play-feedback">
                            <span>
                              <MessageSquareText size={16} aria-hidden="true" />
                              {t(
                                "Retour privé de l’organisateur",
                                "Private feedback from the organizer",
                              )}
                            </span>
                            <p dir="auto">{latest.feedback}</p>
                          </div>
                        )}
                        {latest?.status === "refused" && !latest.feedback && (
                          <p className="help">
                            {t(
                              "Échangez avec l’organisateur sur le travail à reprendre.",
                              "Ask the organizer what needs to be revised.",
                            )}
                          </p>
                        )}
                        {data.session.state === "running" &&
                          latest?.status !== "accepted" &&
                          latest?.status !== "pending" &&
                          task.proof &&
                          task.proof !== "onsite" && (
                            <ProofForm
                              key={task.id + ":" + (latest?.attempt ?? 0)}
                              task={task}
                              resend={latest?.status === "refused"}
                              busy={busy === task.id}
                              disabled={
                                Boolean(busy) || !canSubmit(data, seconds)
                              }
                              onSend={(proof) => void submit(task.id, proof)}
                            />
                          )}
                        {data.session.state === "running" &&
                          latest?.status !== "accepted" &&
                          latest?.status !== "pending" &&
                          (task.proof ?? "onsite") === "onsite" && (
                            <Button
                              className="task-done"
                              disabled={
                                Boolean(busy) || !canSubmit(data, seconds)
                              }
                              aria-label={`${requestLabel(latest?.status === "refused")} : ${task.title}`}
                              onClick={() => void submit(task.id)}
                            >
                              {busy === task.id
                                ? t("Envoi…", "Sending…")
                                : latest?.status === "refused"
                                  ? t("Renvoyer", "Resend")
                                  : t("C’est fait", "Done")}
                            </Button>
                          )}
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
            {bonusPoints > 0 && (
              <p className="play-score-bonus">
                {t("Dont bonus de rapidité", "Including speed bonus")} : +
                {bonusPoints} pts
              </p>
            )}
            {!connected && !finished && (
              <div className="play-connection" role="status">
                <p>
                  {t(
                    "Reconnexion en cours. Les dernières données reçues restent affichées.",
                    "Reconnecting. The last received data remains on screen.",
                  )}
                </p>
                <Button className="text-button" onClick={() => void refresh()}>
                  {t("Actualiser", "Refresh")}
                </Button>
              </div>
            )}
            {decisions.length > 0 && (
              <details className="play-decisions">
                <summary>
                  {t("Retours de l’organisateur", "Organizer feedback")}
                  <span className="play-decisions-count">
                    {decisions.length}
                  </span>
                </summary>
                <ol>
                  {decisions.map((d) => {
                    const task = data.session.tasks.find(
                      (x) => x.id === d.taskId,
                    );
                    return (
                      <li key={d.id} data-status={d.status}>
                        <span className="play-decision-head">
                          {d.status === "accepted" ? (
                            <CheckCircle2 size={16} aria-hidden="true" />
                          ) : (
                            <RotateCcw size={16} aria-hidden="true" />
                          )}
                          <strong dir="auto">{task?.title}</strong>
                          <span>
                            {d.status === "accepted"
                              ? `+${d.basePoints} pts`
                              : t("À reprendre", "To redo")}
                          </span>
                        </span>
                        {d.feedback && <p dir="auto">{d.feedback}</p>}
                        <small>
                          {t("Tentative", "Attempt")} {d.attempt}
                        </small>
                      </li>
                    );
                  })}
                </ol>
              </details>
            )}
            {!error && !finished && <ReturnCode code={p.returnCode} />}
            <footer className="participant-footer">
              {confirmLeave ? (
                <div className="play-leave-confirm" role="group">
                  <p>
                    {t(
                      "Quitter la partie ? Votre score reste au classement. Pour revenir, rouvrez le lien avec ce même navigateur tant que les admissions sont ouvertes.",
                      "Leave the game? Your score stays on the leaderboard. To come back, reopen the link in this same browser while admissions are open.",
                    )}
                  </p>
                  <div className="actions">
                    <Button
                      className="secondary"
                      disabled={Boolean(busy)}
                      onClick={() => void leave()}
                    >
                      {busy === "leave"
                        ? t("Départ…", "Leaving…")
                        : t("Quitter", "Leave")}
                    </Button>
                    <Button
                      className="text-button"
                      onClick={() => setConfirmLeave(false)}
                    >
                      {t("Rester", "Stay")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="play-footer-line">
                  <span>
                    {t("Code", "Code")} <bdi>{data.session.code}</bdi>
                  </span>
                  <SoundToggle surface="player" />
                  <Button
                    className="text-button"
                    disabled={Boolean(busy)}
                    onClick={() => setConfirmLeave(true)}
                  >
                    {t("Quitter la partie", "Leave game")}
                  </Button>
                </div>
              )}
            </footer>
          </>
        )}
      </main>
      {reviews.notice && (
        <ReviewNoticeCard
          notice={reviews.notice}
          remaining={reviews.remaining}
          onShow={showTask}
          onClose={reviews.dismiss}
        />
      )}
      {data && p && !finished && <SoundPrompt surface="player" />}
      {data && p && !finished && !inLobby && (
        <div className="play-action-bar">
          <Button
            className="secondary large"
            aria-expanded={showBoard}
            aria-controls="participant-leaderboard"
            onClick={() => {
              setShowBoard(!showBoard);
              window.scrollTo(0, 0);
            }}
          >
            {showBoard
              ? t("Masquer le classement", "Hide leaderboard")
              : t(
                  "Voir le classement provisoire",
                  "View provisional leaderboard",
                )}
          </Button>
        </div>
      )}
    </div>
  );
}
