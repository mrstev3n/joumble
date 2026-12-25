import {
  ReturnCode,
  useParticipantPresence,
  type ParticipationCommand,
} from "../participation/Recovery.tsx";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  quizAnswerChoiceIds,
  type QuizJokerKind,
  type QuizMediaRef,
} from "../../../shared/quiz.ts";
import { Check, Clock3, CircleHelp } from "lucide-react";
import { Link, useParams } from "react-router";
import { useQuizSession } from "../../lib/quiz-session.ts";
import { quizCommand } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Brand, Languages, LocalNotice, Button } from "../../ui/components.tsx";
import { HelpLink } from "../help/HelpLink.tsx";
import { Guide } from "../help/Guide.tsx";
import { createAnswerIntent } from "./answer-intent.ts";
import { quizChoiceLabel } from "./choice.ts";
import { QuizMedia } from "./QuizMedia.tsx";
import { QuizAvatar } from "./QuizAvatar.tsx";
import { QuizError } from "./QuizError.tsx";
import {
  QuizAnswerStatus,
  QuizPersonalResult,
  QuizPhaseLabel,
  QuizClock,
  QuizConnection,
  QuizQuestion,
  QuizRevealReview,
  QuizCorrectionView,
  QuizRanking,
} from "./view.tsx";
import "../participant.css";
import "./participant-quiz.css";
import "./quiz-theme.css";
import { QuizAtmosphere } from "./QuizAtmosphere.tsx";
import { QuizJokers, QuizJokerStatus } from "./QuizJokers.tsx";
import { QuizStageInvite } from "./QuizStageInvite.tsx";
import { QuizSelfRun } from "./QuizSelfRun.tsx";
import { QuizTypedAnswer } from "./QuizTypedAnswer.tsx";
import { quizUsesChoices } from "../../../shared/quiz-question-types.ts";
import { SoundPrompt } from "../../ui/SoundPrompt.tsx";
import { RoomImage } from "../quiz-projection/RoomImage.tsx";
const runQuizPresence: ParticipationCommand = (action, payload) =>
  quizCommand(action, payload, "participant");

