import { api } from "./client.ts";

export type DraftKind = "challenge" | "quiz";
export interface ActivityDraft<T = Record<string, unknown>> {
  id: string;
  kind: DraftKind;
  activityId: string | null;
  title: string;
  payload: T;
  createdAt: string;
  updatedAt: string;
}
export interface OrganizerSettings {
  notifyEmail: string | null;
  notifyRequests: boolean;
  accountEmail: string | null;
}
export type JournalKind = "challenge" | "challenge-game" | "quiz" | "quiz-game";
export interface JournalEntry {
  kind: JournalKind;
  event: string;
  title: string | null;
  id: string;
  at: string;
}
export interface WorkspaceOverview {
  drafts: ActivityDraft[];
  settings: OrganizerSettings;
  journal: JournalEntry[];
}

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export const loadWorkspace = () => api<WorkspaceOverview>("/workspace");
export const saveDraft = (draft: {
  id?: string;
  kind: DraftKind;
  activityId?: string | null;
  title: string;
  payload: object;
}) =>
  api<{ draftId: string; updatedAt: string }>(
    "/workspace/save_draft",
    post(draft),
  );
export const deleteDraft = (id: string) =>
  api<{ deleted: boolean }>("/workspace/delete_draft", post({ id }));
export const deleteActivity = (activityId: string) =>
  api<{ deleted: boolean; games: number }>(
    "/workspace/delete_activity",
    post({ activityId }),
  );
export const deleteQuiz = (activityId: string) =>
  api<{ deleted: boolean; games: number }>(
    "/workspace/delete_quiz",
    post({ activityId }),
  );
export const deleteQuizGame = (sessionId: string) =>
  api<{ deleted: boolean }>("/workspace/delete_quiz_game", post({ sessionId }));
export const deleteSession = (sessionId: string) =>
  api<{ deleted: boolean }>("/workspace/delete_session", post({ sessionId }));
export const saveSettings = (settings: {
  notifyEmail: string | null;
  notifyRequests: boolean;
}) =>
  api<{ settings: OrganizerSettings }>(
    "/workspace/save_settings",
    post(settings),
  );
