import {
  effectiveQuizTiming,
  quizCanJoin,
  quizCanManageAdmissions,
  isQuizAvatar,
  quizAnswerChoiceIds,
  quizCorrectChoiceIds,
  quizIsPoll,
  quizQuestionPoints,
  quizIsAssessment,
  quizIsRemote,
  QUIZ_PAGE_LEAVES_MAX,
  type QuizContent,
  type QuizSnapshot,
  type QuizSessionView,
  type QuizCommandResult,
  type QuizRank,
  type QuizActivity,
  type QuizActivitySummary,
  type QuizSessionSetup,
  type QuizMediaRef,
  type QuizDetailedResults,
  type QuizQuestion,
  type QuizPublicQuestion,
  type QuizAnswer,
  type QuizJokerKind,
  type QuizStageView,
  type QuizCorrection,
  quizIsLive,
  quizIsQuiz,
} from "../../shared/quiz.ts";
import {
  mergeParticipationActions,
  mergeQuizAnswers,
  normalizedQuizName,
  participantActions,
  participationActions,
  quizParticipantConnected,
  quizRecoveryAttempt,
  quizReturnCode,
  quizTransferParticipation,
} from "./participation.ts";
import { quizCommandOptions } from "./store.ts";
import {
  quizJokerLedger,
  quizJokerState,
  quizJokerUnavailable,
  quizJokersEnabled,
  quizJokersPlayed,
} from "./jokers.ts";
import {
  validateActivityShape,
  validateQuizShape,
  quizLaunchIssues,
} from "./validation.ts";
import {
  quizSelfAnswer,
  quizSelfCloseIfDue,
  quizSelfClosesAt,
  quizSelfCounts,
  quizSelfFinish,
  quizSelfNext,
  quizSelfOpenIssue,
  quizSelfPaced,
  quizSelfParticipantView,
  quizSelfRows,
  quizSelfSettings,
  quizSelfStart,
  type QuizSelfTools,
} from "./self-pace.ts";
import {
  quizAnswerOutcome,
  quizPublicTypedFields,
  quizSameTypedAnswer,
  quizTypedAnswerFields,
  quizTypedAnswerLabel,
  quizTypedCorrection,
  quizCloudModeration,
} from "./question-types.ts";
import {
  normalizeQuizText,
  quizAnswered,
  quizIsUnscored,
} from "../../shared/quiz-question-types.ts";
import type {
  QuizActor,
  QuizGame,
  QuizStore,
  QuizTransaction,
  QuizPlayer,
} from "./store.ts";
export interface QuizHooks {
  schedule?(sessionId: string, action: string, epoch: number): Promise<void>;
  authorize(
    tx: QuizTransaction,
    actor: QuizActor,
    workspaceId: string,
    permission: "prepare" | "animate" | "results" | "owner",
  ): Promise<void>;
  validateMedia(
    tx: QuizTransaction,
    actor: QuizActor,
    workspaceId: string,
    content: QuizContent,
  ): Promise<void>;
}
function fail(message: string): never {
  throw new Error(message);
}
const clone = <T>(x: T): T => structuredClone(x);
const uuid = () => crypto.randomUUID();
async function mergeToken(value: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
/** Commands a participant sends about their own seat. */
const quizPlayerActions: string[] = [
  "answer",
  "joker",
  "stage_reply",
  "self_start",
  "self_answer",
  "self_next",
  "page_left",
];
const active = (g: QuizGame) =>
  !["draft", "lobby", "finished"].includes(g.phase);
const current = (g: QuizGame) => g.content.questions[g.roundIndex];
/**
 * The order the tiles of a question image open in: shuffled, but fixed for a
 * session and a question so that every screen, and every later snapshot,
 * opens the same tile at the same moment.
 */
export function quizTileOrder(seed: string, count: number): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++)
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const next = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
/**
 * The question image each role may see. While the question is open, a hidden
 * image reaches no screen but the organizer's, and the participant's phone,
 * which never shows it, receives it only when it is simply visible.
 */
function questionMedia(
  g: QuizGame,
  q: QuizQuestion,
  role: QuizSnapshot["role"],
  open = g.phase === "question",
): Pick<QuizPublicQuestion, "media" | "imageDisplay" | "imageTiles"> {
  const display =
    q.media.length && !quizSelfPaced(g)
      ? (q.imageDisplay ?? "visible")
      : "visible";
  if (display === "visible") return { media: visibleMedia(q.media, !open) };
  // Remotely the phone is the only screen: it plays the tiles and the blur
  // itself, so it receives the image the room screen would.
  const withheld =
    open &&
    role !== "organizer" &&
    (display === "hidden" ||
      (role === "participant" && !quizIsRemote(g.content.settings)));
  const size = q.imageTiles === 5 ? 5 : 3;
  return {
    media: withheld ? [] : visibleMedia(q.media, !open),
    imageDisplay: display,
    ...(display === "tiles"
      ? {
          imageTiles: {
            size,
            order: quizTileOrder(`${g.id}:${q.id}`, size * size),
          },
        }
      : {}),
  };
}
/**
 * The credit of an image (author, site, licence) can give the answer away,
 * for instance when the author is the person to recognise. It reaches the
 * screens only once the question is closed.
 */