export default function QuizPlay() {
  const { key } = useParams();
  return <QuizPlayer key={key} sessionKey={key} />;
}
function QuizPlayer({ sessionKey }: { sessionKey?: string }) {
  const { t } = useLocale();
  const { data, error, refresh, seconds, stale, online, updatedAt, degraded } =
    useQuizSession(sessionKey, "participant");
  const participantId = data?.participant?.id;
  const intent = useMemo(
    () =>
      createAnswerIntent(
        async (request) => {
          const result = await quizCommand(
            "answer",
            {
              sessionId: sessionKey,
              participantId,
              questionId: request.roundId,
              phaseRevision: request.phaseRevision,
              expectedAnswerRevision: request.expectedAnswerRevision,
              ...(request.multiple
                ? { choiceIds: request.choiceIds }
                : { choiceId: request.choiceIds[0] }),
            },
            "participant",
            request.requestId,
          );
          if (!result.answer) throw new Error("missing_answer_receipt");
          return {
            choiceIds: quizAnswerChoiceIds(result.answer),
            answerRevision: result.answer.revision,
          };
        },
        undefined,
        () => {
          void refresh();
        },
      ),
    [sessionKey, participantId, refresh],
  );
  const answer = useSyncExternalStore(
    intent.subscribe,
    intent.getSnapshot,
    intent.getSnapshot,
  );
  const editable = Boolean(
    data &&
    data.participant &&
    data.session.phase === "question" &&
    !data.session.paused &&
    !data.participant?.excluded &&
    !stale &&
    seconds !== 0,
  );
  useEffect(() => {
    if (!data) return;
    const recorded = data.participant?.answer;
    intent.sync({
      scope: `${data.session.id}:${data.session.roundIndex}:${data.session.phaseRevision}`,
      roundId: data.question?.id ?? "",
      phaseRevision: data.session.phaseRevision,
      editable,
      multiple: data.question?.selectionMode === "multiple",
      choiceIds: quizAnswerChoiceIds(recorded),
      answerRevision: data.participant?.answer?.revision ?? 0,
    });
  }, [data, editable, intent]);
  useEffect(() => () => intent.dispose(), [intent]);
  const media = (refs: QuizMediaRef[], interactive = true) => (
    <QuizMedia
      refs={refs}
      sessionKey={data!.session.id}
      actor="participant"
      phaseScope={String(data!.session.phaseRevision)}
      interactive={interactive}
    />
  );
  // Question types record their answer apart from the choice buttons.
  const [typedReceipts, setTypedReceipts] = useState(0);
  // The latest answer revision known for the question, read by sends that
  // were scheduled before the last snapshot arrived.
  const typedRevision = useRef({ questionId: "", revision: 0 });
  useEffect(() => {
    const recorded = data?.participant?.answer;
    const questionId = data?.question?.id ?? "";
    const known = typedRevision.current;
    if (known.questionId !== questionId)
      typedRevision.current = { questionId, revision: recorded?.revision ?? 0 };
    else if ((recorded?.revision ?? 0) > known.revision)
      known.revision = recorded!.revision;
  }, [data]);
  const sendTyped = async (fields: { order: string[] } | { text: string }) => {
    if (!data?.question) return;
    const questionId = data.question.id;
    const result = await quizCommand(
      "answer",
      {
        sessionId: sessionKey,
        participantId,
        questionId,
        phaseRevision: data.session.phaseRevision,
        expectedAnswerRevision:
          typedRevision.current.questionId === questionId
            ? typedRevision.current.revision
            : 0,
        ...fields,
      },
      "participant",
      crypto.randomUUID(),
    );
    if (result.answer && typedRevision.current.questionId === questionId)
      typedRevision.current.revision = result.answer.revision;
    void refresh();
  };
  const jokers = data?.participant?.jokers;
  const removed = jokers?.removedChoiceIds ?? [];
  const playJoker = async (kind: QuizJokerKind) => {
    if (!data?.question) return;
    await quizCommand(
      "joker",
      {
        sessionId: sessionKey,
        participantId,
        questionId: data.question.id,
        phaseRevision: data.session.phaseRevision,
        kind,
      },
      "participant",
    );
    await refresh();
  };
  const replyStage = async (accept: boolean) => {
    await quizCommand(
      "stage_reply",
      { sessionId: sessionKey, participantId, accept },
      "participant",
    );
    await refresh();
  };
  const final = data && ["results", "finished"].includes(data.session.phase);
  const sawLivePhase = useRef(false);
  useEffect(() => {
    if (data && !final) sawLivePhase.current = true;
  }, [data, final]);
  const correctionHeading = useRef<HTMLHeadingElement>(null);
  const revealRound =
    data?.session.phase === "reveal" &&
    data.correction &&
    !data.participant?.excluded
      ? data.session.roundIndex
      : null;
  useEffect(() => {
    const heading = correctionHeading.current;
    if (revealRound === null || !heading) return;
    const active = document.activeElement;
    if (
      active === document.body ||
      heading.closest(".quiz-play")?.contains(active)
    ) {
      heading.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [revealRound]);
  const inLobby = data?.session.phase === "lobby";
  // Rythme libre: the phone leads its own run, not the shared phases.
  const selfPace = data?.session.selfPace;
  const selfStatus = data?.participant?.self?.status;
  // Launch: remotely the phone is the only screen; an assessment keeps
  // corrections and ranks back until the results.
  const remote = data?.session.delivery === "remote";
  const assessment = Boolean(data?.session.assessment);
  const questionOpen =
    assessment &&
    data?.session.phase === "question" &&
    !data.session.paused &&
    Boolean(data.participant && !data.participant.excluded);
  useEffect(() => {
    if (!questionOpen || !sessionKey) return;
    const left = () => {
      if (document.visibilityState !== "hidden") return;
      void quizCommand(
        "page_left",
        { sessionId: sessionKey, participantId },
        "participant",
      ).catch(() => {});
    };
    document.addEventListener("visibilitychange", left);
    return () => document.removeEventListener("visibilitychange", left);
  }, [questionOpen, sessionKey, participantId]);
  useParticipantPresence(
    data?.session.id,
    Boolean(data?.participant && !error && !final),
    runQuizPresence,
    refresh,
    Boolean(data?.participant?.returnCode),
  );

  return (
    <div
      className="quiz-runtime quiz-play play-surface quiz-theme"
      data-phase={data?.session.phase || "lobby"}
      data-theme={
        selfPace
          ? selfStatus && selfStatus !== "intro"
            ? "dark"
            : "light"
          : !data || inLobby || data.session.phase === "draft"
            ? "light"
            : "dark"
      }
    >
      {data && (
        <header className="play-bar quiz-play-bar">
          {selfPace ? (
            <span className="quiz-phase">
              {data.session.phase === "finished"
                ? t("Période close", "Period closed")
                : t("Chacun à son rythme", "At your own pace")}
            </span>
          ) : (
            <QuizPhaseLabel data={data} />
          )}
          {!inLobby && !final && data.participant?.result && (
            <span className="quiz-score">
              <strong>{data.participant.result.score}</strong>{" "}
              {data.participant.result.score === 1 ? "pt" : "pts"}
            </span>
          )}
          {(seconds !== null || data.session.paused) && (
            <QuizClock seconds={seconds} paused={data.session.paused} />
          )}
        </header>
      )}
      <main className="play-stage">
        {!data && !error && (
          <p role="status">
            {t("Chargement de votre partie…", "Loading your game…")}
          </p>
        )}
        {data && (
          <>
            {data.participant?.excluded ? (
              <section className="quiz-panel">
                <h1>{t("Participation interrompue", "Participation ended")}</h1>
                <p>
                  {t(
                    "L’animateur a exclu cette participation. Une reconnexion ne rétablit pas l’accès.",
                    "The host excluded this participation. Reconnecting does not restore access.",
                  )}
                </p>
              </section>
            ) : selfPace ? (
              <QuizSelfRun
                data={data}
                sessionKey={sessionKey}
                refresh={refresh}
                media={(refs, interactive = true) => (
                  <QuizMedia
                    refs={refs}
                    sessionKey={data.session.id}
                    actor="participant"
                    phaseScope={`${data.session.phaseRevision}:${data.participant?.self?.index ?? 0}`}
                    interactive={interactive}
                  />
                )}
              />
            ) : (
              <>
                {data.participant?.stage && (
                  <QuizStageInvite
                    status={data.participant.stage}
                    practice={Boolean(data.session.practice)}
                    reply={replyStage}
                  />
                )}
                {revealRound !== null && data.correction && (
                  <QuizCorrectionView
                    correction={data.correction}
                    question={data.question}
                    media={media}
                    headingRef={correctionHeading}
                    answered={data.responseCount}
                    answer={data.participant?.answer}
                    mediaScope={{
                      sessionKey: data.session.id,
                      actor: "participant",
                    }}
                  />
                )}
                {data.session.paused && (
                  <div className="notice warning" role="status">
                    <strong>{t("Pause commune", "Shared pause")}</strong>
                    <p>
                      {t(
                        "Le temps et les choix confirmés sont conservés. Attendez la reprise avant de modifier votre réponse.",
                        "Time and confirmed choices are preserved. Wait for the game to resume before changing your answer.",
                      )}
                    </p>
                  </div>
                )}
                {data.question && data.session.phase === "question" ? (
                  <section className="quiz-panel">
                    <span className="play-eyebrow">
                      {t("Question", "Question")} {data.session.roundIndex + 1}{" "}
                      / {data.session.questionCount}
                      {data.question.points &&
                        ` · ${data.question.points} ${t("points", "points")}`}
                    </span>
                    {/* The room looks at the question image together on the
                        big screen; the phone keeps to the answers, unless
                        the game is played remotely. */}
                    <QuizQuestion question={data.question} />
                    {remote ? (
                      <RoomImage
                        question={data.question}
                        seconds={seconds}
                        answerSeconds={
                          data.session.effectiveTiming?.answerSeconds
                        }
                      >
                        {media(data.question.media)}
                      </RoomImage>
                    ) : (
                      (data.question.media.length > 0 ||
                        data.question.imageDisplay === "tiles" ||
                        data.question.imageDisplay === "blur") && (
                        <p className="quiz-media-elsewhere">
                          {t(
                            "Regardez l’image sur l’écran de la salle.",
                            "Look at the image on the room screen.",
                          )}
                        </p>
                      )
                    )}
                    {!quizUsesChoices(data.question) ? (
                      <QuizTypedAnswer
                        key={data.question.id}
                        question={data.question}
                        recorded={data.participant?.answer}
                        editable={editable}
                        send={sendTyped}
                        onRecorded={() => setTypedReceipts((n) => n + 1)}
                      />
                    ) : (
                      <>
                        {data.question.selectionMode === "multiple" && (
                          <p id="quiz-choice-instructions">
                            {t(
                              "Cochez toutes les bonnes réponses.",
                              "Select all correct answers.",
                            )}
                          </p>
                        )}
                        <div
                          aria-describedby={
                            data.question.selectionMode === "multiple"
                              ? "quiz-choice-instructions"
                              : undefined
                          }
                          className="quiz-choices"
                          role="group"
                          aria-label={t("Votre choix", "Your choice")}
                        >
                          {data.question.choices.map((choice, index) => {
                            const selected = answer.desired.includes(choice.id);
                            const recorded = answer.confirmed.includes(
                              choice.id,
                            );
                            const changed = selected !== recorded;
                            const awaiting =
                              changed && answer.status === "sending";
                            const struck = removed.includes(choice.id);
                            return (
                              <button
                                className="quiz-choice"
                                data-choice-index={index}
                                data-removed={struck || undefined}
                                key={choice.id}
                                type="button"
                                aria-label={quizChoiceLabel(
                                  data.question,
                                  choice.id,
                                  "",
                                  t("Choix illustré", "Illustrated choice"),
                                )}
                                aria-pressed={selected}
                                data-pending={
                                  awaiting
                                    ? selected
                                      ? "add"
                                      : "remove"
                                    : undefined
                                }
                                aria-description={
                                  struck
                                    ? t(
                                        "Retirée par le 50/50",
                                        "Removed by the 50/50",
                                      )
                                    : awaiting
                                      ? selected
                                        ? t("Ajout en cours", "Adding answer")
                                        : t(
                                            "Retrait en cours",
                                            "Removing answer",
                                          )
                                      : undefined
                                }
                                disabled={
                                  (struck && !selected) ||
                                  !editable ||
                                  answer.status === "uncertain" ||
                                  answer.status === "failed"
                                }
                                onClick={() => intent.choose(choice.id)}
                              >
                                <span
                                  className="quiz-choice-letter quiz-choice-symbol"
                                  aria-hidden="true"
                                >
                                  {String.fromCharCode(65 + index)}
                                </span>
                                <span>
                                  <bdi>{choice.text}</bdi>
                                </span>
                                <span
                                  className="quiz-choice-mark"
                                  aria-hidden="true"
                                >
                                  {awaiting ? (
                                    <Clock3 />
                                  ) : changed && answer.error ? (
                                    <CircleHelp />
                                  ) : recorded ? (
                                    <Check />
                                  ) : null}
                                </span>
                                {media(choice.media, false)}
                              </button>
                            );
                          })}
                        </div>
                        <QuizAnswerStatus
                          question={data.question}
                          answer={answer}
                          editable={editable}
                        />
                      </>
                    )}
                    {jokers && (
                      <QuizJokers
                        jokers={jokers}
                        editable={editable}
                        serverNow={data.serverNow}
                        media={media}
                        play={playJoker}
                      />
                    )}
                    {answer.status === "uncertain" && editable && (
                      <Button
                        className="secondary"
                        onClick={() => intent.retry()}
                      >
                        {t(
                          "Réessayer le même envoi",
                          "Retry the same submission",
                        )}
                      </Button>
                    )}
                    {Boolean(answer.error) && (
                      <QuizError error={answer.error} retry={refresh} />
                    )}
                    {data.session.phase === "question" &&
                      quizUsesChoices(data.question) && (
                        <p className="help">
                          {data.question.selectionMode === "multiple"
                            ? t(
                                "Vous pouvez cocher ou décocher des réponses jusqu’à la fermeture. La dernière sélection enregistrée compte.",
                                "You can select or clear answers until the question closes. The last recorded selection counts.",
                              )
                            : t(
                                "Vous pouvez changer de réponse jusqu’à la fermeture. Votre dernier choix enregistré compte.",
                                "You can change your answer until the question closes. Your last recorded choice counts.",
                              )}
                        </p>
                      )}
                  </section>
                ) : data.question && data.session.phase === "reveal" ? (
                  <>
                    {assessment && (
                      <p className="notice" role="status">
                        {t(
                          "Réponses fermées. Votre score sera visible aux résultats.",
                          "Answers closed. Your score will be shown in the results.",
                        )}
                      </p>
                    )}
                    <QuizRevealReview
                      question={data.question}
                      answer={data.participant?.answer}
                      media={media}
                    />
                  </>
                ) : (
                  <section className="quiz-panel">
                    <h1>
                      {inLobby ? (
                        <bdi>{data.session.title}</bdi>
                      ) : data.session.phase === "countdown" ? (
                        t("Préparez-vous !", "Get ready!")
                      ) : data.session.phase === "intermission" ? (
                        t(
                          "La prochaine question arrive",
                          "The next question is coming",
                        )
                      ) : (
                        t("Partie terminée", "Game complete")
                      )}
                    </h1>
                    {inLobby && (
                      <>
                        {data.participant && (
                          <p className="quiz-identity">
                            <QuizAvatar
                              avatar={data.participant.avatar}
                              name={data.participant.name}
                            />
                            <span>
                              {t("Votre pseudo", "Your display name")}
                              <br />
                              <strong>
                                <bdi>{data.participant.name}</bdi>
                              </strong>
                            </span>
                          </p>
                        )}
                        <p>
                          {t(
                            "La première question apparaîtra ici au démarrage.",
                            "The first question will appear here when the game starts.",
                          )}
                        </p>
                        {assessment && (
                          <p className="notice">
                            {t(
                              "Cette partie est une évaluation : vous la jouez une seule fois, sans joker, sans correction ni classement. Vous verrez votre score aux résultats. Quitter cette page pendant une question est compté.",
                              "This game is an assessment: you play it once, with no joker, correction or leaderboard. You will see your score in the results. Leaving this page during a question is counted.",
                            )}
                          </p>
                        )}
                        <Guide
                          id="quiz-player"
                          placement="inline"
                          remote={remote}
                        />
                        <dl className="quiz-lobby-facts">
                          <div>
                            <dt>{t("Questions", "Questions")}</dt>
                            <dd>{data.session.questionCount}</dd>
                          </div>
                          <div>
                            <dt>{t("Participants", "Participants")}</dt>
                            <dd>{data.participantCount}</dd>
                          </div>
                        </dl>
                        {data.session.leaderboardVisible !== false &&
                          data.leaderboard.length > 0 && (
                            <ul
                              className="quiz-lobby-names"
                              aria-label={t(
                                "Participants dans le salon",
                                "Participants in the lobby",
                              )}
                            >
                              {data.leaderboard.map((person) => (
                                <li
                                  key={person.id}
                                  aria-current={
                                    person.id === data.participant?.id
                                      ? "true"
                                      : undefined
                                  }
                                >
                                  <span className="quiz-identity">
                                    <QuizAvatar
                                      avatar={person.avatar}
                                      name={person.name}
                                    />
                                    <bdi>{person.name}</bdi>
                                  </span>
                                  {person.id === data.participant?.id && (
                                    <> · {t("Vous", "You")}</>
                                  )}
                                </li>
                              ))}
                              {data.participantCount >
                                data.leaderboard.length && (
                                <li>
                                  +
                                  {data.participantCount -
                                    data.leaderboard.length}{" "}
                                  {t("autres", "more")}
                                </li>
                              )}
                            </ul>
                          )}
                      </>
                    )}
                    {final && data.participant && (
                      <p className="quiz-identity">
                        <QuizAvatar
                          avatar={data.participant.avatar}
                          name={data.participant.name}
                        />
                        <bdi>{data.participant.name}</bdi>
                      </p>
                    )}
                  </section>
                )}
                {["reveal", "intermission", "results", "finished"].includes(
                  data.session.phase,
                ) && (
                  <>
                    {data.participant && (!assessment || final) && (
                      <QuizPersonalResult
                        result={data.participant.result ?? null}
                        final={["results", "finished"].includes(
                          data.session.phase,
                        )}
                        assessment={assessment}
                      />
                    )}
                    {jokers && !final && <QuizJokerStatus jokers={jokers} />}
                    {!assessment && (
                      <QuizRanking
                        data={data}
                        podium={Boolean(final)}
                        animatePodium={sawLivePhase.current}
                      />
                    )}
                  </>
                )}
              </>
            )}
            {data.session.phase !== "question" && Boolean(answer.error) && (
              <QuizError error={answer.error} retry={refresh} />
            )}
            {(stale || !online || degraded) && (
              <QuizConnection
                degraded={degraded}
                stale={stale}
                online={online}
                updatedAt={updatedAt}
                refresh={refresh}
              />
            )}
          </>
        )}
        {Boolean(error) && <QuizError error={error} retry={refresh} />}
        {data?.participant && !error && !final && (
          <ReturnCode code={data.participant.returnCode} show={inLobby} />
        )}
        <footer className="participant-footer quiz-play-footer">
          {data?.participant && !final && (
            <SoundPrompt surface="player" advice={data.session.soundAdvice} />
          )}
          {data && (
            <QuizAtmosphere
              surface="participant"
              remote={remote}
              receipt={answer.receiptCount + typedReceipts}
              seconds={seconds}
              phase={data.session.phase}
              roundIndex={data.session.roundIndex}
              paused={data.session.paused}
            />
          )}
          {data && !inLobby && (
            <p>
              <bdi>{data.session.title}</bdi> ·{" "}
              {data.participant && (
                <span className="quiz-identity">
                  <QuizAvatar
                    avatar={data.participant.avatar}
                    name={data.participant.name}
                  />
                  <bdi>{data.participant.name}</bdi>
                </span>
              )}
            </p>
          )}
          <Link
            to={
              data
                ? `/quiz/join/${encodeURIComponent(data.session.code)}`
                : "/join"
            }
          >
            {t("Revenir à l’entrée", "Return to entry")}
          </Link>
          {(!data || inLobby || final) && (
            <HelpLink
              article="repondre-a-un-quiz"
              label={t("répondre au quiz", "answering the quiz")}
            >
              {t("Aide", "Help")}
            </HelpLink>
          )}
          <div className="play-footer-brand">
            <Brand />
            <Languages />
          </div>
          <LocalNotice />
        </footer>
      </main>
    </div>
  );
}
