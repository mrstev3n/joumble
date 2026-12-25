import type {
  ParticipationAction,
  ParticipationRecovery,
  ParticipationRequestView,
  ParticipationMergePreview,
} from "./participation.ts";
import type { QuizCloudShape } from "./quiz-question-types.ts";
/** Additive quiz v1 contract. Never feed private QuizQuestion into public views. */
export const QUIZ_MODE = "synchronized-quiz" as const;
export type QuizProgression = "manual" | "automatic";
export type QuizPhase =
  | "draft"
  | "lobby"
  | "countdown"
  | "question"
  | "reveal"
  | "intermission"
  | "results"
  | "finished";
export function quizCanManageAdmissions(phase: QuizPhase) {
  return phase !== "results" && phase !== "finished";
}
export function quizCanJoin(
  session: Pick<QuizSessionView, "phase" | "admissionOpen">,
) {
  return (
    session.phase !== "draft" &&
    quizCanManageAdmissions(session.phase) &&
    session.admissionOpen
  );
}
export function quizAdmissionStatus(
  snapshot: Pick<QuizSnapshot, "session" | "participantCount">,
) {
  if (!quizCanJoin(snapshot.session)) return "closed";
  return snapshot.participantCount >= snapshot.session.capacity
    ? "full"
    : "open";
}
export interface QuizMediaRef {
  id: string;
  version: number;
  alt: string;
  fit?: "contain" | "cover";
  /** Source shown under the image: author, site and licence of a found image. */
  credit?: string;
}
export const QUIZ_CREDIT_MAX = 300;
export interface QuizChoice {
  id: string;
  text: string;
  media: QuizMediaRef[];
  explanation: string;
  explanationMedia: QuizMediaRef[];
  /**
   * Question types: the right-hand side of a pair to match. Its own id keeps
   * the answer key out of what the phones receive.
   */
  pair?: { id: string; text: string };
}
export interface QuizTiming {
  answerSeconds: number;
  revealSeconds: number;
  intermissionSeconds: number;
  progression: QuizProgression;
}
export type QuizSelectionMode = "single" | "multiple";
/**
 * A true or false question keeps its two answers; a poll asks for an opinion,
 * has no correct answer, earns no points and leaves joker streaks untouched.
 * Absent: an ordinary question with correct answers.
 *
 * Question types (see `quiz-question-types.ts`): "order" puts the choices back
 * in their written order, "match" links each choice to its `pair`, "short"
 * takes a typed answer checked against `acceptedAnswers`, "wordcloud" gathers
 * typed words with no correct answer.
 */
export type QuizQuestionType =
  "truefalse" | "poll" | "order" | "match" | "short" | "wordcloud";
export const quizQuestionTypes: readonly QuizQuestionType[] = [
  "truefalse",
  "poll",
  "order",
  "match",
  "short",
  "wordcloud",
];
export const quizIsPoll = (q: { questionType?: QuizQuestionType }) =>
  q.questionType === "poll";
export type QuizMediaMode = "text" | "images";
/**
 * How the room sees the question image while the question is open: at once,
 * not before the reveal, opened tile by tile, or sharpening from a blur. The
 * image is always shown whole with the reveal.
 */
export type QuizImageDisplay = "visible" | "hidden" | "tiles" | "blur";
/** Side of the tile grid: 3 × 3 or 5 × 5. */
export type QuizImageTiles = 3 | 5;
/**
 * Jokers a participant earns with a streak and plays on their own phone:
 * the question's written hint, half the wrong choices removed, or a three
 * second look at an image the room does not see yet.
 */
export type QuizJokerKind = "hint" | "fifty" | "peek";
export const quizJokerKinds: readonly QuizJokerKind[] = [
  "hint",
  "fifty",
  "peek",
];
/** Correct answers in a row that earn a joker, and the most kept in reserve. */
export const QUIZ_JOKER_STREAK = 3;
export const QUIZ_JOKER_RESERVE = 3;
/** How long the peek shows the image on the phone. */
export const QUIZ_PEEK_MS = 3000;
export const QUIZ_HINT_MAX = 200;
/** A question is worth 1 to QUIZ_POINTS_MAX points; absent means 1. */
export const QUIZ_POINTS_MAX = 10;
export function quizQuestionPoints(question: Pick<QuizQuestion, "points">) {
  return question.points ?? 1;
}