function visibleMedia(refs: QuizMediaRef[], withCredit = true): QuizMediaRef[] {
  return refs.map((ref) => ({
    id: ref.id,
    version: ref.version,
    alt: ref.alt,
    ...(ref.fit ? { fit: ref.fit } : {}),
    ...(withCredit && ref.credit ? { credit: ref.credit } : {}),
  }));
}
function phaseQuestion(g: QuizGame) {
  return ["question", "reveal", "intermission"].includes(g.phase)
    ? (current(g)?.id ?? null)
    : null;
}
function view(g: QuizGame): QuizSessionView {
  return {
    id: g.id,
    activityId: g.activityId,
    code: g.code,
    title: g.content.title,
    phaseStartedAt: Number.isFinite(g.phaseStartedAt)
      ? new Date(g.phaseStartedAt).toISOString()
      : undefined,
    mode: "synchronized-quiz",
    version: 1,
    phase: g.phase,
    phaseRevision: g.phaseRevision,
    revision: g.revision,
    contentRevision: g.contentRevision,
    roundIndex: g.roundIndex,
    currentQuestionId: phaseQuestion(g),
    questionCount: g.content.questions.length,
    deadline:
      g.deadline === null || quizSelfPaced(g)
        ? null
        : new Date(g.deadline).toISOString(),
    paused: g.paused,
    pauseReason: g.pauseReason,
    remainingMs: g.remainingMs,
    driverId: g.driverId,
    driverEpoch: g.driverEpoch,
    capacity: g.content.settings.capacity,
    admissionOpen: quizCanManageAdmissions(g.phase) && g.admissionOpen,
    interrupted: g.interrupted,
    effectiveTiming: current(g)
      ? effectiveQuizTiming(g.content, current(g))
      : null,
    hold: g.hold,
    archivedAt: g.archivedAt,
    // An assessment never shares a ranking; rythme libre waits for the close.
    leaderboardVisible:
      !quizIsAssessment(g.content.settings) &&
      (["results", "finished"].includes(g.phase) ||
        (!quizSelfPaced(g) &&
          (g.content.settings.showInterimLeaderboard ?? true))),
    ...(quizSelfPaced(g)
      ? { selfPace: quizSelfSettings(g) }
      : {
          ...(g.content.settings.practice ? { practice: true } : {}),
          ...(g.content.settings.lobbyMusic
            ? { lobbyMusic: g.content.settings.lobbyMusic }
            : {}),
          ...(g.content.settings.gameMusic ? { gameMusic: true } : {}),
          ...(g.content.settings.pageSeconds
            ? { pageSeconds: g.content.settings.pageSeconds }
            : {}),
        }),
    ...(g.content.settings.soundAdvice
      ? { soundAdvice: g.content.settings.soundAdvice }
      : {}),
    ...launchView(g),
  };
}
// ---------------------------------------------------------------------------
// Launch rules: remote play and assessment, read from the game's settings.
// ---------------------------------------------------------------------------
function launchView(
  g: QuizGame,
): Pick<QuizSessionView, "delivery" | "assessment"> {
  return {
    ...(quizIsRemote(g.content.settings)
      ? { delivery: "remote" as const }
      : {}),
    ...(quizIsAssessment(g.content.settings) ? { assessment: true } : {}),
  };
}
/** Remotely there is no room screen to wait for. */
function needsProjection(g: QuizGame) {
  return !quizIsRemote(g.content.settings);
}
/** The player on stage belongs to the room, and never to an assessment. */
function stageAllowed(g: QuizGame) {
  return (
    !quizIsRemote(g.content.settings) && !quizIsAssessment(g.content.settings)
  );
}
/** In an assessment, only the organizer sees corrections and scores before the results. */
function assessmentWithholds(g: QuizGame, role: QuizSnapshot["role"]) {
  return (
    quizIsAssessment(g.content.settings) &&
    role !== "organizer" &&
    !["results", "finished"].includes(g.phase)
  );
}
function transition(
  g: QuizGame,
  phase: QuizGame["phase"],
  now: number,
  seconds: number | null,
) {
  g.phase = phase;
  if (!quizCanManageAdmissions(phase)) g.admissionOpen = false;
  g.phaseStartedAt = now;
  g.deadline = seconds === null ? null : now + seconds * 1000;
  g.phaseRevision++;
  g.revision++;
  g.remainingMs = null;
  if (phase === "question") {
    g.questionElapsedMs = 0;
    g.questionSegmentAt = now;
  }
}
function pause(g: QuizGame, now: number, reason: string) {
  if (g.paused || !active(g)) return;
  g.remainingMs = g.deadline === null ? null : Math.max(0, g.deadline - now);
  if (g.phase === "question")
    g.questionElapsedMs += Math.max(0, now - g.questionSegmentAt);
  g.deadline = null;
  g.paused = true;
  g.pauseReason = reason;
  g.phaseRevision++;
  g.revision++;
}
function reveal(g: QuizGame, now: number) {
  const q = current(g);
  if (!g.revealed.includes(q.id)) g.revealed.push(q.id);
  const t = effectiveQuizTiming(g.content, q);
  transition(
    g,
    "reveal",
    now,
    t.progression === "automatic" && !g.hold ? t.revealSeconds : null,
  );
}
function next(g: QuizGame, now: number) {
  if (g.roundIndex === g.content.questions.length - 1) {
    transition(g, "results", now, g.content.settings.finalSeconds);
    return;
  }
  const t = effectiveQuizTiming(g.content, current(g));
  transition(g, "intermission", now, t.intermissionSeconds);
}
// A database round trip may delay several one-second alarms. Give the
// scheduler the same recovery window as the conductor and projection.
const continuityWindowMs = 12_000;
function projectionConnected(g: QuizGame, now: number) {
  return (
    Boolean(g.projectionLease) &&
    g.projectionSeenAt !== null &&
    now - g.projectionSeenAt <= continuityWindowMs
  );
}
function advance(g: QuizGame, now: number) {
  // Rythme libre: nobody conducts, only the window end moves the game.
  if (quizSelfPaced(g)) {
    quizSelfCloseIfDue(g, now);
    return;
  }
  if (g.paused || !active(g)) return;
  if (
    now - (g.driverSeenAt ?? g.phaseStartedAt) > continuityWindowMs ||
    (needsProjection(g) &&
      now - (g.projectionSeenAt ?? g.phaseStartedAt) > continuityWindowMs)
  ) {
    pause(g, Math.min(now, g.deadline ?? now), "presence_lost");
    return;
  }
  if (g.deadline === null || now < g.deadline) return;
  // An interrupted scheduler must never silently catch up and skip rounds.
  if (now - g.deadline > continuityWindowMs) {
    pause(g, g.deadline, "scheduler_delayed");
    return;
  }
  if (g.phase === "countdown") {
    g.roundIndex = 0;
    transition(
      g,
      "question",
      now,
      effectiveQuizTiming(g.content, current(g)).answerSeconds,
    );
  } else if (g.phase === "question") reveal(g, now);
  else if (g.phase === "reveal") next(g, now);
  else if (g.phase === "intermission") {
    g.roundIndex++;
    transition(
      g,
      "question",
      now,
      effectiveQuizTiming(g.content, current(g)).answerSeconds,
    );
  } else if (g.phase === "results") transition(g, "finished", now, null);
}
function selectedChoices(
  q: QuizQuestion,
  payload: Record<string, unknown>,
): string[] {
  if (q.selectionMode !== "multiple") {
    if (
      typeof payload.choiceId !== "string" ||
      payload.choiceIds !== undefined ||
      !q.choices.some((choice) => choice.id === payload.choiceId)
    )
      fail("invalid_choice");
    return [payload.choiceId];
  }
  const ids = payload.choiceIds;
  if (
    payload.choiceId !== undefined ||
    !Array.isArray(ids) ||
    ids.length > q.choices.length
  )
    fail("invalid_choice");
  const selected = q.choices
    .filter((choice) => ids.includes(choice.id))
    .map((choice) => choice.id);
  if (selected.length !== ids.length) fail("invalid_choice");
  return selected;
}

/** Every item right, or the answer accepted: full marks on the question. */
function matchesAnswerKey(q: QuizQuestion, answer: QuizAnswer): boolean {
  return quizAnswerOutcome(q, answer).full;
}

/** How many counted participants chose each answer of a poll. */
function pollCounts(g: QuizGame, q: QuizQuestion) {
  const counts: Record<string, number> = Object.fromEntries(
    q.choices.map((choice) => [choice.id, 0]),
  );
  for (const p of g.players) {
    if (p.excluded || p.mergedInto) continue;
    for (const id of quizAnswerChoiceIds(p.answers[q.id]))
      if (id in counts) counts[id]++;
  }
  return counts;
}

function retainedChoiceLabels(q: QuizQuestion, ids: string[]) {
  return q.choices.flatMap((choice, index) => {
    if (!ids.includes(choice.id)) return [];
    const letter = String.fromCharCode(65 + index);
    const text =
      choice.text.trim() ||
      choice.media
        .map((m) => m.alt)
        .filter(Boolean)
        .join(" / ");
    return [text ? letter + ": " + text : letter];
  });
}

/**
 * Questions that count in the scores. In the conducted game, those revealed to
 * the room; in rythme libre, all of them: an unanswered question scores zero,
 * so a run in progress has a provisional score the organizer alone sees.
 */
