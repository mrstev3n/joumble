import { useEffect, useRef, useState, type ReactNode } from "react";
import { RichText } from "../quiz-play/RichText.tsx";
import { useParams } from "react-router";
import { Check } from "lucide-react";
import {
  quizAdmissionStatus,
  quizCorrectChoiceIds,
  type QuizMediaRef,
  type QuizPublicQuestion,
  type QuizSnapshot,
} from "../../../shared/quiz.ts";
import { useQuizSession } from "../../lib/quiz-session.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Timer } from "../../ui/components.tsx";
import { QuizMedia } from "../quiz-play/QuizMedia.tsx";
import { quizChoiceLabel, quizChoiceText } from "../quiz-play/choice.ts";
import {
  RoomStage,
  RoomJoin,
  RoomRanks,
  RoomPages,
  RoomPageSecondsContext,
} from "../ProjectionStage.tsx";
import { QuizAvatar } from "../quiz-play/QuizAvatar.tsx";
import { QuizAtmosphere } from "../quiz-play/QuizAtmosphere.tsx";
import { useRoomMusic } from "../../lib/music.ts";
import { MusicToggle } from "../../ui/MusicToggle.tsx";
import { RoomImage } from "./RoomImage.tsx";
import "./quiz-projection.css";
import { StagePhone } from "./StagePhone.tsx";
import {
  QuizMatchBoard,
  QuizTypedResults,
  quizTypedCorrection,
} from "../quiz-play/QuizTypedAnswer.tsx";
import { quizUsesChoices } from "../../../shared/quiz-question-types.ts";
import "../quiz-play/quiz-theme.css";
import {
  isProjectionMessage,
  projectionReady,
  projectionLease,
  projectionReceived,
} from "../quiz-control/pair-projection.ts";
/** The private lease stays in memory and this tab's session storage, never in a URL. */
function useProjectionLease(key: string | undefined) {
  const storageKey = "joumble_quiz_projection_" + key;
  const [lease, setLease] = useState<string | undefined>(() => {
    try {
      return sessionStorage.getItem(storageKey) || undefined;
    } catch {
      return undefined;
    }
  });
  useEffect(() => {
    const opener = window.opener;
    if (!key || !opener) return;
    const announce = () =>
      opener.postMessage(
        { type: projectionReady, sessionId: key },
        location.origin,
      );
    const receive = (event: MessageEvent) => {
      if (
        !isProjectionMessage(
          event,
          opener,
          location.origin,
          key,
          projectionLease,
        ) ||
        typeof event.data.lease !== "string" ||
        !event.data.lease ||
        event.data.lease.length > 256
      )
        return;
      try {
        sessionStorage.setItem(storageKey, event.data.lease);
      } catch {
        /* Retained in memory until this tab closes. */
      }
      setLease(event.data.lease);
      opener.postMessage(
        { type: projectionReceived, sessionId: key },
        location.origin,
      );
      window.opener = null;
      clearInterval(timer);
      window.removeEventListener("message", receive);
    };
    window.addEventListener("message", receive);
    const timer = setInterval(announce, 1000);
    announce();
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", receive);
    };
  }, [key, storageKey]);
  return lease;
}
/**
 * How the room sees a question, chosen from its content: the question alone in
 * very large type, the question with its image in the middle, or answers that
 * are images. Very long content keeps the paged reading layout.
 */
export function roundLayout(question: QuizPublicQuestion) {
  if (
    question.text.length > 480 ||
    question.choices.some((c) => c.text.length > 200)
  )
    return "long" as const;
  if (question.choices.some((c) => c.media.length)) return "choices" as const;
  // A hidden image is withheld while the question is open: its frame stays.
  if (question.media.length || question.imageDisplay) return "image" as const;
  return "text" as const;
}