export interface QuizQuestion {
  questionType?: QuizQuestionType;
  selectionMode?: QuizSelectionMode;
  mediaMode?: QuizMediaMode;
  /**
   * What the editor offers for the question itself and for its answers, apart.
   * Absent: the question follows `mediaMode`, the answers show images only
   * when one of them has some. Any image still needs `mediaMode: "images"`.
   */
  questionMedia?: QuizMediaMode;
  choiceMedia?: QuizMediaMode;
  /** Absent means "visible". */
  imageDisplay?: QuizImageDisplay;
  /** Only read with `imageDisplay: "tiles"`; absent means 3. */
  imageTiles?: QuizImageTiles;
  /** Shown only to a participant who plays the hint joker. */
  hint?: string;
  /** Points for a correct answer, 1 to QUIZ_POINTS_MAX; absent means 1. */
  points?: number;
  id: string;
  internalTitle: string;
  text: string;
  media: QuizMediaRef[];
  choices: QuizChoice[];
  correctChoiceId: string | null;
  correctChoiceIds?: string[];
  /** Question types: the spellings a short answer accepts. */
  acceptedAnswers?: string[];
  /** Word cloud: the silhouette the words fill; absent means "cloud". */
  cloudShape?: QuizCloudShape;
  /** Word cloud: an image whose opaque part the words fill, over the shape. */
  cloudMask?: QuizMediaRef;
  explanation: string;
  explanationMedia: QuizMediaRef[];
  timing: Partial<QuizTiming>;
}
export interface QuizSettings extends QuizTiming {
  countdownSeconds: number;
  finalSeconds: number;
  capacity: number;
  admissionOpen: boolean;
  leaderboardSize: number;
  showInterimLeaderboard?: boolean;
  /** Jokers offered in this activity; absent or empty turns them off. */
  jokers?: QuizJokerKind[];
  /**
   * A practice game: the player on stage shows their choice live. Scores
   * still count, and the game is marked as practice.
   */
  practice?: boolean;
  /** Music the room screen plays in the waiting room; absent plays none. */
  lobbyMusic?: QuizLobbyMusic;
  /** Background music on the room screen during the game. */
  gameMusic?: boolean;
  /**
   * Seconds each page of a long correction stays on the room screen before
   * the next one; absent means QUIZ_PAGE_SECONDS_DEFAULT.
   */
  pageSeconds?: number;
  /**
   * What the organizer advises for sound on the players' phones, repeated in
   * the window that asks each phone. Absent gives no advice.
   */
  soundAdvice?: QuizSoundAdvice;
  /** Rythme libre: absent or "synchronized" keeps the conducted game. */
  pace?: QuizPace;
  /** Rythme libre settings, read only with `pace: "self"`. */
  selfPace?: QuizSelfPace;
  /** How the game is played; see the "Launch" block below. Absent: in the room. */
  delivery?: QuizDelivery;
  /** An assessment game; see the "Launch" block below. */
  assessment?: boolean;
}
export const quizSoundAdvices = ["on", "off"] as const;
export type QuizSoundAdvice = (typeof quizSoundAdvices)[number];
export const quizLobbyMusics = ["marimba", "guitar", "cana"] as const;
export type QuizLobbyMusic = (typeof quizLobbyMusics)[number];
export interface QuizContent {
  mode: typeof QUIZ_MODE;
  version: 1;
  title: string;
  description: string;
  settings: QuizSettings;
  questions: QuizQuestion[];
}
/**
 * Live activities: a word cloud or a poll on its own, built on the quiz engine
 * and stored in the same activity rows. One question, no score, no ranking.
 * They keep the quiz envelope (settings, a list of questions) so the engine's
 * question rules serve them; `quizIsLive` tells them apart from a quiz, and
 * every reading that expects a quiz must check it first.
 */
