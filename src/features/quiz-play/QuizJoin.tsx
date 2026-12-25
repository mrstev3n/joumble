import { playSound } from "../../lib/sound.ts";
import {
  RecoveryForm,
  type ParticipationCommand,
} from "../participation/Recovery.tsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ensureParticipant,
  appConfig,
  token,
  ApiError,
} from "../../lib/client.ts";
import { quizCommand, quizSnapshot } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { LegalNote } from "../../ui/LegalNote.tsx";
import {
  Brand,
  Languages,
  LocalNotice,
  Button,
  Field,
} from "../../ui/components.tsx";
import { HumanCheck } from "../../ui/HumanCheck.tsx";
import {
  quizAdmissionStatus,
  type QuizSnapshot,
  type QuizAvatarValue,
} from "../../../shared/quiz.ts";
import { QuizAvatar, QuizAvatarPicker } from "./QuizAvatar.tsx";
import { randomAvatar } from "../../../shared/avatar.ts";
import { QuizError } from "./QuizError.tsx";
import { QuizPhaseLabel } from "./view.tsx";
import "../participant.css";
import "./participant-quiz.css";
import "./quiz-theme.css";
const recoverQuiz: ParticipationCommand = (action, payload) =>
  quizCommand(action, payload, "participant");

export default function QuizJoin() {
  const { code } = useParams();
  return <QuizJoinForm key={code} initialCode={code || ""} />;
}
function QuizJoinForm({ initialCode }: { initialCode: string }) {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState("");
  const [recovery, setRecovery] = useState<{
    name: string;
    sessionId: string;
  }>();
  const recoverNavigate = useCallback(() => {
    if (active.current && recovery)
      navigate("/quiz/play/" + encodeURIComponent(recovery.sessionId));
  }, [navigate, recovery]);

  const [avatar, setAvatar] = useState<QuizAvatarValue>(randomAvatar);
  const [preview, setPreview] = useState<QuizSnapshot>();
  const [error, setError] = useState<unknown>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [needsIdentity, setNeedsIdentity] = useState(true);
  const active = useRef(true);
  const gate = useRef(false);
  const generation = useRef(0);
  const lookup = async (value: string) => {
    const ticket = ++generation.current;
    setLoading(true);
    setPreview(undefined);
    setError(undefined);
    try {
      const gameCode = value.trim();
      let data: QuizSnapshot | undefined;
      if (await token("participant")) {
        try {
          data = await quizSnapshot(gameCode, "participant");
        } catch (error) {
          if (
            !(error instanceof ApiError) ||
            ![401, 403].includes(error.status)
          )
            throw error;
        }
      }
      data ??= await quizSnapshot(gameCode, "projection");
      if (active.current && ticket === generation.current) {
        if (data.participant) {
          navigate("/quiz/play/" + encodeURIComponent(data.session.id), {
            replace: true,
          });
          return;
        }
        setPreview(data);
      }
    } catch (e) {
      if (active.current && ticket === generation.current) setError(e);
    } finally {
      if (active.current && ticket === generation.current) setLoading(false);
    }
  };
  useEffect(() => {
    active.current = true;
    void token("participant")
      .then((value) => {
        if (active.current) setNeedsIdentity(!value);
      })
      .catch((e) => {
        if (active.current) setError(e);
      });
    if (initialCode) void lookup(initialCode);
    return () => {
      active.current = false;
      generation.current++;
    };
  }, [initialCode]);
  const join = async () => {
    if (gate.current || !preview || recovery) return;
    gate.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await ensureParticipant(captcha || undefined, preview.session.code);
      if (!active.current) return;
      setNeedsIdentity(false);
      const result = await quizCommand(
        "join",
        {
          code: preview.session.code,
          name: preview.participant?.name ?? name.trim(),
          ...(preview.participant ? {} : { avatar }),
        },
        "participant",
      );
      if (result.recovery?.state === "name_taken" && result.sessionId) {
        if (active.current)
          setRecovery({
            name: result.recovery.name ?? name,
            sessionId: result.sessionId,
          });
        return;
      }
      if (!result.sessionId || !result.participantId)
        throw new Error("missing_session_receipt");
      if (active.current) {
        playSound("entrance", "player");
        navigate("/quiz/play/" + encodeURIComponent(result.sessionId));
      }
    } catch (e) {
      if (active.current) {
        setError(e);
        playSound("error", "player");
        setCaptcha("");
        setAttempt((value) => value + 1);
      }
    } finally {
      gate.current = false;
      if (active.current) setBusy(false);
    }
  };
  const finished =
    preview && ["results", "finished"].includes(preview.session.phase);
  return (
    <div
      className="quiz-runtime quiz-play play-surface quiz-theme"
      data-theme="light"
      data-phase="entry"
    >
      <LocalNotice />
      <header className="play-header">
        <Brand />
        <Languages />
      </header>
      <main className="play-stage quiz-join">
        <Link to="/join">{t("Autre code", "Another code")}</Link>
        <div className="quiz-entry-intro" hidden={Boolean(preview)}>
          <h1>{t("Rejoindre une partie", "Join a game")}</h1>
          <p>
            {t(
              "Un quiz, une question à la fois. Aucun compte à créer.",
              "A quiz, one question at a time. No account to create.",
            )}
          </p>
        </div>
        <form
          id="quiz-entry"
          className="quiz-panel"
          aria-busy={loading || busy}
          onSubmit={(e) => {
            e.preventDefault();
            if (loading || busy) return;
            if (!preview) return void lookup(code);
            void join();
          }}
        >
          {preview ? (
            <div className="quiz-entry-session">
              <h2>
                <bdi>{preview.session.title}</bdi>
              </h2>
              <p className="quiz-entry-code">
                {t("Code", "Code")} <bdi>{preview.session.code}</bdi>
                <button
                  type="button"
                  className="quiz-entry-change"
                  disabled={busy}
                  onClick={() => {
                    generation.current++;
                    setPreview(undefined);
                    setRecovery(undefined);
                    setError(undefined);
                  }}
                >
                  {t("Changer", "Change")}
                </button>
              </p>
            </div>
          ) : (
            <Field
              label={t("Code de la partie", "Game code")}
              hint={t(
                "Affiché sur l’écran de la salle",
                "Shown on the room’s screen",
              )}
              value={code}
              required
              autoComplete="off"
              disabled={busy}
              onChange={(e) => {
                generation.current++;
                setCode(e.target.value);
                setPreview(undefined);
                setError(undefined);
                setLoading(false);
              }}
            />
          )}
          {preview && (
            <>
              {!finished && quizAdmissionStatus(preview) !== "open" && (
                <p>
                  {quizAdmissionStatus(preview) === "full"
                    ? t(
                        "La partie est complète. Si vous avez déjà rejoint la partie, vous pouvez vous reconnecter.",
                        "The game is full. If you already joined, you can reconnect.",
                      )
                    : t(
                        "Les admissions sont fermées. Si vous avez déjà rejoint la partie, vous pouvez vous reconnecter.",
                        "Admissions are closed. If you already joined the game, you can reconnect.",
                      )}
                </p>
              )}
              {recovery ? (
                <RecoveryForm
                  {...recovery}
                  run={recoverQuiz}
                  onNewName={() => setRecovery(undefined)}
                  onRecovered={recoverNavigate}
                />
              ) : preview.participant ? (
                <p className="quiz-identity">
                  <QuizAvatar
                    avatar={preview.participant.avatar}
                    name={preview.participant.name}
                  />
                  <bdi>{preview.participant.name}</bdi>
                </p>
              ) : finished ? (
                <p>
                  {t(
                    "La partie est terminée. Seuls les participants déjà admis peuvent retrouver leurs résultats.",
                    "This game is over. Only already admitted participants can recover their results.",
                  )}
                </p>
              ) : (
                <QuizAvatarPicker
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
                    value={name}
                    maxLength={40}
                    required
                    autoComplete="nickname"
                    disabled={busy}
                    onChange={(e) => setName(e.target.value)}
                  />
                </QuizAvatarPicker>
              )}
              {needsIdentity && <LegalNote kind="participant" />}
              {appConfig().mode !== "local" &&
                appConfig().turnstileSiteKey &&
                needsIdentity && (
                  <HumanCheck key={attempt} onToken={setCaptcha} />
                )}
            </>
          )}
          {Boolean(error) && <QuizError error={error} />}
        </form>
      </main>
      {!recovery && (
        <div className="play-action-bar">
          <Button
            form="quiz-entry"
            className="primary large"
            type="submit"
            disabled={
              loading ||
              busy ||
              Boolean(
                preview && !preview.participant && !finished && !name.trim(),
              ) ||
              Boolean(
                preview &&
                needsIdentity &&
                appConfig().mode !== "local" &&
                appConfig().turnstileSiteKey &&
                !captcha,
              )
            }
          >
            {loading
              ? t("Recherche…", "Searching…")
              : busy
                ? t("Connexion à la partie…", "Joining…")
                : preview
                  ? preview.participant
                    ? t("Reprendre la partie", "Resume game")
                    : t("Entrer dans la partie", "Enter the game")
                  : t("Vérifier le code", "Check code")}
          </Button>
        </div>
      )}
    </div>
  );
}
