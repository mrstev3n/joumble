import type { AvatarValue } from "./avatar.ts";
export const participantParticipationActions = [
  "participant_presence",
  "recover_participation",
  "request_participation",
  "cancel_participation_request",
] as const;

export type ParticipationAction =
  | (typeof participantParticipationActions)[number]
  | "resolve_participation_request"
  | "preview_participant_merge"
  | "merge_participants"
  | "undo_participant_merge";

export type ParticipationRequestStatus =
  "pending" | "approved" | "refused" | "cancelled";

export interface ParticipationRecovery {
  state:
    "name_taken" | "invalid_code" | "rate_limited" | ParticipationRequestStatus;
  name?: string;
  requestId?: string;
}

export interface ParticipationRequestView {
  id: string;
  participantId: string;
  name: string;
  avatar?: AvatarValue;
  score: number;
  lastSeenAt: string | null;
  connected: boolean;
}

export interface ParticipationMergePreview {
  keepId: string;
  removeId: string;
  token: string;
  totalPoints?: number;
  retained: { label: string; points: number }[];
}