export const QUIZ_WORDCLOUD_MODE = "live-wordcloud" as const;
export const QUIZ_POLL_MODE = "live-poll" as const;
export type QuizLiveMode = typeof QUIZ_WORDCLOUD_MODE | typeof QUIZ_POLL_MODE;
export const quizLiveModes: readonly QuizLiveMode[] = [
  QUIZ_WORDCLOUD_MODE,
  QUIZ_POLL_MODE,
];
/** Words each participant may send to a cloud. */
export const QUIZ_CLOUD_WORDS_MIN = 1;
export const QUIZ_CLOUD_WORDS_MAX = 5;
export const QUIZ_CLOUD_WORDS_DEFAULT = 3;
/** A collection time, when there is one, in seconds. */
export const QUIZ_LIVE_SECONDS_MIN = 10;
export const QUIZ_LIVE_SECONDS_MAX = 3600;
/** Answers of a live poll. */
export const QUIZ_LIVE_POLL_MIN = 2;
export const QUIZ_LIVE_POLL_MAX = 6;
export interface QuizCloudSettings {
  wordsPerParticipant: number;
  /** Null: the collection stays open until the organizer closes it. */
  durationSeconds: number | null;
}
export interface QuizLivePollSettings {
  /** "live": the room sees the votes come in; "close": only once closed. */
  votes: "live" | "close";
}
export interface QuizLiveContent {
  mode: QuizLiveMode;
  version: 1;
  title: string;
  description: string;
  /** The quiz settings the engine reads; only admission and capacity matter. */
  settings: QuizSettings;
  /** Exactly one question: a "wordcloud" or a "poll". */
  questions: QuizQuestion[];
  /** Word cloud only. */
  cloud?: QuizCloudSettings;
  /** Poll only. */
  poll?: QuizLivePollSettings;
}
export type QuizActivityContent = QuizContent | QuizLiveContent;
export function quizIsLive(content: {
  mode: string;
}): content is QuizLiveContent {
  return quizLiveModes.includes(content.mode as QuizLiveMode);
}
export function quizIsQuiz(
  content: QuizActivityContent,
): content is QuizContent {
  return content.mode === QUIZ_MODE;
}
/**
 * What a live activity still lacks before a game could open: the question,
 * and for a poll the text of every answer. Drafts save without it.
 */
export function quizLiveIssues(
  content: QuizLiveContent,
): QuizValidationIssue[] {
  const issues: QuizValidationIssue[] = [];
  if (!content.title.trim()) issues.push({ path: "title", code: "required" });
  const q = content.questions[0];
  if (!q) return [...issues, { path: "questions", code: "required" }];
  if (!q.text.trim() && !q.media.length)
    issues.push({ path: "questions.0.text", code: "required" });
  if (content.mode === QUIZ_POLL_MODE) {
    if (q.choices.length < QUIZ_LIVE_POLL_MIN)
      issues.push({ path: "questions.0.choices", code: "minimum_choices" });
    q.choices.forEach((c, j) => {
      if (!c.text.trim())
        issues.push({ path: `questions.0.choices.${j}`, code: "required" });
    });
  }
  return issues;
}
export interface QuizActivity {
  id: string;
  workspaceId: string;
  revision: number;
  content: QuizActivityContent;
  updatedAt: string;
  archivedAt: string | null;
}
export interface QuizValidationIssue {
  path: string;
  code: string;
}
export interface QuizEstimate {
  untilResultsSeconds: number;
  totalSeconds: number;
  manualStops: number;
}
export interface QuizPublicChoice {
  id: string;
  text: string;
  media: QuizMediaRef[];
}
export interface QuizPublicQuestion {
  questionType?: QuizQuestionType;
  selectionMode?: QuizSelectionMode;
  /** Present only when the question is worth more than 1 point. */
  points?: number;
  id: string;
  text: string;
  /**
   * Empty while the question is open when the image is hidden, and for a
   * participant whenever the image is not simply visible: the image cannot be
   * fetched before its time.
   */
  media: QuizMediaRef[];
  choices: QuizPublicChoice[];
  /** Absent when the image is simply visible or there is none. */
  imageDisplay?: Exclude<QuizImageDisplay, "visible">;
  /** The grid and the order its tiles open in, the same on every screen. */
  imageTiles?: { size: QuizImageTiles; order: number[] };
  /**
   * Question types: a matching's right-hand side, shuffled the same way on
   * every screen. For an ordering, `choices` itself comes shuffled.
   */
  pairs?: { id: string; text: string }[];
}
export interface QuizCorrection {
  correctChoiceId: string | null;
  correctChoiceIds?: string[];
  explanation: string;
  explanationMedia: QuizMediaRef[];
  choices: {
    id: string;
    explanation: string;
    explanationMedia: QuizMediaRef[];
  }[];
  cancelled: boolean;
  /** For a poll: how many participants chose each answer, by choice id. */
  counts?: Record<string, number>;
  /** Question types: the right order, item ids or pair ids by position. */
  correctOrder?: string[];
  /** Question types: participants who placed each position right. */
  placedCounts?: number[];
  /** Question types: the spellings a short answer accepted. */
  acceptedAnswers?: string[];
  /** Question types: participants whose short answer was accepted. */
  acceptedCount?: number;
  /** Question types: the word cloud, most frequent first. */
  words?: { text: string; count: number }[];
  /** Word cloud: the silhouette, absent for the default cloud. */
  cloudShape?: QuizCloudShape;
  cloudMask?: QuizMediaRef;
}
export interface QuizAnswer {
  questionId: string;
  /** Single response; for a multi-select receipt this is the first choice, or "" when cleared. */
  choiceId: string;
  choiceIds?: string[];
  /** Question types: the ids an ordering or a matching lines up. */
  order?: string[];
  /** Question types: a short answer or a word cloud entry. */
  text?: string;
  revision: number;
  recordedAt: string;
  elapsedMs: number;
}
/** Legacy questions and corrections carry only their singular key. */
export function quizCorrectChoiceIds(
  question: Pick<QuizQuestion, "correctChoiceId" | "correctChoiceIds">,
): string[] {
  return (
    question.correctChoiceIds ??
    (question.correctChoiceId ? [question.correctChoiceId] : [])
  );
}