export default function QuizProjection() {
  const { key } = useParams();
  return <QuizScreenHost key={key} sessionKey={key} />;
}
/** Hands the quiz's page delay down to every page of the room screen. */
function QuizScreenHost({ sessionKey }: { sessionKey?: string }) {
  const [pageSeconds, setPageSeconds] = useState<number | undefined>();
  return (
    <RoomPageSecondsContext.Provider value={pageSeconds}>
      <QuizScreen sessionKey={sessionKey} onPageSeconds={setPageSeconds} />
    </RoomPageSecondsContext.Provider>
  );
}

function QuizScreen({
  sessionKey,
  onPageSeconds,
}: {
  sessionKey?: string;
  onPageSeconds: (seconds: number | undefined) => void;
}) {
  const { t } = useLocale();
  const lease = useProjectionLease(sessionKey);
  const { data, error, seconds, online, stale, presenceError, refresh } =
    useQuizSession(sessionKey, "projection", lease);
  const observedLive = useRef(false);
  const currentPhase = data?.session.phase;
  const pageSeconds = data?.session.pageSeconds;
  useEffect(() => onPageSeconds(pageSeconds), [onPageSeconds, pageSeconds]);
  useEffect(() => {
    if (
      currentPhase &&
      ["countdown", "question", "reveal", "intermission"].includes(currentPhase)
    )
      observedLive.current = true;
  }, [currentPhase]);
  useRoomMusic({
    phase: currentPhase ?? "draft",
    paused: data?.session.paused ?? false,
    seconds,
    lobbyMusic: data?.session.lobbyMusic,
    gameMusic: data?.session.gameMusic,
    participantCount: data?.participantCount ?? 0,
  });
  if (!data)
    return (
      <RoomStage
        className="quiz-projection quiz-theme"
        theme="light"
        phaseKey="loading"
      >
        <h1 role="status">
          {error
            ? t("Cette partie est indisponible.", "This game is unavailable.")
            : t("Chargement de la partie…", "Loading game…")}
        </h1>
      </RoomStage>
    );
  const { session } = data;
  const labels = {
    draft: ["Préparation", "Preparation"],
    lobby: ["Salle d’attente", "Lobby"],
    countdown: ["Décompte", "Countdown"],
    question: ["Question", "Question"],
    reveal: ["Correction", "Reveal"],
    intermission: ["Entre deux questions", "Intermission"],
    results: ["Résultats", "Results"],
    finished: ["Partie terminée", "Game finished"],
  } as const;
  const phase = session.phase;
  const admissions = quizAdmissionStatus(data);
  const admit = admissions === "open";
  const lobby = phase === "lobby";
  const final = phase === "results" || phase === "finished";
  const active = [
    "question",
    "reveal",
    "intermission",
    "countdown",
    "results",
  ].includes(phase);
  // While a question is open, its timer and answer count frame the image.
  const inlineClock =
    phase === "question" &&
    !session.paused &&
    Boolean(data.question) &&
    !data.correction &&
    roundLayout(data.question!) !== "long";
  const interimHidden =
    session.leaderboardVisible === false &&
    (phase === "reveal" || phase === "intermission");
  // Launch: an assessment never shows a ranking or a correction to the room.
  const assessment = Boolean(session.assessment);
  return (
    <RoomStage
      className="quiz-projection quiz-theme"
      theme={lobby || phase === "draft" ? "light" : "dark"}
      phaseKey={phase}
      title={lobby ? undefined : session.title}
      phase={
        session.paused
          ? t("En pause", "Paused")
          : session.selfPace && lobby
            ? t("Chacun à son rythme", "At each one’s pace")
            : t(labels[phase][0], labels[phase][1])
      }
      footer={
        <>
          <div className="room-foot-context">
            {(phase === "question" ||
              phase === "reveal" ||
              phase === "intermission") && (
              <span>
                {t("Question", "Question")} {session.roundIndex + 1} /{" "}
                {session.questionCount}
                {data.question?.points &&
                  ` · ${data.question.points} ${t("points", "points")}`}
              </span>
            )}
            {phase === "question" && !inlineClock && (
              <span>
                {data.responseCount} / {data.participantCount}{" "}
                {t("réponses reçues", "answers received")}
              </span>
            )}
            {phase === "question" &&
              !inlineClock &&
              Boolean(data.jokersPlayed) && (
                <span>
                  <JokersPlayed count={data.jokersPlayed!} />
                </span>
              )}
            {/* With a player on stage the code always sits here; otherwise
                only a low window shows it, in place of the invitation. */}
            {admit && !lobby && (
              <span
                className="room-foot-code"
                data-always={data.stage ? "" : undefined}
              >
                {t("Code de la partie", "Game code")}{" "}
                <strong>{session.code}</strong>
              </span>
            )}
            {interimHidden && (
              <span>
                {assessment
                  ? t(
                      "Évaluation : pas de correction pendant la partie",
                      "Assessment: no correction during the game",
                    )
                  : t(
                      "Classement intermédiaire masqué",
                      "Interim leaderboard hidden",
                    )}
              </span>
            )}
            {final && (!assessment || session.interrupted) && (
              <span>
                {session.selfPace?.timer === "none"
                  ? t(
                      "Sans chrono, une égalité de score partage le rang.",
                      "Without a clock, equal scores share the rank.",
                    )
                  : session.interrupted && !session.selfPace
                    ? t(
                        "Partie interrompue. Seules les manches révélées comptent.",
                        "Game stopped. Only revealed rounds count.",
                      )
                    : t(
                        "Le temps cumulé départage les scores. Une égalité complète partage le rang.",
                        "Tied scores are ranked by cumulative time. An exact tie shares the rank.",
                      )}
              </span>
            )}
            {(!online || stale || Boolean(error) || Boolean(presenceError)) && (
              <span role="status">
                {t("Actualisation en cours…", "Updating…")}
              </span>
            )}
          </div>
          <QuizAtmosphere
            surface="projection"
            seconds={seconds}
            phase={phase}
            roundIndex={session.roundIndex}
            paused={session.paused}
          />
          {(session.lobbyMusic || session.gameMusic) && <MusicToggle />}
          {active &&
            !inlineClock &&
            (session.paused || (phase !== "countdown" && seconds !== null)) && (
              <Timer
                seconds={seconds}
                surface="projection"
                state={session.paused ? "paused" : undefined}
                label={
                  seconds === 0 && !session.paused
                    ? t("La phase se termine", "Phase ending")
                    : undefined
                }
              />
            )}
          {phase === "finished" && !assessment && (
            <Button className="secondary" onClick={() => void refresh()}>
              {t("Actualiser le classement", "Refresh leaderboard")}
            </Button>
          )}
        </>
      }
    >
      {lobby ? (
        <QuizLobby data={data} admissions={admissions} />
      ) : (
        <div
          className={
            "quiz-room-live" +
            (data.stage
              ? " quiz-room-with-stage"
              : admit
                ? " quiz-room-with-invite"
                : "")
          }
        >
          <div className="quiz-room-main">
            {session.paused ? (
              <div className="room-message">
                <h1>{t("La partie est en pause", "The game is paused")}</h1>
                <p>
                  {t(
                    "Nous reprendrons à la même question.",
                    "We’ll resume on the same question.",
                  )}
                </p>
              </div>
            ) : phase === "question" || phase === "reveal" ? (
              <QuizRound
                key={phase + session.roundIndex}
                data={data}
                seconds={seconds}
              />
            ) : final && assessment ? (
              <div className="room-message">
                <h1>{t("Évaluation terminée", "Assessment complete")}</h1>
                <p>
                  {t(
                    "Chacun voit son score sur son téléphone.",
                    "Everyone sees their score on their phone.",
                  )}
                </p>
              </div>
            ) : final || (phase === "intermission" && !interimHidden) ? (
              <div className="room-results">
                <h1>
                  {final
                    ? t("Classement final", "Final leaderboard")
                    : t("Classement provisoire", "Live leaderboard")}
                </h1>
                <RoomRanks
                  scores={data.leaderboard}
                  quiz
                  finished={final}
                  animatePodium={final && observedLive.current}
                  avatar={(person) => (
                    <QuizAvatar
                      name={person.name}
                      avatar={person.avatar}
                      className="room-avatar"
                    />
                  )}
                />
              </div>
            ) : phase === "countdown" ? (
              <div className="room-message quiz-room-countdown">
                <h1>{t("La partie commence", "The game is starting")}</h1>
                {seconds !== null && seconds > 0 && (
                  <strong
                    key={seconds}
                    role="timer"
                    className="quiz-countdown-digit"
                    data-pulse={seconds <= 3 || undefined}
                  >
                    {seconds}
                  </strong>
                )}
              </div>
            ) : (
              <div className="room-message">
                <h1>
                  {phase === "intermission"
                    ? t("Prochaine question", "Next question")
                    : t("La salle se prépare", "Getting the room ready")}
                </h1>
              </div>
            )}
          </div>
          {data.stage && <StagePhone stage={data.stage} data={data} />}
          {admit && !data.stage && (
            <aside
              className="quiz-room-invitation"
              aria-label={t("Rejoindre le quiz", "Join the quiz")}
            >
              <h2>{t("Rejoindre le quiz", "Join the quiz")}</h2>
              <RoomJoin path="/quiz/join" code={session.code} />
            </aside>
          )}
        </div>
      )}
    </RoomStage>
  );
}

