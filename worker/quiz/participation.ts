import { participantParticipationActions } from "../../shared/participation.ts";
import type { QuizAnswer, QuizQuestion, QuizRank } from "../../shared/quiz.ts";
import type {
  ParticipationAction,
  ParticipationRequestStatus,
} from "../../shared/participation.ts";
import type { QuizActor, QuizGame, QuizPlayer } from "./store.ts";

const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const connectedMs = 25_000;
const attemptWindowMs = 15 * 60_000;

export interface QuizParticipationRequest {
  id: string;
  targetId: string;
  actorId: string;
  requestedAt: number;
  status: ParticipationRequestStatus;
  decidedBy?: string;
  decidedAt?: number;
}
export interface QuizParticipationMerge {
  id: string;
  keeperId: string;
  removedId: string;
  previous: Record<string, QuizAnswer>;
  applied: Record<string, QuizAnswer>;
  rankingBefore?: QuizRank[];
  rankingBeforeUndo?: QuizRank[];
  undone?: boolean;
  undoneBy?: string;
  undoneAt?: number;
  actorId: string;
  at: number;
}

export const participantActions = participantParticipationActions;
export const mergeParticipationActions = [
  "preview_participant_merge",
  "merge_participants",
  "undo_participant_merge",
] as const;
export const participationActions: ParticipationAction[] = [
  ...participantActions,
  "resolve_participation_request",
  ...mergeParticipationActions,
];

export function normalizedQuizName(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\p{M}\s]/gu, "")
    .toLowerCase();
}

export function quizReturnCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  // All 32 values occur with the same frequency.
  return Array.from(bytes, (b) => alphabet[b & 31]).join("");
}

export function quizParticipantConnected(player: QuizPlayer, now: number) {
  return (
    player.lastSeenAt !== undefined && now - player.lastSeenAt < connectedMs
  );
}

export function quizRecoveryAttempt(player: QuizPlayer, now: number) {
  const window = player.recoveryAttempts;
  if (!window || now - window.since >= attemptWindowMs) {
    player.recoveryAttempts = { since: now, count: 1 };
    return true;
  }
  if (window.count >= 5) return false;
  window.count++;
  return true;
}

export function quizTransferParticipation(
  game: QuizGame,
  player: QuizPlayer,
  actor: QuizActor,
  now: number,
  recordedBy = actor.id,
) {
  const previous = player.actorId;
  (player.previousActors ??= []).push(previous);
  player.actorId = actor.id;
  player.lastSeenAt = now;
  player.returnCode = quizReturnCode();
  delete player.recoveryAttempts;
  for (const request of game.participationRequests ?? []) {
    if (request.targetId !== player.id || request.status !== "pending")
      continue;
    request.status = request.actorId === actor.id ? "approved" : "cancelled";
    request.decidedAt = now;
    request.decidedBy = recordedBy;
  }
  (game.participationTransfers ??= []).push({
    participantId: player.id,
    from: previous,
    to: actor.id,
    at: now,
    recordedBy,
  });
  game.revision++;
}

export function mergeQuizAnswers(
  questions: QuizQuestion[],
  keep: QuizPlayer,
  remove: QuizPlayer,
  matches: (question: QuizQuestion, answer: QuizAnswer) => boolean,
) {
  const combined = { ...keep.answers };
  for (const question of questions) {
    const old = keep.answers[question.id];
    const candidate = remove.answers[question.id];
    if (!candidate) continue;
    const candidateCorrect = matches(question, candidate);
    const oldCorrect = old && matches(question, old);
    if (
      !old ||
      (candidateCorrect && (!oldCorrect || candidate.elapsedMs < old.elapsedMs))
    ) {
      combined[question.id] = {
        ...candidate,
        revision: Math.max(old?.revision ?? 0, candidate.revision) + 1,
      };
    }
  }
  return combined;
}