function counted(g: QuizGame, questionId: string) {
  return quizSelfPaced(g) || g.revealed.includes(questionId);
}
function playerScore(g: QuizGame, answers: QuizPlayer["answers"]) {
  let score = 0,
    correctElapsedMs = 0;
  for (const q of g.content.questions) {
    if (!counted(g, q.id) || g.cancelled.includes(q.id)) continue;
    const a = answers[q.id];
    // Partial points count too; their time joins the tie-break.
    const earned = quizAnswerOutcome(q, a).points;
    if (a && earned > 0) {
      score += earned;
      correctElapsedMs += a.elapsedMs;
    }
  }
  return { score, correctElapsedMs };
}
function publicQuizIdentity(p: QuizPlayer) {
  return { id: p.id, name: p.name, ...(p.avatar ? { avatar: p.avatar } : {}) };
}
function ranks(g: QuizGame): QuizRank[] {
  const rows = g.players
    .filter((p) => !p.excluded)
    .map((p) => ({
      ...publicQuizIdentity(p),
      ...playerScore(g, p.answers),
      rank: 0,
    }));
  // Rythme libre without a clock: time depends on each person's breaks, so
  // equal scores share their rank.
  const timed = !quizSelfPaced(g) || quizSelfSettings(g).timer === "question";
  rows.sort(
    (a, b) =>
      b.score - a.score ||
      (timed ? a.correctElapsedMs - b.correctElapsedMs : 0) ||
      a.id.localeCompare(b.id),
  );
  rows.forEach((r, i) => {
    r.rank =
      i &&
      r.score === rows[i - 1].score &&
      (!timed || r.correctElapsedMs === rows[i - 1].correctElapsedMs)
        ? rows[i - 1].rank
        : i + 1;
  });
  return rows;
}
/** The staged player, while they can still be shown. */
function stagedPlayer(g: QuizGame) {
  const p = g.stage
    ? g.players.find((x) => x.id === g.stage!.participantId)
    : undefined;
  return p &&
    !p.excluded &&
    !p.mergedInto &&
    g.phase !== "finished" &&
    stageAllowed(g)
    ? p
    : undefined;
}
function stageView(
  g: QuizGame,
  p: QuizPlayer,
  rows: QuizRank[],
): QuizStageView {
  const q = current(g);
  const open = Boolean(q && ["question", "reveal"].includes(g.phase));
  const cancelled = Boolean(q && g.cancelled.includes(q.id));
  const practice = Boolean(g.content.settings.practice);
  const answer = open && q ? p.answers[q.id] : undefined;
  const ids = quizAnswerChoiceIds(answer);
  const revealed = open && g.phase === "reveal" && !cancelled;
  const scored = revealed && q && !quizIsUnscored(q);
  const outcome = scored ? quizAnswerOutcome(q, answer) : null;
  const correct = outcome ? outcome.full : null;
  const row = rows.find((r) => r.id === p.id);
  const play = open && q && !cancelled ? p.jokers?.[q.id] : undefined;
  return {
    participant: publicQuizIdentity(p),
    status: g.stage?.accepted ? "accepted" : "pending",
    practice,
    answered: quizAnswered(answer),
    choiceIds: open && (practice || revealed) ? ids : null,
    correct,
    points: outcome ? outcome.points : null,
    joker: play ? play.kind : null,
    streak: quizJokersEnabled(g).length ? quizJokerLedger(g, p).streak : null,
    score: row?.score ?? 0,
    rank: row?.rank ?? null,
  };
}
/** A question as the screens see it: no answer key, credits once closed. */
function publicQuestion(
  g: QuizGame,
  q: QuizQuestion,
  role: QuizSnapshot["role"],
  open: boolean,
): QuizPublicQuestion {
  return {
    id: q.id,
    ...(q.questionType ? { questionType: q.questionType } : {}),
    ...(q.selectionMode ? { selectionMode: q.selectionMode } : {}),
    ...(quizQuestionPoints(q) > 1 ? { points: quizQuestionPoints(q) } : {}),
    text: q.text,
    ...questionMedia(g, q, role, open),
    choices: q.choices.map((a) => ({
      id: a.id,
      text: a.text,
      media: visibleMedia(a.media, !open),
    })),
    ...quizPublicTypedFields(
      g.id,
      q,
      q.choices.map((a) => ({
        id: a.id,
        text: a.text,
        media: visibleMedia(a.media, !open),
      })),
    ),
  };
}
function correctionOf(g: QuizGame, q: QuizQuestion): QuizCorrection {
  const cancelled = g.cancelled.includes(q.id);
  const correctIds = cancelled ? [] : quizCorrectChoiceIds(q);
  return {
    correctChoiceId: cancelled ? null : q.correctChoiceId,
    ...(q.selectionMode === "multiple" ? { correctChoiceIds: correctIds } : {}),
    explanation: cancelled ? "" : q.explanation,
    explanationMedia: cancelled ? [] : visibleMedia(q.explanationMedia),
    choices: q.choices
      .filter((a) => correctIds.includes(a.id))
      .map((a) => ({
        id: a.id,
        explanation: a.explanation,
        explanationMedia: visibleMedia(a.explanationMedia),
      })),
    cancelled,
    ...(quizIsPoll(q) && !cancelled ? { counts: pollCounts(g, q) } : {}),
    ...(!cancelled
      ? quizTypedCorrection(
          q,
          g.players.filter((p) => !p.excluded && !p.mergedInto),
          g.cloudHidden?.[q.id],
        )
      : {}),
  };
}
const selfTools: QuizSelfTools = {
  publicQuestion: (g, q, open) => publicQuestion(g, q, "participant", open),
  correction: correctionOf,
  selectedChoices,
};
export function quizSnapshot(
  g: QuizGame,
  now: number,
  role: QuizSnapshot["role"],
  actor?: QuizActor,
): QuizSnapshot {
  const allRanks = ranks(g);
  const q = current(g),
    visible = q && ["question", "reveal"].includes(g.phase),
    p = actor ? g.players.find((p) => p.actorId === actor.id) : undefined;
  const self = quizSelfPaced(g);
  const selfView =
    self && role === "participant" && p && !p.excluded
      ? quizSelfParticipantView(g, p, now, allRanks, selfTools)
      : undefined;
  return {
    serverNow: new Date(now).toISOString(),
    role,
    session: { ...view(g), driverId: role === "organizer" ? g.driverId : null },
    question: selfView
      ? selfView.question
      : visible
        ? publicQuestion(g, q, role, g.phase === "question")
        : null,
    correction: selfView
      ? selfView.correction
      : g.phase === "reveal" && q && !assessmentWithholds(g, role)
        ? correctionOf(g, q)
        : null,
    responseCount: q
      ? g.players.filter((p) => !p.excluded && quizAnswered(p.answers[q.id]))
          .length
      : 0,
    ...(visible && quizJokersEnabled(g).length
      ? { jokersPlayed: quizJokersPlayed(g, q) }
      : {}),
    ...(() => {
      const staged = stagedPlayer(g);
      if (!staged || role === "participant") return {};
      if (role === "projection" && !g.stage?.accepted) return {};
      return { stage: stageView(g, staged, allRanks) };
    })(),
    participantCount: g.players.filter((p) => !p.excluded).length,
    ...(self ? { selfCounts: quizSelfCounts(g) } : {}),
    leaderboard:
      role === "organizer" || view(g).leaderboardVisible
        ? allRanks.slice(0, g.content.settings.leaderboardSize)
        : [],
    ...(role === "participant" && p
      ? {
          participant: {
            ...publicQuizIdentity(p),
            answer: selfView
              ? selfView.answer
              : q
                ? clone(p.answers[q.id] ?? null)
                : null,
            excluded: p.excluded,
            ...(p.returnCode ? { returnCode: p.returnCode } : {}),
            // Rythme libre: the rank waits for the window to close.
            result:
              p.excluded ||
              (self && g.phase !== "finished") ||
              assessmentWithholds(g, role)
                ? null
                : clone(allRanks.find((r) => r.id === p.id) ?? null),
            ...(selfView ? { self: selfView.self } : {}),
            ...(() => {
              const jokers = p.excluded
                ? undefined
                : quizJokerState(g, p, q, now, visibleMedia);
              return jokers ? { jokers } : {};
            })(),
            ...(stagedPlayer(g)?.id === p.id
              ? {
                  stage: g.stage?.accepted
                    ? ("accepted" as const)
                    : ("pending" as const),
                }
              : {}),
          },
        }
      : {}),
    ...(role === "organizer"
      ? {
          control: {
            participants: g.players
              .filter((p) => !p.mergedInto)
              .map((p) => ({
                ...publicQuizIdentity(p),
                excluded: p.excluded,
                lastSeenAt:
                  p.lastSeenAt === undefined
                    ? null
                    : new Date(p.lastSeenAt).toISOString(),
                connected: !p.excluded && quizParticipantConnected(p, now),
              })),
            participationRequests: (g.participationRequests ?? []).flatMap(
              (request) => {
                const target = g.players.find(
                  (p) => p.id === request.targetId && !p.excluded,
                );
                return request.status === "pending" && target
                  ? [
                      {
                        id: request.id,
                        participantId: target.id,
                        name: target.name,
                        score: playerScore(g, target.answers).score,
                        lastSeenAt:
                          target.lastSeenAt === undefined
                            ? null
                            : new Date(target.lastSeenAt).toISOString(),
                        connected: quizParticipantConnected(target, now),
                      },
                    ]
                  : [];
              },
            ),
            ...(g.participationMerges
              ? {
                  latestMergeId:
                    g.participationMerges.filter((m) => !m.undone).at(-1)?.id ??
                    null,
                }
              : {}),
            canDrive: g.driverId === actor?.id,
            canClaimDriver: g.driverId === actor?.id,
            canViewResults: false,
            projectionConnected: projectionConnected(g, now),
            ...(self ? { selfProgress: quizSelfRows(g, allRanks) } : {}),
            ...(visible && q.questionType === "wordcloud"
              ? {
                  cloud: quizCloudModeration(
                    q,
                    g.players.filter((p) => !p.excluded && !p.mergedInto),
                    g.cloudHidden?.[q.id],
                  ),
                }
              : {}),
            timing: {
              settings: clone(g.content.settings),
              overrides: clone(current(g)?.timing ?? {}),
            },
          },
        }
      : {}),
  };
}
function game(tx: QuizTransaction, key: unknown) {
  return (
    tx.state.games.find(
      (g) => g.id === key || g.code === String(key).toUpperCase(),
    ) ?? fail("not_found")
  );
}
function expected(g: QuizGame, p: Record<string, unknown>, driver = true) {
  if (p.phaseRevision !== g.phaseRevision || p.questionId !== phaseQuestion(g))
    fail("conflict_revision");
  if (p.driverEpoch !== g.driverEpoch) fail("conflict_driver");
  if (driver && g.driverId !== p.__actor) fail("conflict_driver");
}
function fingerprint(action: string, p: unknown) {
  return JSON.stringify([action, p]);
}
export class QuizService {
  readonly store: QuizStore;
  readonly hooks: QuizHooks;
  constructor(store: QuizStore, hooks: QuizHooks) {
    this.store = store;
    this.hooks = hooks;
  }
  async permitted(
    tx: QuizTransaction,
    actor: QuizActor,
    workspaceId: string,
    permission: "prepare" | "animate" | "results" | "owner",
  ) {
    try {
      await this.hooks.authorize(tx, actor, workspaceId, permission);
      return true;
    } catch (e) {
      if (!(e instanceof Error) || e.message !== "forbidden") throw e;
      return false;
    }
  }
  async preparationOrAnimation(
    tx: QuizTransaction,
    actor: QuizActor,
    workspaceId: string,
  ) {
    if (
      !(await this.permitted(tx, actor, workspaceId, "prepare")) &&
      !(await this.permitted(tx, actor, workspaceId, "animate"))
    )
      fail("forbidden");
  }
  async listing(actor: QuizActor, options: { cursor?: string } = {}) {
    const offset = options.cursor === undefined ? 0 : Number(options.cursor);
    if (
      (options.cursor !== undefined && !/^[0-9]+$/.test(options.cursor)) ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > 1000000
    )
      fail("invalid_cursor");
    return this.store.transaction(
      async (tx) => {
        const activities: QuizActivity[] = [],
          activitySummaries: QuizActivitySummary[] = [],
          sessions: QuizSessionView[] = [];
        for (const a of tx.state.activities) {
          const prepare = await this.permitted(
            tx,
            actor,
            a.workspaceId,
            "prepare",
          );
          const animate =
            prepare ||
            (await this.permitted(tx, actor, a.workspaceId, "animate"));
          if (prepare) activities.push(clone(a));
          if (animate) {
            // A word cloud or a poll cannot open a game yet: never ready.
            const live = quizIsLive(a.content) ? a.content.mode : undefined;
            let ready =
              !live &&
              quizIsQuiz(a.content) &&
              quizLaunchIssues(a.content).length === 0;
            if (ready)
              try {
                await this.hooks.validateMedia(
                  tx,
                  actor,
                  a.workspaceId,
                  a.content as QuizContent,
                );
              } catch (e) {
                if (!(e instanceof Error) || e.message !== "invalid_media")
                  throw e;
                ready = false;
              }
            activitySummaries.push({
              id: a.id,
              workspaceId: a.workspaceId,
              revision: a.revision,
              title: a.content.title,
              description: a.content.description,
              questionCount: a.content.questions.length,
              ready,
              ...(live ? { mode: live } : {}),
              archivedAt: a.archivedAt,
              updatedAt: a.updatedAt,
            });
          }
        }
        for (const g of tx.state.games) {
          for (const permission of ["prepare", "animate", "results"] as const) {
            if (await this.permitted(tx, actor, g.workspaceId, permission)) {
              sessions.push(view(g));
              break;
            }
          }
        }
        if (tx.state.cataloguePage)
          return {
            activities,
            activitySummaries,
            sessions,
            ...tx.state.cataloguePage,
          };
        // The explicit legacy/local store supplies all entities. Apply the same
        // authorized pagination here; the scoped SQL store has already paged.
        activitySummaries.sort((a, b) => a.id.localeCompare(b.id));
        sessions.sort((a, b) => a.id.localeCompare(b.id));
        const pageSummaries = activitySummaries.slice(offset, offset + 100);
        const pageIds = new Set(pageSummaries.map((a) => a.id));
        return {
          activities: activities.filter((a) => pageIds.has(a.id)),
          activitySummaries: pageSummaries,
          sessions: sessions.slice(offset, offset + 100),
          ...(activitySummaries.length > offset + 100 ||
          sessions.length > offset + 100
            ? { nextCursor: String(offset + 100) }
            : {}),
        };
      },
      { scope: { kind: "catalogue", actorId: actor.id, limit: 100, offset } },
    );
  }
  async organizerSnapshot(tx: QuizTransaction, g: QuizGame, actor: QuizActor) {
    const snapshot = quizSnapshot(g, tx.now, "organizer", actor);
    const animate = await this.permitted(tx, actor, g.workspaceId, "animate");
    snapshot.control!.canDrive = animate && g.driverId === actor.id;
    snapshot.control!.canClaimDriver = animate;
    if (g.phase === "finished") {
      snapshot.control!.participationRequests = [];
      snapshot.control!.canMergeParticipants =
        !g.archivedAt &&
        (snapshot.control!.canDrive ||
          (await this.permitted(tx, actor, g.workspaceId, "owner")));
    }
    snapshot.control!.canViewResults = await this.permitted(
      tx,
      actor,
      g.workspaceId,
      "results",
    );
    return snapshot;
  }
  async results(actor: QuizActor, id: string): Promise<QuizDetailedResults> {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, id);
        await this.hooks.authorize(tx, actor, g.workspaceId, "results");
        const revealed = g.content.questions
          .map((q, index) => ({ q, index }))
          .filter(({ q }) => counted(g, q.id));
        const ranking = ranks(g);
        const jokers = quizJokersEnabled(g).length > 0;
        return {
          serverNow: new Date(tx.now).toISOString(),
          session: {
            id: g.id,
            title: g.content.title,
            phase: g.phase,
            interrupted: g.interrupted,
            contentRevision: g.contentRevision,
          },
          rounds: revealed.map(({ q, index }) => ({
            questionId: q.id,
            number: index + 1,
            text: q.text,
            cancelled: g.cancelled.includes(q.id),
          })),
          participants: g.players
            .filter((p) => !p.mergedInto)
            .map((p) => ({
              ...publicQuizIdentity(p),
              excluded: p.excluded,
              ...playerScore(g, p.answers),
              rank: ranking.find((r) => r.id === p.id)?.rank ?? null,
              ...(jokers
                ? { bestStreak: quizJokerLedger(g, p).bestStreak }
                : {}),
              ...(quizIsAssessment(g.content.settings)
                ? { pageLeaves: p.pageLeaves ?? 0 }
                : {}),
              answers: revealed.map(({ q }) => {
                const a = p.answers[q.id],
                  cancelled = g.cancelled.includes(q.id),
                  ids = quizAnswerChoiceIds(a),
                  answered = quizAnswered(a),
                  outcome = quizAnswerOutcome(q, a),
                  correct = outcome.full,
                  typedLabel = quizTypedAnswerLabel(q, a);
                const selected = q.choices.filter((choice) =>
                  ids.includes(choice.id),
                );
                return {
                  questionId: q.id,
                  choiceId: ids[0] ?? null,
                  ...(q.selectionMode === "multiple" ? { choiceIds: ids } : {}),
                  choiceLabel:
                    typedLabel ??
                    (retainedChoiceLabels(q, ids).join(" · ") || null),
                  choiceText:
                    typedLabel ??
                    (selected.length
                      ? selected.map((choice) => choice.text).join(" · ")
                      : null),
                  status: cancelled
                    ? ("cancelled" as const)
                    : !answered
                      ? ("unanswered" as const)
                      : quizIsUnscored(q)
                        ? ("poll" as const)
                        : correct
                          ? ("correct" as const)
                          : outcome.points > 0
                            ? ("partial" as const)
                            : ("incorrect" as const),
                  score: !cancelled ? outcome.points : 0,
                  elapsedMs: answered ? a.elapsedMs : null,
                  recordedAt: answered ? a.recordedAt : null,
                  revision: a?.revision ?? 0,
                  ...(p.jokers?.[q.id] && !cancelled
                    ? { joker: p.jokers[q.id].kind }
                    : {}),
                };
              }),
            })),
        };
      },
      { scope: { kind: "game", key: id } },
    );
  }
  async setup(actor: QuizActor, id: string): Promise<QuizSessionSetup> {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, id);
        await this.preparationOrAnimation(tx, actor, g.workspaceId);
        if (g.phase !== "draft") fail("invalid_state");
        return {
          sessionId: g.id,
          workspaceId: g.workspaceId,
          revision: g.contentRevision,
          title: g.content.title,
          description: g.content.description,
          settings: clone(g.content.settings),
          questions: g.content.questions.map((q) => ({
            id: q.id,
            text: q.text,
            timing: clone(q.timing),
          })),
        };
      },
      { scope: { kind: "game", key: id } },
    );
  }
  async activity(actor: QuizActor, id: string) {
    return this.store.transaction(
      async (tx) => {
        const a =
          tx.state.activities.find((a) => a.id === id) ?? fail("not_found");
        await this.hooks.authorize(tx, actor, a.workspaceId, "prepare");
        return clone(a);
      },
      { scope: { kind: "activity", key: id } },
    );
  }
  async content(actor: QuizActor, id: string) {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, id);
        await this.hooks.authorize(tx, actor, g.workspaceId, "prepare");
        if (g.phase !== "draft") fail("invalid_state");
        return {
          content: clone(g.content),
          revision: g.contentRevision,
          workspaceId: g.workspaceId,
        };
      },
      { scope: { kind: "game", key: id } },
    );
  }
  async snapshot(key: string, actor: QuizActor | null, projection = false) {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, key);
        if (projection) {
          if (g.phase === "draft") fail("not_found");
          return quizSnapshot(g, tx.now, "projection");
        }
        if (!actor) fail("unauthenticated");
        const p = g.players.find((p) => p.actorId === actor.id);
        if (p) {
          if (p.excluded) fail("forbidden");
          return quizSnapshot(g, tx.now, "participant", actor);
        }
        let allowed = false;
        for (const permission of ["animate", "results", "prepare"] as const) {
          try {
            await this.hooks.authorize(tx, actor, g.workspaceId, permission);
            allowed = true;
            break;
          } catch (e) {
            if (!(e instanceof Error) || e.message !== "forbidden") throw e;
          }
        }
        if (!allowed) fail("forbidden");
        const snapshot = await this.organizerSnapshot(tx, g, actor);
        return snapshot;
      },
      { scope: { kind: "game", key } },
    );
  }
  async presence(key: string, lease: unknown) {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, key);
        if (g.phase === "draft") fail("not_found");
        if (
          typeof lease !== "string" ||
          !g.projectionLease ||
          lease !== g.projectionLease
        )
          fail("forbidden");
        g.projectionSeenAt = tx.now;
        return { ok: true };
      },
      { scope: { kind: "game", key } },
    );
  }
  async restart() {
    return this.store.transaction(
      async (tx) => {
        for (const g of tx.state.games) {
          // On a crash, freeze at the last durable server-observed activity rather
          // than charging offline downtime to the players. Graceful stop already pauses.
          const answerTimes = Object.values(
            current(g)
              ? g.players
                  .flatMap((p) => Object.values(p.answers))
                  .filter((a) => a.questionId === current(g).id)
              : [],
          ).map((a) => Date.parse(a.recordedAt));
          const checkpoint = Math.max(
            g.phaseStartedAt,
            g.driverSeenAt ?? g.phaseStartedAt,
            g.projectionSeenAt ?? g.phaseStartedAt,
            ...answerTimes,
          );
          pause(
            g,
            Math.min(tx.now, g.deadline ?? tx.now, checkpoint),
            "server_restarted",
          );
        }
      },
      { scope: { kind: "global" } },
    );
  }
  async suspend() {
    return this.store.transaction(
      async (tx) => {
        for (const g of tx.state.games)
          pause(g, Math.min(tx.now, g.deadline ?? tx.now), "server_stopped");
      },
      { scope: { kind: "global" } },
    );
  }
  async pauseSession(id: string, reason: string, expectedEpoch?: number) {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, id);
        if (
          expectedEpoch !== undefined &&
          (g.schedulerEpoch ?? 0) !== expectedEpoch
        )
          return;
        const before = g.phaseRevision;
        pause(g, Math.min(tx.now, g.deadline ?? tx.now), reason);
        if (g.phaseRevision !== before)
          g.schedulerEpoch = (g.schedulerEpoch ?? 0) + 1;
      },
      { scope: { kind: "game", key: id } },
    );
  }
  async tickSession(
    id: string,
    lastTickAt: number | null,
    expectedEpoch: number,
  ) {
    return this.store.transaction(
      async (tx) => {
        const g = game(tx, id);
        // Fence before any mutation, under the same aggregate lock as pause/resume.
        // A late alarm may have acquired its SQL connection after a new resume committed.
        if ((g.schedulerEpoch ?? 0) !== expectedEpoch)
          return {
            now: tx.now,
            continue: false,
            nextAt: tx.now + 1000,
            stale: true,
          };
        // Rythme libre sleeps until the window end; no catch-up pause applies.
        if (quizSelfPaced(g)) {
          quizSelfCloseIfDue(g, tx.now);
          const closesAt = quizSelfClosesAt(g);
          return {
            now: tx.now,
            continue: g.phase === "lobby" && closesAt !== null,
            nextAt: Math.max(tx.now + 1000, closesAt ?? 0),
            stale: false,
          };
        }
        if (lastTickAt !== null && tx.now - lastTickAt > continuityWindowMs)
          pause(
            g,
            Math.min(tx.now, g.deadline ?? tx.now, lastTickAt),
            "scheduler_delayed",
          );
        else advance(g, tx.now);
        return {
          now: tx.now,
          continue: active(g) && !g.paused,
          nextAt: tx.now + 1000,
          stale: false,
        };
      },
      { scope: { kind: "game", key: id } },
    );
  }
  async tick() {
    return this.store.transaction(
      async (tx) => {
        for (const g of tx.state.games) advance(g, tx.now);
      },
      { scope: { kind: "global" } },
    );
  }
  private async participationCommand(
    tx: QuizTransaction,
    g: QuizGame,
    actor: QuizActor,
    action: string,
    payload: Record<string, unknown>,
    requestId: string,
  ): Promise<QuizCommandResult> {
    const { now } = tx;
    const finished = g.phase === "finished";
    const mergeAction = mergeParticipationActions.some(
      (item) => item === action,
    );
    if (g.archivedAt || g.phase === "draft" || (finished && !mergeAction))
      fail("closed");
    const player = g.players.find((p) => p.actorId === actor.id && !p.excluded);
    const requests = g.participationRequests ?? [];
    if (participantActions.some((item) => item === action)) {
      if (actor.kind !== "participant") fail("forbidden");
      if (action === "participant_presence") {
        if (!player) fail("forbidden");
        player.returnCode ??= quizReturnCode();
        if (now - (player.lastSeenAt ?? 0) >= 8000) player.lastSeenAt = now;
        return { sessionId: g.id };
      }
      if (action === "cancel_participation_request") {
        const request = requests.find(
          (r) => r.actorId === actor.id && r.id === payload.requestId,
        );
        if (!request) fail("not_found");
        if (request.status === "pending") {
          request.status = "cancelled";
          request.decidedBy = actor.id;
          request.decidedAt = now;
          g.revision++;
        }
        return {
          sessionId: g.id,
          recovery: { state: request.status, requestId: request.id },
        };
      }
      if (player)
        return {
          sessionId: g.id,
          participantId: player.id,
          recovery: { state: "approved" },
        };
      if (g.players.some((p) => p.actorId === actor.id)) fail("forbidden");

      const existing = requests.find(
        (r) => r.actorId === actor.id && r.id === payload.requestId,
      );
      if (existing) {
        return {
          sessionId: g.id,
          recovery: { state: existing.status, requestId: existing.id },
        };
      }
      if (typeof payload.name !== "string" || payload.name.length > 160)
        fail("invalid_name");
      const name = normalizedQuizName(payload.name);
      if (!name) fail("invalid_name");
      const targets = g.players.filter(
        (p) => !p.excluded && normalizedQuizName(p.name) === name,
      );
      if (!targets.length) fail("not_found");
      if (action === "recover_participation") {
        if (
          typeof payload.returnCode !== "string" ||
          payload.returnCode.length > 32
        )
          fail("invalid_payload");
        const available = targets.filter((p) => quizRecoveryAttempt(p, now));
        if (!available.length) return { recovery: { state: "rate_limited" } };
        const code = payload.returnCode.trim().toUpperCase();
        const target = available.find(
          (p) => p.returnCode && p.returnCode === code,
        );
        if (!target) return { recovery: { state: "invalid_code" } };
        quizTransferParticipation(g, target, actor, now);
        return {
          sessionId: g.id,
          participantId: target.id,
          recovery: { state: "approved" },
        };
      }
      if (targets.length !== 1) fail("conflict_participant_ambiguous");
      const pending = requests.find(
        (r) => r.actorId === actor.id && r.status === "pending",
      );
      if (pending)
        return {
          sessionId: g.id,
          recovery: { state: "pending", requestId: pending.id },
        };
      if (
        requests.filter(
          (r) => r.actorId === actor.id && now - r.requestedAt < 900_000,
        ).length >= 3 ||
        requests.filter(
          (r) => r.targetId === targets[0].id && now - r.requestedAt < 900_000,
        ).length >= 12
      )
        return { recovery: { state: "rate_limited" } };
      const request = {
        id: uuid(),
        targetId: targets[0].id,
        actorId: actor.id,
        requestedAt: now,
        status: "pending" as const,
      };
      (g.participationRequests ??= []).push(request);
      g.revision++;
      return {
        sessionId: g.id,
        recovery: { state: "pending", requestId: request.id },
      };
    }

    if (finished) {
      if (
        g.driverId !== actor.id ||
        !(await this.permitted(tx, actor, g.workspaceId, "animate"))
      )
        await this.hooks.authorize(tx, actor, g.workspaceId, "owner");
    } else await this.hooks.authorize(tx, actor, g.workspaceId, "animate");
    expected(g, { ...payload, __actor: actor.id }, !finished);
    if (action === "resolve_participation_request") {
      const request = requests.find((r) => r.id === payload.requestId);
      if (!request) fail("not_found");
      if (request.status !== "pending") fail("invalid_state");
      if (typeof payload.approve !== "boolean") fail("invalid_payload");
      const target = g.players.find(
        (p) => p.id === request.targetId && !p.excluded,
      );
      if (!target) fail("not_found");
      if (payload.approve) {
        if (
          quizParticipantConnected(target, now) &&
          payload.confirmActive !== true
        )
          fail("conflict_participant_active");
        if (g.players.some((p) => p.actorId === request.actorId))
          fail("conflict_participant");
        quizTransferParticipation(
          g,
          target,
          { id: request.actorId, kind: "participant" },
          now,
          actor.id,
        );
      } else {
        request.status = "refused";
        request.decidedBy = actor.id;
        request.decidedAt = now;
        g.revision++;
      }
      return { sessionId: g.id };
    }
    const receiptKey = actor.id + ":" + requestId;
    const fp = fingerprint(action, payload);
    const receipt = tx.state.receipts[receiptKey];
    if (receipt) {
      if (receipt.fingerprint !== fp) fail("conflict_request");
      return clone(receipt.result) as QuizCommandResult;
    }
    const recordCorrection = () => {
      const result = { sessionId: g.id, revision: ++g.revision };
      tx.state.receipts[receiptKey] = { fingerprint: fp, result };
      return result;
    };
    if (action === "undo_participant_merge") {
      const merge = g.participationMerges?.filter((m) => !m.undone).at(-1);
      if (!merge || merge.id !== payload.mergeId) fail("not_found");
      const keeper = g.players.find(
        (p) => p.id === merge.keeperId && !p.excluded,
      );
      const removed = g.players.find(
        (p) => p.id === merge.removedId && p.mergedInto === merge.keeperId,
      );
      if (
        !keeper ||
        !removed ||
        JSON.stringify(keeper.answers) !== JSON.stringify(merge.applied)
      )
        fail("conflict_participant");
      if (
        !finished &&
        g.players.filter((p) => !p.excluded).length >=
          g.content.settings.capacity
      )
        fail("conflict_participant");
      if (finished) merge.rankingBeforeUndo = ranks(g);
      keeper.answers = clone(merge.previous);
      // In-flight answer changes on the kept device must re-read the restored set.
      for (const [questionId, answer] of Object.entries(keeper.answers)) {
        answer.revision =
          Math.max(answer.revision, merge.applied[questionId]?.revision ?? 0) +
          1;
      }
      for (const [questionId, answer] of Object.entries(merge.applied)) {
        if (Object.hasOwn(keeper.answers, questionId)) continue;
        const { order: _order, text: _text, ...rest } = answer;
        keeper.answers[questionId] = {
          ...rest,
          choiceId: "",
          ...(answer.choiceIds ? { choiceIds: [] } : {}),
          revision: answer.revision + 1,
          recordedAt: new Date(now).toISOString(),
          elapsedMs: 0,
        };
      }
      removed.excluded = false;
      delete removed.mergedInto;
      merge.undone = true;
      merge.undoneBy = actor.id;
      merge.undoneAt = now;
      return recordCorrection();
    }
    const keeper = g.players.find(
      (p) => p.id === payload.keepId && !p.excluded,
    );
    const removed = g.players.find(
      (p) => p.id === payload.removeId && !p.excluded,
    );
    if (!keeper || !removed || keeper === removed) fail("invalid_payload");
    const answers = mergeQuizAnswers(
      g.content.questions,
      keeper,
      removed,
      matchesAnswerKey,
    );
    const token = JSON.stringify([
      keeper.id,
      removed.id,
      keeper.answers,
      removed.answers,
      g.revealed,
      g.cancelled,
      finished ? g.revision : null,
    ]);
    if (action === "preview_participant_merge") {
      return {
        sessionId: g.id,
        mergePreview: {
          keepId: keeper.id,
          removeId: removed.id,
          token: await mergeToken(token),
          totalPoints: playerScore(g, answers).score,
          retained: g.content.questions.flatMap((q, i) =>
            counted(g, q.id) && !g.cancelled.includes(q.id) && answers[q.id]
              ? [
                  {
                    label: q.internalTitle || q.text || String(i + 1),
                    points: quizAnswerOutcome(q, answers[q.id]).points,
                  },
                ]
              : [],
          ),
        },
      };
    }
    if (payload.token !== (await mergeToken(token)))
      fail("conflict_participant");
    (g.participationMerges ??= []).push({
      id: uuid(),
      keeperId: keeper.id,
      removedId: removed.id,
      previous: clone(keeper.answers),
      applied: clone(answers),
      ...(finished ? { rankingBefore: ranks(g) } : {}),
      actorId: actor.id,
      at: now,
    });
    keeper.answers = answers;
    removed.mergedInto = keeper.id;
    removed.excluded = true;
    for (const request of requests) {
      if (request.targetId === removed.id && request.status === "pending") {
        request.status = "cancelled";
        request.decidedBy = actor.id;
        request.decidedAt = now;
      }
    }
    return recordCorrection();
  }
  async command(
    actor: QuizActor,
    action: string,
    payload: Record<string, unknown>,
    requestId: string,
  ): Promise<QuizCommandResult> {
    if (!/^[a-f0-9-]{36}$/i.test(requestId)) fail("invalid_request_id");
    if (participationActions.some((item) => item === action)) {
      return this.store.transaction(
        async (tx) =>
          this.participationCommand(
            tx,
            game(tx, payload.sessionId),
            actor,
            action,
            payload,
            requestId,
          ),
        {
          scope: { kind: "game", key: String(payload.sessionId ?? "") },
          ...(action === "merge_participants" ||
          action === "undo_participant_merge"
            ? { receipt: { actorId: actor.id, requestId } }
            : {}),
        },
      );
    }
    let schedulerEpoch = 0;
    const result = await this.store.transaction(
      async (tx) => {
        const p = payload,
          key = actor.id + ":" + requestId,
          fp = fingerprint(action, p),
          // Presence is refreshed under the same permission/driver/phase guards below.
          // It is naturally repeatable and must not grow the durable command journal,
          // or replay an old snapshot instead of refreshing the current presence.
          receipt = action === "heartbeat" ? undefined : tx.state.receipts[key];
        // Recheck permission even on a retry: revocation cannot be bypassed by receipts.
        let g: QuizGame | undefined;
        if (p.sessionId) g = game(tx, p.sessionId);
        const initialPhaseRevision = g?.phaseRevision;
        schedulerEpoch = g?.schedulerEpoch ?? 0;
        if (g && !["join", ...quizPlayerActions].includes(action))
          await this.hooks.authorize(
            tx,
            actor,
            g.workspaceId,
            action === "save_session" ||
              action === "archive_session" ||
              action === "restore_session"
              ? "prepare"
              : "animate",
          );
        if (
          [
            "save_activity",
            "archive_activity",
            "restore_activity",
            "create_session",
          ].includes(action)
        ) {
          const a = tx.state.activities.find(
            (a) => a.id === (p.activityId ?? p.id),
          );
          const workspaceId =
            action === "save_activity" ? p.workspaceId : a?.workspaceId;
          if (typeof workspaceId !== "string") fail("not_found");
          if (action === "create_session")
            await this.preparationOrAnimation(tx, actor, workspaceId);
          else await this.hooks.authorize(tx, actor, workspaceId, "prepare");
        }
        const playerAction = quizPlayerActions.includes(action);
        const answerPlayer = playerAction
          ? g?.players.find((x) => x.actorId === actor.id && !x.excluded)
          : undefined;
        if (playerAction) {
          if (!g) fail("not_found");
          if (!answerPlayer) fail("forbidden");
          if (
            p.participantId !== answerPlayer.id &&
            (p.participantId !== undefined ||
              g.players.some((x) => x.previousActors?.includes(actor.id)))
          )
            fail("forbidden");
        }
        if (
          (receipt || action === "heartbeat") &&
          g &&
          ![
            "save_session",
            "configure_session",
            "archive_session",
            "restore_session",
            "join",
            ...quizPlayerActions,
          ].includes(action)
        ) {
          if (
            g.driverId !== actor.id ||
            (action !== "claim_driver" && p.driverEpoch !== g.driverEpoch)
          )
            fail("conflict_driver");
        }
        if (
          g?.archivedAt &&
          !["restore_session", "archive_session"].includes(action)
        )
          fail("invalid_state");
        if (receipt) {
          if (receipt.fingerprint !== fp) fail("conflict_request");
          if (action === "join") {
            const previous = game(tx, p.code);
            const { participantId } = receipt.result as QuizCommandResult;
            if (
              !previous.players.some(
                (x) =>
                  x.id === participantId &&
                  x.actorId === actor.id &&
                  !x.excluded,
              )
            )
              fail("forbidden");
            return {
              sessionId: previous.id,
              participantId,
              snapshot: quizSnapshot(previous, tx.now, "participant", actor),
            };
          }
          return clone(receipt.result) as QuizCommandResult;
        }
        let result: QuizCommandResult;
        if (action === "save_activity") {
          const content = p.content;
          validateActivityShape(content);
          if (typeof p.workspaceId !== "string") fail("invalid_payload");
          await this.hooks.authorize(tx, actor, p.workspaceId, "prepare");
          let a = tx.state.activities.find((a) => a.id === p.id);
          if (p.id && !a) fail("not_found");
          if (a) {
            if (a.workspaceId !== p.workspaceId) fail("forbidden");
            if (a.revision !== p.expectedRevision) fail("conflict_revision");
            a.content = clone(content);
            a.revision++;
            a.updatedAt = new Date(tx.now).toISOString();
          } else {
            a = {
              id: uuid(),
              workspaceId: p.workspaceId,
              revision: 1,
              content: clone(content),
              updatedAt: new Date(tx.now).toISOString(),
              archivedAt: null,
            };
            tx.state.activities.push(a);
          }
          result = { activityId: a.id, revision: a.revision };
        } else if (
          action === "archive_activity" ||
          action === "restore_activity"
        ) {
          const a =
            tx.state.activities.find((a) => a.id === p.activityId) ??
            fail("not_found");
          await this.hooks.authorize(tx, actor, a.workspaceId, "prepare");
          if (p.expectedRevision !== a.revision) fail("conflict_revision");
          a.archivedAt =
            action === "archive_activity"
              ? new Date(tx.now).toISOString()
              : null;
          a.revision++;
          result = { activityId: a.id, revision: a.revision };
        } else if (action === "create_session") {
          const a =
            tx.state.activities.find((a) => a.id === p.activityId) ??
            fail("not_found");
          await this.preparationOrAnimation(tx, actor, a.workspaceId);
          // Word clouds and polls are prepared now and played in a later lot.
          if (!quizIsQuiz(a.content)) fail("live_unavailable");
          const content = a.content;
          if (!(await this.permitted(tx, actor, a.workspaceId, "prepare"))) {
            if (quizLaunchIssues(content).length) fail("invalid_content");
            await this.hooks.validateMedia(tx, actor, a.workspaceId, content);
          }
          if (a.archivedAt) fail("invalid_state");
          let code: string;
          do {
            code = uuid().replaceAll("-", "").slice(0, 8).toUpperCase();
          } while (
            tx.codeExists
              ? await tx.codeExists(code)
              : tx.state.games.some((g) => g.code === code)
          );
          g = {
            id: uuid(),
            workspaceId: a.workspaceId,
            activityId: a.id,
            code,
            content: clone(content),
            contentRevision: 1,
            revision: 1,
            phaseRevision: 1,
            phase: "draft",
            roundIndex: -1,
            deadline: null,
            paused: false,
            pauseReason: null,
            remainingMs: null,
            driverId: null,
            driverEpoch: 0,
            driverSeenAt: null,
            projectionSeenAt: null,
            projectionLease: null,
            phaseStartedAt: tx.now,
            questionElapsedMs: 0,
            questionSegmentAt: tx.now,
            hold: false,
            interrupted: false,
            admissionOpen: content.settings.admissionOpen,
            revealed: [],
            cancelled: [],
            players: [],
            archivedAt: null,
          };
          try {
            await this.hooks.authorize(tx, actor, a.workspaceId, "animate");
            g.driverId = actor.id;
            g.driverEpoch = 1;
            g.driverSeenAt = tx.now;
          } catch (e) {
            if (!(e instanceof Error) || e.message !== "forbidden") throw e;
          }
          tx.state.games.push(g);
          result = {
            sessionId: g.id,
            snapshot: await this.organizerSnapshot(tx, g, actor),
          };
        } else if (action === "join") {
          g = game(tx, p.code);
          if (actor.kind !== "participant") fail("forbidden");
          if (g.phase === "draft" || g.archivedAt) fail("closed");
          let player = g.players.find((x) => x.actorId === actor.id);
          if (player?.excluded) fail("forbidden");
          if (!player) {
            if (
              typeof p.name !== "string" ||
              !p.name.trim() ||
              p.name.trim().length > 40
            )
              fail("invalid_name");
            const name = normalizedQuizName(p.name);
            if (!name) fail("invalid_name");
            const matches = g.players.filter(
              (x) => !x.mergedInto && normalizedQuizName(x.name) === name,
            );
            const taken = matches.find((x) => !x.excluded);
            if (taken) {
              return {
                sessionId: g.id,
                recovery: { state: "name_taken" as const, name: taken.name },
              };
            }
            if (matches.length) fail("conflict_participant_name");
            if (!quizCanJoin(g)) fail("closed");
            if (
              g.players.filter((x) => !x.excluded).length >=
              g.content.settings.capacity
            )
              fail("full");
            const avatar =
              p.avatar === undefined
                ? undefined
                : isQuizAvatar(p.avatar)
                  ? { emoji: p.avatar.emoji, color: p.avatar.color }
                  : fail("invalid_avatar");
            player = {
              id: uuid(),
              actorId: actor.id,
              name: p.name.trim(),
              ...(avatar ? { avatar } : {}),
              excluded: false,
              answers: {},
              returnCode: quizReturnCode(),
              lastSeenAt: tx.now,
            };
            g.players.push(player);
            g.revision++;
          }
          player.returnCode ??= quizReturnCode();
          player.lastSeenAt = tx.now;
          result = {
            sessionId: g.id,
            participantId: player.id,
            snapshot: quizSnapshot(g, tx.now, "participant", actor),
          };
        } else if (action === "answer") {
          if (!g) fail("not_found");
          const player = answerPlayer ?? fail("forbidden");
          if (
            g.paused ||
            g.phase !== "question" ||
            g.deadline === null ||
            tx.now >= g.deadline
          )
            fail("closed");
          const q = current(g);
          if (p.phaseRevision !== g.phaseRevision || p.questionId !== q.id)
            fail("conflict_revision");
          const old = player.answers[q.id];
          if ((old?.revision ?? 0) !== p.expectedAnswerRevision)
            fail("conflict_answer");
          const typed = quizTypedAnswerFields(q, p);
          const ids = typed ? [] : selectedChoices(q, p);
          const previous = quizAnswerChoiceIds(old);
          if (
            typed
              ? quizSameTypedAnswer(old, typed)
              : old &&
                previous.length === ids.length &&
                previous.every((id, index) => id === ids[index])
          )
            result = { sessionId: g.id, answer: clone(old!) };
          else {
            const answer = {
              questionId: q.id,
              choiceId: ids[0] ?? "",
              ...(q.selectionMode === "multiple" ? { choiceIds: ids } : {}),
              ...typed,
              revision: (old?.revision ?? 0) + 1,
              recordedAt: new Date(tx.now).toISOString(),
              elapsedMs: Math.round(
                g.questionElapsedMs + tx.now - g.questionSegmentAt,
              ),
            };
            player.answers[q.id] = answer;
            g.revision++;
            result = { sessionId: g.id, answer: clone(answer) };
          }
        } else if (
          action === "self_start" ||
          action === "self_answer" ||
          action === "self_next"
        ) {
          // Rythme libre: the participant moves through their own run.
          if (!g) fail("not_found");
          const player = answerPlayer ?? fail("forbidden");
          let answer: QuizAnswer | undefined;
          if (action === "self_start") quizSelfStart(g, player, tx.now);
          else if (action === "self_answer")
            answer = quizSelfAnswer(g, player, p, tx.now, selfTools);
          else quizSelfNext(g, player, p, tx.now);
          player.lastSeenAt = tx.now;
          result = {
            sessionId: g.id,
            ...(answer ? { answer: clone(answer) } : {}),
            snapshot: quizSnapshot(g, tx.now, "participant", actor),
          };
        } else if (action === "page_left") {
          // Launch: an assessment counts, without blocking, the times a
          // participant leaves the page while a question is open.
          if (!g) fail("not_found");
          const player = answerPlayer ?? fail("forbidden");
          if (!quizIsAssessment(g.content.settings)) fail("invalid_state");
          if (g.phase === "question" && !g.paused) {
            player.pageLeaves = Math.min(
              QUIZ_PAGE_LEAVES_MAX,
              (player.pageLeaves ?? 0) + 1,
            );
            g.revision++;
          }
          result = { sessionId: g.id };
        } else if (action === "stage_reply") {
          if (!g) fail("not_found");
          const player = answerPlayer ?? fail("forbidden");
          if (typeof p.accept !== "boolean") fail("invalid_payload");
          if (stagedPlayer(g)?.id !== player.id) fail("invalid_state");
          // Accepting answers a pending invitation; leaving is always possible.
          if (p.accept) {
            if (g.stage!.accepted) fail("invalid_state");
            g.stage!.accepted = true;
          } else g.stage = null;
          g.revision++;
          result = { sessionId: g.id };
        } else if (action === "joker") {
          if (!g) fail("not_found");
          const player = answerPlayer ?? fail("forbidden");
          if (
            g.paused ||
            g.phase !== "question" ||
            g.deadline === null ||
            tx.now >= g.deadline
          )
            fail("closed");
          const q = current(g);
          if (p.phaseRevision !== g.phaseRevision || p.questionId !== q.id)
            fail("conflict_revision");
          const kind = p.kind as QuizJokerKind;
          if (player.jokers?.[q.id]) fail("joker_used");
          if (
            !quizJokersEnabled(g).includes(kind) ||
            quizJokerUnavailable(q).includes(kind)
          )
            fail("joker_unavailable");
          if (quizJokerLedger(g, player).reserve < 1) fail("joker_empty");
          player.jokers = { ...player.jokers, [q.id]: { kind, at: tx.now } };
          g.revision++;
          // The receipt stays small: the phone reads its effect in its next snapshot.
          result = { sessionId: g.id };
        } else {
          if (!g) fail("not_found");
          if (action === "save_session") {
            if (g.phase !== "draft") fail("invalid_state");
            if (p.expectedRevision !== g.contentRevision)
              fail("conflict_revision");
            validateQuizShape(p.content);
            g.content = clone(p.content);
            g.admissionOpen = g.content.settings.admissionOpen;
            g.contentRevision++;
            g.revision++;
            result = { sessionId: g.id, revision: g.contentRevision };
          } else if (action === "configure_session") {
            if (g.phase !== "draft") fail("invalid_state");
            if (p.expectedRevision !== g.contentRevision)
              fail("conflict_revision");
            if (
              !Array.isArray(p.questions) ||
              p.questions.length !== g.content.questions.length
            )
              fail("invalid_payload");
            const byId = new Map(g.content.questions.map((q) => [q.id, q]));
            const seen = new Set<string>();
            const questions = p.questions.map((entry: unknown) => {
              if (!entry || typeof entry !== "object") fail("invalid_payload");
              const item = entry as { id: string; timing: unknown };
              const q = byId.get(item.id);
              if (!q || seen.has(item.id)) fail("invalid_payload");
              seen.add(item.id);
              return {
                ...q,
                timing: clone(
                  item.timing,
                ) as QuizContent["questions"][number]["timing"],
              };
            });
            const content = {
              ...g.content,
              title: p.title,
              description: p.description,
              settings: p.settings,
              questions,
            };
            validateQuizShape(content);
            g.content = clone(content);
            g.admissionOpen = g.content.settings.admissionOpen;
            g.contentRevision++;
            g.revision++;
            result = { sessionId: g.id, revision: g.contentRevision };
          } else if (
            action === "archive_session" ||
            action === "restore_session"
          ) {
            if (!["draft", "finished"].includes(g.phase)) fail("invalid_state");
            if (p.expectedRevision !== g.revision) fail("conflict_revision");
            g.archivedAt =
              action === "archive_session"
                ? new Date(tx.now).toISOString()
                : null;
            g.revision++;
            result = { sessionId: g.id, revision: g.revision };
          } else {
            expected(g, { ...p, __actor: actor.id }, action !== "claim_driver");
            if (action === "claim_driver") {
              if (g.driverId !== actor.id) {
                pause(
                  g,
                  Math.min(tx.now, g.deadline ?? tx.now),
                  "driver_changed",
                );
                g.driverId = actor.id;
                g.driverEpoch++;
                g.projectionLease = null;
                g.projectionSeenAt = null;
                g.revision++;
              }
              g.driverSeenAt = tx.now;
            } else if (action === "claim_projection") {
              g.projectionLease = uuid() + uuid();
              g.projectionSeenAt = null;
              g.revision++;
            } else if (action === "heartbeat") {
              g.driverSeenAt = tx.now;
            } else if (action === "set_closes_at") {
              // Rythme libre: the window end may move while the game is open.
              if (!quizSelfPaced(g) || !["draft", "lobby"].includes(g.phase))
                fail("invalid_state");
              const at =
                typeof p.closesAt === "string" ? Date.parse(p.closesAt) : NaN;
              if (!Number.isFinite(at) || at < tx.now + 60_000)
                fail("invalid_payload");
              g.content.settings.selfPace = {
                ...quizSelfSettings(g),
                closesAt: new Date(at).toISOString(),
              };
              g.contentRevision++;
              if (g.phase === "lobby") {
                g.deadline = at;
                g.phaseRevision++;
              }
              g.revision++;
            } else if (
              quizSelfPaced(g) &&
              !["open", "stop", "set_admission", "exclude"].includes(action)
            ) {
              // Nobody conducts a self-paced game.
              fail("invalid_state");
            } else if (action === "open") {
              if (g.phase !== "draft") fail("invalid_state");
              if (quizLaunchIssues(g.content).length) fail("invalid_content");
              if (quizSelfPaced(g) && quizSelfOpenIssue(g, tx.now))
                fail("invalid_content");
              await this.hooks.validateMedia(
                tx,
                actor,
                g.workspaceId,
                g.content,
              );
              g.admissionOpen = g.content.settings.admissionOpen;
              transition(g, "lobby", tx.now, null);
              // Rythme libre: the only alarm is the window end.
              if (quizSelfPaced(g)) g.deadline = quizSelfClosesAt(g);
            } else if (action === "start") {
              if (g.phase !== "lobby") fail("invalid_state");
              if (needsProjection(g) && !projectionConnected(g, tx.now))
                fail("conflict_projection");
              g.driverSeenAt = tx.now;
              transition(
                g,
                "countdown",
                tx.now,
                g.content.settings.countdownSeconds,
              );
            } else if (action === "pause") {
              if (!active(g) || g.paused) fail("invalid_state");
              pause(g, Math.min(tx.now, g.deadline ?? tx.now), "manual");
            } else if (action === "resume") {
              if (!g.paused) fail("invalid_state");
              if (needsProjection(g) && !projectionConnected(g, tx.now))
                fail("conflict_projection");
              g.driverSeenAt = tx.now;
              g.paused = false;
              g.pauseReason = null;
              g.deadline =
                g.remainingMs === null ? null : tx.now + g.remainingMs;
              g.remainingMs = null;
              g.questionSegmentAt = tx.now;
              g.phaseStartedAt = tx.now;
              if (g.deadline === tx.now) {
                // The conductor resumes an expired phase. Advance once from the
                // resume time so the next phase receives its full duration.
                advance(g, tx.now);
              } else {
                g.phaseRevision++;
                g.revision++;
              }
            } else if (action === "set_admission") {
              if (typeof p.admissionOpen !== "boolean") fail("invalid_payload");
              if (!quizCanManageAdmissions(g.phase)) fail("invalid_state");
              if (
                g.phase === "draft" &&
                g.content.settings.admissionOpen !== p.admissionOpen
              ) {
                g.content.settings.admissionOpen = p.admissionOpen;
                g.contentRevision++;
              }
              g.admissionOpen = p.admissionOpen;
              g.revision++;
            } else if (action === "exclude") {
              if (!quizCanManageAdmissions(g.phase)) fail("invalid_state");
              const player =
                g.players.find((x) => x.id === p.participantId) ??
                fail("not_found");
              player.excluded = true;
              if (g.stage?.participantId === player.id) g.stage = null;
              g.revision++;
            } else if (action === "hide_cloud_word") {
              const q = current(g);
              if (
                !["question", "reveal"].includes(g.phase) ||
                q?.questionType !== "wordcloud"
              )
                fail("invalid_state");
              if (typeof p.word !== "string" || typeof p.hidden !== "boolean")
                fail("invalid_payload");
              const key = normalizeQuizText(String(p.word));
              if (!key) fail("invalid_payload");
              const list = (g.cloudHidden ??= {})[q.id] ?? [];
              g.cloudHidden[q.id] = p.hidden
                ? [...new Set([...list, key])]
                : list.filter((k) => k !== key);
              g.revision++;
            } else if (action === "stage") {
              if (
                g.phase === "draft" ||
                g.phase === "finished" ||
                !stageAllowed(g)
              )
                fail("invalid_state");
              if (p.participantId === null) g.stage = null;
              else {
                const player =
                  g.players.find(
                    (x) =>
                      x.id === p.participantId && !x.excluded && !x.mergedInto,
                  ) ?? fail("not_found");
                if (g.stage?.participantId !== player.id)
                  g.stage = {
                    participantId: player.id,
                    // The organizer's own seat needs no consent.
                    accepted: player.actorId === actor.id,
                  };
              }
              g.revision++;
            } else if (action === "stop" && quizSelfPaced(g)) {
              if (g.phase !== "lobby") fail("invalid_state");
              quizSelfFinish(g, tx.now);
            } else if (action === "stop") {
              if (!active(g) && g.phase !== "lobby") fail("invalid_state");
              g.interrupted = true;
              g.paused = false;
              g.pauseReason = null;
              g.hold = false;
              transition(g, "results", tx.now, g.content.settings.finalSeconds);
            } else {
              if (g.paused) fail("closed");
              if (action === "next") {
                if (g.phase !== "reveal") fail("invalid_state");
                g.hold = false;
                next(g, tx.now);
              } else if (action === "close_question") {
                if (g.phase !== "question") fail("invalid_state");
                reveal(g, tx.now);
              } else if (action === "cancel_question") {
                if (!["question", "reveal"].includes(g.phase))
                  fail("invalid_state");
                if (!g.cancelled.includes(current(g).id))
                  g.cancelled.push(current(g).id);
                reveal(g, tx.now);
              } else if (action === "hold") {
                if (!["reveal", "results"].includes(g.phase))
                  fail("invalid_state");
                g.hold = true;
                g.deadline = null;
                g.phaseRevision++;
                g.revision++;
              } else if (action === "release_hold") {
                if (!["reveal", "results"].includes(g.phase) || !g.hold)
                  fail("invalid_state");
                g.hold = false;
                g.deadline =
                  g.phase === "results"
                    ? tx.now + g.content.settings.finalSeconds * 1000
                    : effectiveQuizTiming(g.content, current(g)).progression ===
                        "automatic"
                      ? tx.now +
                        effectiveQuizTiming(g.content, current(g))
                          .revealSeconds *
                          1000
                      : null;
                g.phaseRevision++;
                g.revision++;
              } else fail("invalid_action");
            }
            result = {
              sessionId: g.id,
              snapshot: await this.organizerSnapshot(tx, g, actor),
              ...(action === "claim_projection"
                ? { projectionToken: g.projectionLease! }
                : {}),
            };
          }
        }
        // Every manual phase boundary invalidates outstanding cloud alarm work.
        // Automatic transitions keep this fence; the scheduler owns their checkpoint.
        if (
          g &&
          initialPhaseRevision !== undefined &&
          g.phaseRevision !== initialPhaseRevision
        )
          g.schedulerEpoch = (g.schedulerEpoch ?? 0) + 1;
        schedulerEpoch = g?.schedulerEpoch ?? 0;
        if (action !== "heartbeat")
          tx.state.receipts[key] = { fingerprint: fp, result: clone(result) };
        return result;
      },
      quizCommandOptions(actor, action, payload, requestId),
    );
    if (
      result.sessionId &&
      this.hooks.schedule &&
      ([
        "start",
        "resume",
        "next",
        "close_question",
        "cancel_question",
        "pause",
        "hold",
        "claim_driver",
        "release_hold",
        "stop",
      ].includes(action) ||
        // Rythme libre: one alarm, at the window end.
        (["open", "set_closes_at"].includes(action) &&
          Boolean(result.snapshot?.session.selfPace)))
    ) {
      try {
        await this.hooks.schedule(result.sessionId, action, schedulerEpoch);
      } catch {
        await this.pauseSession(
          result.sessionId,
          "scheduler_unavailable",
          schedulerEpoch,
        );
        fail("service_unavailable");
      }
    }
    return result;
  }
}
