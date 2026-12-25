import { useEffect, useSyncExternalStore } from "react";
import type { ActivityConfig } from "../../../shared/contracts.ts";
import type { QuizContent } from "../../../shared/quiz.ts";
import { api } from "../../lib/client.ts";
import { duplicateQuiz } from "../quiz-editor/model.ts";
import type { TemplateMotif, TemplateTheme } from "./template-types.ts";

/** A library image of one of the organizer's spaces, used as a cover. */
export interface TemplateCoverImage {
  workspaceId: string;
  id: string;
  version: number;
}
/** What an editor loads from a template: the activity as it was saved. */
export type SavedTemplatePayload =
  | { title: string; description: string; config: ActivityConfig }
  | { workspaceId: string; content: QuizContent };
/** A template an organizer made from one of their activities. */
export interface SavedTemplate {
  id: string;
  kind: "challenge" | "quiz";
  title: string;
  summary: string;
  theme: TemplateTheme;
  motif: TemplateMotif;
  cover: TemplateCoverImage | null;
  /** The first two questions or challenges, for the card. */
  preview: string[];
  itemCount: number;
  visual: boolean;
  createdAt: string;
  updatedAt: string;
}
export type SavedTemplateWithPayload = SavedTemplate & {
  payload: SavedTemplatePayload;
};
export interface TemplateDraft {
  id?: string;
  kind: "challenge" | "quiz";
  title: string;
  summary: string;
  theme: TemplateTheme;
  motif: TemplateMotif;
  cover: TemplateCoverImage | null;
  payload: SavedTemplatePayload;
}

/** Saved templates open in the editors through `?modele=perso:<id>`. */
export const SAVED_PREFIX = "perso:";
export const savedTemplateUrl = (tpl: Pick<SavedTemplate, "id" | "kind">) =>
  (tpl.kind === "quiz" ? "/app/quiz/new" : "/app/new") +
  "?modele=" +
  SAVED_PREFIX +
  tpl.id;

interface State {
  items?: SavedTemplate[];
  failed: boolean;
}
let state: State = { failed: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
};
let inflight: Promise<void> | undefined;

export function refreshSavedTemplates() {
  inflight ??= api<{ templates: SavedTemplate[] }>("/templates")
    .then((value) => set({ items: value.templates, failed: false }))
    .catch(() => set({ failed: true }))
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}
if (typeof window !== "undefined")
  window.addEventListener("joumble:signed-out", () =>
    set({ items: undefined, failed: false }),
  );

export function useSavedTemplates() {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    void refreshSavedTemplates();
  }, []);
  return value;
}

/** The questions or challenges of a saved activity, in order. */
function items(payload: SavedTemplatePayload) {
  return "config" in payload
    ? payload.config.tasks.map((task) => task.title)
    : payload.content.questions.map((q) => q.text || q.internalTitle);
}
function visual(payload: SavedTemplatePayload) {
  return "config" in payload
    ? payload.config.tasks.some((task) => task.proof === "photo")
    : payload.content.questions.some(
        (q) =>
          q.media.length > 0 || q.choices.some((choice) => choice.media.length),
      );
}

export async function saveTemplate(draft: TemplateDraft) {
  const list = items(draft.payload);
  const saved = await api<SavedTemplate>("/templates/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...draft,
      title: draft.title.trim().slice(0, 120),
      summary: draft.summary.trim().slice(0, 300),
      preview: list.slice(0, 2).map((line) => line.slice(0, 200)),
      itemCount: Math.min(list.length, 500),
      visual: visual(draft.payload),
    }),
  });
  const others = (state.items ?? []).filter((t) => t.id !== saved.id);
  set({ items: [saved, ...others] });
  return saved;
}

export async function deleteTemplate(id: string) {
  await api("/templates/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  set({ items: state.items?.filter((t) => t.id !== id) });
}

export const getTemplate = (id: string) =>
  api<SavedTemplateWithPayload>("/templates/" + encodeURIComponent(id));

/**
 * The new activity a saved template opens: a copy with fresh identifiers,
 * named after the template.
 */
export async function activityFromSaved(param: string) {
  if (!param.startsWith(SAVED_PREFIX)) return undefined;
  const tpl = await getTemplate(param.slice(SAVED_PREFIX.length));
  const payload = tpl.payload;
  if ("config" in payload)
    return {
      kind: "challenge" as const,
      title: tpl.title,
      description: payload.description,
      config: {
        ...payload.config,
        tasks: payload.config.tasks.map((task) => ({
          ...task,
          id: crypto.randomUUID(),
        })),
      },
    };
  return {
    kind: "quiz" as const,
    workspaceId: payload.workspaceId,
    content: { ...duplicateQuiz(payload.content), title: tpl.title },
  };
}