function QuizLobby({
  data,
  admissions,
}: {
  data: QuizSnapshot;
  admissions: ReturnType<typeof quizAdmissionStatus>;
}) {
  const open = admissions === "open";
  const { t, locale } = useLocale();
  const { session, participantCount } = data;
  const visible = session.leaderboardVisible === false ? [] : data.leaderboard;
  // Rythme libre: no question reaches this screen, only who has played.
  const self = session.selfPace;
  const counts = data.selfCounts;
  return (
    <div className={"quiz-room-lobby" + (open ? " quiz-room-open" : "")}>
      <section className="quiz-room-lobby-title">
        <h1 dir="auto">{session.title}</h1>
        {self?.closesAt && (
          <p>
            {t(
              "Chacun répond sur son téléphone, à son rythme, jusqu’au ",
              "Everyone answers on their phone, at their own pace, until ",
            )}
            {new Intl.DateTimeFormat(locale, {
              dateStyle: "long",
              timeStyle: "short",
            }).format(new Date(self.closesAt))}
            .
          </p>
        )}
        <p>
          {open
            ? t(
                "Scannez le QR code ou saisissez le code de la partie.",
                "Scan the QR code or enter the game code.",
              )
            : admissions === "full"
              ? t("La salle est complète", "The room is full")
              : t("Admissions fermées", "Admissions closed")}
        </p>
      </section>
      {open && <RoomJoin path="/quiz/join" code={session.code} />}
      <section className="quiz-room-guests">
        <h2>
          {participantCount}{" "}
          {participantCount === 1
            ? t("participant", "participant")
            : t("participants", "participants")}
        </h2>
        {visible.length ? (
          <RoomPages>
            <ul>
              {visible.map((person) => (
                <li key={person.id}>
                  <QuizAvatar
                    name={person.name}
                    avatar={person.avatar}
                    className="room-avatar"
                  />
                  <bdi>{person.name}</bdi>
                </li>
              ))}
            </ul>
            {visible.length < participantCount && (
              <p>
                {t("Pseudos affichés", "Names shown")} · {visible.length} /{" "}
                {participantCount}
              </p>
            )}
          </RoomPages>
        ) : self && counts ? (
          <p>
            {t(
              `${counts.started} ${counts.started > 1 ? "ont" : "a"} commencé, ${counts.finished} ${counts.finished > 1 ? "ont" : "a"} terminé`,
              `${counts.started} started, ${counts.finished} finished`,
            )}
          </p>
        ) : (
          <p>
            {participantCount
              ? t("En attente du départ", "Waiting to start")
              : t("En attente des participants", "Waiting for participants")}
          </p>
        )}
      </section>
    </div>
  );
}