/** Launch rule for multiple-answer questions. Drafts may have an incomplete key. */
export function multipleChoiceKeyIssue(q: QuizQuestion) {
  const correct = new Set(quizCorrectChoiceIds(q));
  if (
    correct.size < 2 ||
    [...correct].some((id) => !q.choices.some((c) => c.id === id))
  )
    return "minimum_correct_choices";
  if (q.choices.every((choice) => correct.has(choice.id)))
    return "missing_incorrect_choice";
  return undefined;
}

export function quizAnswerChoiceIds(
  answer: QuizAnswer | null | undefined,
): string[] {
  return answer?.choiceIds ?? (answer?.choiceId ? [answer.choiceId] : []);
}

export {
  avatarEmojis as quizAvatarEmojis,
  avatarColors as quizAvatarColors,
  isAvatar as isQuizAvatar,
} from "./avatar.ts";
export type { AvatarValue as QuizAvatarValue } from "./avatar.ts";
import type { AvatarValue as QuizAvatarValue } from "./avatar.ts";

export interface QuizRank {
  id: string;
  name: string;
  avatar?: QuizAvatarValue;
  score: number;
  correctElapsedMs: number;
  rank: number;
}
export interface QuizSessionView {
  id: string;
  /** Present from the workspace release onwards. */
  activityId?: string;
  code: string;
  title: string;
  phaseStartedAt?: string;
  mode: typeof QUIZ_MODE;
  version: 1;
  phase: QuizPhase;
  phaseRevision: number;
  revision: number;
  contentRevision: number;
  roundIndex: number;
  currentQuestionId: string | null;
  questionCount: number;
  deadline: string | null;
  paused: boolean;
  pauseReason: string | null;
  remainingMs: number | null;
  driverId: string | null;
  driverEpoch: number;
  capacity: number;
  admissionOpen: boolean;
  interrupted: boolean;
  effectiveTiming: QuizTiming | null;
  hold: boolean;
  archivedAt: string | null;
  leaderboardVisible?: boolean;
  /** Present and true for a practice game. */
  practice?: boolean;
  /** Present when the room screen plays music in the waiting room. */
  lobbyMusic?: QuizLobbyMusic;
  /** Present and true when the room screen plays music during the game. */
  gameMusic?: boolean;
  /** Present when the organizer set how long each correction page stays. */
  pageSeconds?: number;
  /** Present when the organizer advises turning sound on or off on phones. */
  soundAdvice?: QuizSoundAdvice;
  /** Rythme libre: present for a self-paced game only. */
  selfPace?: QuizSelfPace;
  /** Present when the game is played remotely; see the "Launch" block. */
  delivery?: "remote";
  /** Present and true for an assessment; see the "Launch" block. */
  assessment?: boolean;
}
/** A participant's own jokers, never sent to anyone else. */
export interface QuizJokerState {
  enabled: QuizJokerKind[];
  /** Jokers left, after any played on the current question. */
  reserve: number;
  /** Correct answers in a row so far. */
  streak: number;
  /** Kinds that cannot work on the current question. */
  unavailable: QuizJokerKind[];
  /** The joker played on the current question, and its effect. */
  played: QuizJokerKind | null;
  hint?: string;
  removedChoiceIds?: string[];
  peek?: { media: QuizMediaRef[]; playedAt: string };
}
/**
 * The player on stage, redrawn by the room screen from what the server knows.
 * Their choice stays hidden while the question is open, unless the game is a
 * practice game.
 */
