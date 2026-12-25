import type { QuizMediaRef } from "./quiz.ts";
export type { QuizMediaRef } from "./quiz.ts";

/** Additive quiz workspace/media contract. Auth identities originate in the existing backend. */
export type QuizPermission = "prepare" | "animate" | "results";
export interface QuizPermissions {
  prepare: boolean;
  animate: boolean;
  results: boolean;
}
export interface QuizSpace {
  id: string;
  name: string;
  ownerId: string;
  permissions: QuizPermissions;
}
export interface QuizMember {
  userId: string;
  permissions: QuizPermissions;
  revoked: boolean;
}
export interface QuizWorkspaceListing {
  userId: string;
  workspaces: QuizSpace[];
  invitations: QuizInvitation[];
}
export interface QuizInvitation {
  id: string;
  workspaceId: string;
  userId: string;
  permissions: QuizPermissions;
  expiresAt: string;
  revoked: boolean;
  accepted: boolean;
}
export interface QuizMedia extends QuizMediaRef {
  workspaceId: string;
  name: string;
  mime: "image/png" | "image/jpeg" | "image/webp";
  byteLength: number;
  width: number;
  height: number;
  sha256: string;
}
export interface QuizConductor {
  sessionId: string;
  userId: string | null;
  epoch: number;
}
/** 2 Mio: enough for a projected image, light on the workspace quota. */
export const QUIZ_MEDIA_MAX_BYTES = 2 * 1024 * 1024;
/** What the editor aims for when it lightens an image before sending it. */
export const QUIZ_MEDIA_TARGET_BYTES = 600 * 1024;
export const QUIZ_MEDIA_SPACE_QUOTA = 50 * 1024 * 1024;
export const QUIZ_MEDIA_MAX_PIXELS = 16_000_000;
export const QUIZ_MEDIA_MAX_DIMENSION = 8192;
export interface QuizAccessMediaBackend {
  call(
    name: "joumble_quiz_access" | "joumble_quiz_media",
    args: { p_action: string; p_payload: Record<string, unknown> },
    token: string | null,
  ): Promise<unknown>;
}