/** The smallest text the room shows (DESIGN: nothing under headline-md). */
const ROOM_TEXT_FLOOR = 24;
/**
 * The question text starts at the size its CSS allows and shrinks until it
 * fits its frame with every word whole, down to the room's smallest size.
 * Only a word too long for the frame at that size is then broken.
 */
function useFitText(text: string) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const frame = el?.parentElement;
    if (!el || !frame) return;
    let raf = 0;
    const fit = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.fontSize = "";
        delete el.dataset.fit;
        const over = () =>
          el.scrollWidth > el.clientWidth + 1 ||
          el.offsetHeight > frame.clientHeight + 1;
        let size = parseFloat(getComputedStyle(el).fontSize);
        while (over() && size > ROOM_TEXT_FLOOR) {
          size = Math.max(ROOM_TEXT_FLOOR, size * 0.92);
          el.style.fontSize = size + "px";
        }
        if (over()) el.dataset.fit = "tight";
      });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    void document.fonts?.ready.then(fit);
    fit();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [el, text]);
  return setEl;
}

/** One question on the room screen; the editor's preview draws it too. */
export function QuizRound({
  data,
  seconds,
  media: drawMedia,
}: {
  data: QuizSnapshot;
  seconds: number | null;
  /** The preview reads the organizer's own images instead of the game's. */
  media?: (refs: QuizMediaRef[]) => ReactNode;
}) {
  const { t } = useLocale();
  const { question, correction } = data;
  const fitText = useFitText(question?.text ?? "");
  const media = (refs: QuizMediaRef[]) =>
    drawMedia ? (
      drawMedia(refs)
    ) : (
      <QuizMedia
        refs={refs}
        sessionKey={data.session.id}
        actor="public"
        phaseScope={String(data.session.phaseRevision)}
        interactive={false}
      />
    );
  if (correction?.cancelled)
    return (
      <div className="room-message">
        <h1>{t("Question annulée", "Question cancelled")}</h1>
        <p>
          {t(
            "Cette question ne compte pas dans le classement.",
            "This question does not count toward the leaderboard.",
          )}
        </p>
      </div>
    );
  if (!question)
    return (
      <div className="room-message">
        <h1>{t("La suite arrive…", "Next round coming up…")}</h1>
      </div>
    );
  if (correction && quizTypedCorrection(correction))
    return (
      <RoomPages>
        <section className="room-reveal">
          <p className="room-reveal-label">
            {correction.words
              ? t("Le nuage de mots", "The word cloud")
              : correction.acceptedAnswers
                ? t("Réponses acceptées", "Accepted answers")
                : question.questionType === "match"
                  ? t("Les bonnes paires", "The right pairs")
                  : t("Le bon ordre", "The right order")}
          </p>
          <h1 dir="auto">
            {question.text || t("Question illustrée", "Illustrated question")}
          </h1>
          {question.media.length > 0 && (
            <div className="room-reveal-image">{media(question.media)}</div>
          )}
          <div className="room-typed">
            <QuizTypedResults
              correction={correction}
              question={question}
              answered={data.responseCount}
              mediaScope={{ sessionKey: data.session.id, actor: "public" }}
            />
          </div>
          {correction.explanation.trim() && (
            <p dir="auto">{correction.explanation.trim()}</p>
          )}
          {media(correction.explanationMedia)}
        </section>
      </RoomPages>
    );
  if (correction) {
    const correct = quizCorrectChoiceIds(correction);
    const counts = correction.counts;
    const total = counts
      ? Object.values(counts).reduce((sum, n) => sum + n, 0)
      : 0;
    const common = correction.explanation.trim();
    const illustrated = t("Choix illustré", "Illustrated choice");
    const details = question.choices
      .filter((choice) => correct.includes(choice.id))
      .map((choice) => ({
        choice,
        detail: correction.choices.find((c) => c.id === choice.id),
      }));
    const answerDetails = details.some(
      ({ detail }) => detail?.explanation || detail?.explanationMedia.length,
    );
    const hasAnswer =
      Boolean(common) ||
      correction.explanationMedia.length > 0 ||
      (!common && answerDetails);
    const answerMedia = correction.explanationMedia.length
      ? correction.explanationMedia
      : common || answerDetails
        ? question.media
        : [];
    // The question stays on screen with every answer in its place: the room
    // finds the right one where it saw it, the others step back.
    return (
      <RoomPages>
        <section className="room-reveal">
          <p className="room-reveal-label">
            {counts
              ? t("Résultats du sondage", "Poll results")
              : correct.length > 1
                ? t("Les bonnes réponses", "The correct answers")
                : t("La bonne réponse", "The correct answer")}
          </p>
          <h1 dir="auto">
            {question.text || t("Question illustrée", "Illustrated question")}
          </h1>
          {/* A hidden, tiled or blurred image is shown whole with the answer. */}
          {question.media.length > 0 && (
            <div className="room-reveal-image">{media(question.media)}</div>
          )}
          <div className="room-choices">
            {question.choices.map((choice, index) => {
              const right = correct.includes(choice.id);
              return (
                <div
                  key={choice.id}
                  className={
                    "room-choice" + (right ? " quiz-correct-choice" : "")
                  }
                  data-choice-index={index}
                  data-result={counts ? "poll" : right ? "correct" : "other"}
                  aria-label={
                    right
                      ? quizChoiceLabel(question, choice.id, "", illustrated)
                      : undefined
                  }
                >
                  <strong
                    className="quiz-choice-symbol"
                    data-choice-index={index}
                    aria-hidden="true"
                  >
                    {String.fromCharCode(65 + index)}
                  </strong>
                  <div>
                    <bdi>{quizChoiceText(choice, illustrated)}</bdi>
                    {media(choice.media)}
                    {counts && (
                      <span className="room-poll-share">
                        {`${total ? Math.round(((counts[choice.id] ?? 0) / total) * 100) : 0}\u202f%`}
                        <span
                          className="room-poll-bar"
                          aria-hidden="true"
                          style={{
                            inlineSize: `${total ? ((counts[choice.id] ?? 0) / total) * 100 : 0}%`,
                          }}
                        />
                      </span>
                    )}
                  </div>
                  {right && (
                    <Check className="room-choice-check" aria-hidden="true" />
                  )}
                </div>
              );
            })}
          </div>
        </section>
        {hasAnswer && (
          // The explanation gets a page of its own, as on the phone. With no
          // image of its own it shows the question's, when there is one.
          <section
            className={"room-answer" + (answerMedia.length ? " has-media" : "")}
          >
            <p className="room-reveal-label">
              {t("L'explication", "The explanation")}
            </p>
            <div className="room-answer-text">
              {details.map(({ choice, detail }) =>
                !common &&
                (detail?.explanation || detail?.explanationMedia.length) ? (
                  <div key={choice.id} className="room-correct">
                    {detail.explanation && (
                      <RichText text={detail.explanation} />
                    )}
                    {media(detail.explanationMedia)}
                  </div>
                ) : null,
              )}
              {common && <RichText text={common} />}
            </div>
            {answerMedia.length > 0 && (
              <div className="room-answer-media">{media(answerMedia)}</div>
            )}
          </section>
        )}
      </RoomPages>
    );
  }
  const layout = roundLayout(question);
  const text = question.text || t("Question illustrée", "Illustrated question");
  const multiple = question.selectionMode === "multiple" && (
    <p className="room-question-hint">
      {t("Plusieurs réponses possibles", "Select all that apply")}
    </p>
  );
  const choices = !quizUsesChoices(question) ? (
    <RoomTypedChoices question={question} />
  ) : (
    <div className="room-choices">
      {question.choices.map((choice, index) => (
        <div className="room-choice" data-choice-index={index} key={choice.id}>
          <strong className="quiz-choice-symbol" data-choice-index={index}>
            {String.fromCharCode(65 + index)}
          </strong>
          <div>
            {choice.text && <bdi>{choice.text}</bdi>}
            {media(choice.media)}
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <RoomPages
      questionSeconds={data.session.effectiveTiming?.answerSeconds}
      questionRemainingSeconds={
        data.session.deadline
          ? Math.max(
              0,
              (Date.parse(data.session.deadline) - Date.parse(data.serverNow)) /
                1000,
            )
          : undefined
      }
    >
      {layout === "long" ? (
        <section className="room-question room-question-long">
          <h1 dir="auto">{text}</h1>
          {media(question.media)}
          {multiple}
          {choices}
        </section>
      ) : (
        <section className="room-question" data-layout={layout}>
          {layout !== "text" && (
            <h1 className="room-question-band" dir="auto">
              {text}
            </h1>
          )}
          <div className="room-question-mid">
            <Timer
              className="room-question-timer"
              seconds={seconds}
              surface="projection"
              plannedSeconds={data.session.effectiveTiming?.answerSeconds}
            />
            <div className="room-question-center">
              {layout === "text" ? (
                <h1 dir="auto" ref={fitText}>
                  {text}
                </h1>
              ) : (
                <RoomImage
                  question={question}
                  seconds={seconds}
                  answerSeconds={data.session.effectiveTiming?.answerSeconds}
                >
                  {media(question.media)}
                </RoomImage>
              )}
            </div>
            <p className="room-question-count">
              <strong>{data.responseCount}</strong>
              <span>
                {t(
                  `réponses sur ${data.participantCount}`,
                  `answers out of ${data.participantCount}`,
                )}
              </span>
              {Boolean(data.jokersPlayed) && (
                <span className="room-question-jokers">
                  <JokersPlayed count={data.jokersPlayed!} />
                </span>
              )}
            </p>
          </div>
          {multiple}
          {choices}
        </section>
      )}
    </RoomPages>
  );
}

/**
 * Question types while the question is open: the items to order as the
 * phones first see them, the two columns to match, or where to answer.
 */
function RoomTypedChoices({ question }: { question: QuizPublicQuestion }) {
  const { t } = useLocale();
  if (question.questionType === "match")
    return (
      <QuizMatchBoard
        lefts={question.choices.map((c) => ({ id: c.id, text: c.text }))}
        rights={question.pairs ?? []}
        links={[]}
      />
    );
  if (question.questionType === "order")
    return (
      <>
        <p className="room-question-hint">
          {t("Remettez dans le bon ordre", "Put back in the right order")}
        </p>
        <div className="room-choices room-order">
          {question.choices.map((choice, index) => (
            <div
              key={choice.id}
              className="room-choice"
              data-choice-index={index}
            >
              <strong
                className="quiz-choice-symbol"
                data-choice-index={index}
                aria-hidden="true"
              >
                {String.fromCharCode(65 + index)}
              </strong>
              <div>
                <bdi>{choice.text}</bdi>
              </div>
            </div>
          ))}
        </div>
      </>
    );
  return (
    <p className="room-question-hint">
      {question.questionType === "wordcloud"
        ? t("Écrivez un mot sur votre téléphone", "Type a word on your phone")
        : t(
            "Écrivez votre réponse sur votre téléphone",
            "Type your answer on your phone",
          )}
    </p>
  );
}

/** The room learns how many jokers were played, never by whom. */
function JokersPlayed({ count }: { count: number }) {
  const { t } = useLocale();
  return count === 1
    ? t("1 joker joué", "1 joker played")
    : t(`${count} jokers joués`, `${count} jokers played`);
}