export interface QuizStageView {
  participant: { id: string; name: string; avatar?: QuizAvatarValue };
  /** The console sees a pending invitation; the room only an accepted one. */
  status: "pending" | "accepted";
  practice: boolean;
  answered: boolean;
  /** Null while the choice is hidden from the room. */
  choiceIds: string[] | null;
  /** Known with the reveal only. */
  correct: boolean | null;
  /** Points of the current question, with the reveal of a scored game. */
  points: number | null;
  joker: QuizJokerKind | null;
  /** Present when the activity has jokers. */
  streak: number | null;
  score: number;
  rank: number | null;
}
export interface QuizSnapshot {
  serverNow: string;
  role: "organizer" | "participant" | "projection";
  session: QuizSessionView;
  question: QuizPublicQuestion | null;
  correction: QuizCorrection | null;
  responseCount: number;
  /** Jokers played on the current question, never by whom. */
  jokersPlayed?: number;
  /** For the room screen and the console only. */
  stage?: QuizStageView;
  participantCount: number;
  leaderboard: QuizRank[];
  participant?: {
    id: string;
    name: string;
    avatar?: QuizAvatarValue;
    answer: QuizAnswer | null;
    excluded: boolean;
    result?: QuizRank | null;
    returnCode?: string;
    jokers?: QuizJokerState;
    /** Set while the organizer invites this participant on stage, or once they accepted. */
    stage?: "pending" | "accepted";
    /** Rythme libre: where this participant stands in their own run. */
    self?: QuizSelfProgress;
  };
  /** Rythme libre: how many have started and finished, for the room screen. */
  selfCounts?: { started: number; finished: number };
  control?: {
    participants: {
      id: string;
      name: string;
      avatar?: QuizAvatarValue;
      excluded: boolean;
      lastSeenAt?: string | null;
      connected?: boolean;
    }[];
    participationRequests?: ParticipationRequestView[];
    latestMergeId?: string | null;
    canMergeParticipants?: boolean;
    canDrive: boolean;
    projectionConnected?: boolean;
    canClaimDriver?: boolean;
    canViewResults?: boolean;
    /** Rythme libre: each participant's progress, by participant id. */
    selfProgress?: QuizSelfProgressRow[];
    /** Word cloud of the current question, hidden words included. */
    cloud?: { key: string; text: string; count: number; hidden: boolean }[];
    timing: { settings: QuizSettings; overrides: Partial<QuizTiming> };
  };
}
export interface QuizListing {
  nextCursor?: string;
  activitySummaries?: QuizActivitySummary[];
  activities: QuizActivity[];
  sessions: QuizSessionView[];
}
export interface QuizExpected {
  sessionId: string;
  phaseRevision: number;
  driverEpoch: number;
  questionId: string | null;
}
export interface QuizJokerInput {
  sessionId: string;
  questionId: string;
  phaseRevision: number;
  kind: QuizJokerKind;
}
export type QuizAnswerInput = (
  | { choiceId: string; choiceIds?: never }
  | { choiceIds: string[]; choiceId?: never }
  | { order: string[]; choiceId?: never; choiceIds?: never }
  | { text: string; choiceId?: never; choiceIds?: never }
) & {
  sessionId: string;
  questionId: string;
  phaseRevision: number;
  expectedAnswerRevision: number;
};
export type QuizControlAction =
  | "open"
  | "start"
  | "next"
  | "pause"
  | "resume"
  | "hold"
  | "release_hold"
  | "close_question"
  | "cancel_question"
  | "stop"
  | "set_admission"
  | "exclude"
  | "stage"
  | "claim_driver"
  | "heartbeat"
  | "claim_projection"
  | "set_closes_at"
  | "hide_cloud_word";
export type QuizCommand =
  | "save_activity"
  | "create_session"
  | "save_session"
  | "configure_session"
  | "join"
  | "answer"
  | "joker"
  | "stage_reply"
  | QuizSelfCommand
  | "page_left"
  | "archive_activity"
  | "restore_activity"
  | "archive_session"
  | "restore_session"
  | QuizControlAction
  | ParticipationAction;
export interface QuizCommandResult {
  activityId?: string;
  sessionId?: string;
  participantId?: string;
  revision?: number;
  answer?: QuizAnswer;
  projectionToken?: string;
  recovery?: ParticipationRecovery;
  mergePreview?: ParticipationMergePreview;
  snapshot?: QuizSnapshot;
}
export const defaultQuizSettings: QuizSettings = {
  answerSeconds: 20,
  revealSeconds: 8,
  intermissionSeconds: 4,
  progression: "manual",
  countdownSeconds: 3,
  finalSeconds: 20,
  capacity: 100,
  admissionOpen: true,
  leaderboardSize: 10,
  showInterimLeaderboard: true,
};
export function effectiveQuizTiming(
  content: { settings: QuizTiming },
  question: { timing: Partial<QuizTiming> },
): QuizTiming {
  return {
    answerSeconds:
      question.timing.answerSeconds ?? content.settings.answerSeconds,
    revealSeconds:
      question.timing.revealSeconds ?? content.settings.revealSeconds,
    intermissionSeconds:
      question.timing.intermissionSeconds ??
      content.settings.intermissionSeconds,
    progression: question.timing.progression ?? content.settings.progression,
  };
}
export function estimateQuizDuration(content: {
  settings: QuizSettings;
  questions: { timing: Partial<QuizTiming> }[];
}): QuizEstimate {
  const t = content.questions.map((q) => effectiveQuizTiming(content, q));
  const untilResultsSeconds =
    content.settings.countdownSeconds +
    t.reduce(
      (n, q, i) =>
        n +
        q.answerSeconds +
        q.revealSeconds +
        (i < t.length - 1 ? q.intermissionSeconds : 0),
      0,
    );
  return {
    untilResultsSeconds,
    totalSeconds: untilResultsSeconds + content.settings.finalSeconds,
    manualStops: t.filter((q) => q.progression === "manual").length,
  };
}

/** Animation catalogue: no question, choice, answer key or correction content. */
export interface QuizActivitySummary {
  id: string;
  workspaceId: string;
  revision: number;
  title: string;
  description: string;
  questionCount: number;
  ready: boolean;
  /** Present for a word cloud or a poll; absent for a quiz. */
  mode?: QuizLiveMode;
  archivedAt: string | null;
  /** Last change to the quiz, for the organizer's lists. */
  updatedAt?: string;
}
/** Private draft setup for animation, deliberately omitting choices/corrections. */
export interface QuizSessionSetup {
  sessionId: string;
  workspaceId: string;
  revision: number;
  title: string;
  description: string;
  settings: QuizSettings;
  questions: { id: string; text: string; timing: Partial<QuizTiming> }[];
}
export interface QuizConfigureSessionInput {
  sessionId: string;
  expectedRevision: number;
  title: string;
  description: string;
  settings: QuizSettings;
  questions: { id: string; timing: Partial<QuizTiming> }[];
}

export interface QuizDetailedResults {
  serverNow: string;
  session: {
    id: string;
    title: string;
    phase: QuizPhase;
    interrupted: boolean;
    contentRevision: number;
  };
  rounds: {
    questionId: string;
    number: number;
    text: string;
    cancelled: boolean;
  }[];
  participants: {
    id: string;
    name: string;
    avatar?: QuizAvatarValue;
    excluded: boolean;
    score: number;
    correctElapsedMs: number;
    rank: number | null;
    /** Longest run of correct answers, when the activity has jokers. */
    bestStreak?: number;
    answers: {
      questionId: string;
      choiceId: string | null;
      choiceIds?: string[];
      choiceText: string | null;
      choiceLabel?: string | null;
      /** "partial": some items of an ordering or a matching were right. */
      status:
        | "correct"
        | "partial"
        | "incorrect"
        | "unanswered"
        | "cancelled"
        | "poll";
      score: number;
      elapsedMs: number | null;
      recordedAt: string | null;
      revision: number;
      joker?: QuizJokerKind;
    }[];
    /** Times the participant left the page during an assessment question. */
    pageLeaves?: number;
  }[];
}

/* ------------------------------------------------------------------------ *
 * Rythme libre: each participant runs through the questions alone, within a
 * window the organizer sets. The game itself only goes draft, lobby (shown as
 * open), finished; question and correction become personal.
 * ------------------------------------------------------------------------ */
export type QuizPace = "synchronized" | "self";
/** When a participant sees the correction: after each answer, at the end of their run, or once the game closes. */
export type QuizSelfCorrection = "each" | "end" | "closed";
export interface QuizSelfPace {
  /** End of the window, ISO. Required to open the game; may move while open. */
  closesAt?: string;
  /** "question": each question keeps its own answer time; "none": no clock. */
  timer: "question" | "none";
  correction: QuizSelfCorrection;
}
export const defaultQuizSelfPace: QuizSelfPace = {
  timer: "question",
  correction: "each",
};
/** Network allowance after a personal question deadline. */
export const QUIZ_SELF_GRACE_MS = 1000;
export const quizIsSelfPaced = (settings: Pick<QuizSettings, "pace">) =>
  settings.pace === "self";
export type QuizSelfCommand = "self_start" | "self_answer" | "self_next";
export type QuizSelfStatus = "intro" | "question" | "feedback" | "done";
/** One answered question in a participant's recap, shown once the correction is allowed. */
export interface QuizSelfReviewItem {
  number: number;
  question: QuizPublicQuestion;
  answer: QuizAnswer | null;
  /** "partial": some items of an ordering or a matching were right. */
  status: "correct" | "partial" | "incorrect" | "unanswered" | "poll";
  points: number;
  correction: QuizCorrection;
}
export interface QuizSelfProgress {
  status: QuizSelfStatus;
  /** Zero-based question in progress; equals `total` once done. */
  index: number;
  total: number;
  answered: number;
  /** Personal deadline of the current question, with a clock only. */
  questionDeadline: string | null;
  /** True when the clock ran out before an answer. */
  expired: boolean;
  /** Own score, once the participant has finished or the game is closed. */
  score?: number;
  maxScore?: number;
  /** Rank, once the game is closed. */
  rank?: number | null;
  /** Questions with their correction, when the correction setting allows it. */
  review?: QuizSelfReviewItem[];
}
export interface QuizSelfProgressRow {
  participantId: string;
  status: "waiting" | "playing" | "done";
  index: number;
  total: number;
  score: number;
  startedAt: string | null;
  finishedAt: string | null;
}
export interface QuizSelfAnswerInput {
  sessionId: string;
  questionId: string;
  choiceId?: string;
  choiceIds?: string[];
}

// ---------------------------------------------------------------------------
// Launch: one activity, several ways to play it. Chosen on the prepared game,
// frozen when the lobby opens.
// ---------------------------------------------------------------------------

/**
 * In the room, the projected room screen carries the image, the sounds and
 * the shared leaderboard. Remotely, each participant plays on their own
 * screen while the organizer still drives the game live: no room screen is
 * required, and the phone shows what the room screen would.
 */
export type QuizDelivery = "room" | "remote";
export const quizDeliveries: readonly QuizDelivery[] = ["room", "remote"];
export function quizIsRemote(settings: Pick<QuizSettings, "delivery">) {
  return settings.delivery === "remote";
}
/**
 * An assessment: no correction, no leaderboard and no score before the
 * results, no joker and no player on stage. A browser cannot stop a
 * participant from switching tabs; leaving the page is only counted.
 */
export function quizIsAssessment(settings: Pick<QuizSettings, "assessment">) {
  return settings.assessment === true;
}
/** Leaves counted per participant, beyond which they are no longer recorded. */
export const QUIZ_PAGE_LEAVES_MAX = 99;
/** Settings a launch choice changes, applied on top of the prepared game. */
export function quizLaunchSettings(
  settings: QuizSettings,
  launch: { delivery: QuizDelivery; assessment: boolean },
): QuizSettings {
  const next: QuizSettings = { ...settings };
  delete next.delivery;
  delete next.assessment;
  if (launch.delivery === "remote") next.delivery = "remote";
  if (launch.assessment) next.assessment = true;
  return next;
}

/** How long a page of the room screen stays up before the next one. */
export const QUIZ_PAGE_SECONDS_DEFAULT = 4;
export const QUIZ_PAGE_SECONDS_MIN = 2;
export const QUIZ_PAGE_SECONDS_MAX = 15;
