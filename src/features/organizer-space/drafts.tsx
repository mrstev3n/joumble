import { useRef, useState } from "react";
import {
  deleteDraft,
  loadWorkspace,
  saveDraft,
  type ActivityDraft,
  type DraftKind,
} from "../../lib/workspace.ts";
import { refreshOrganizerData } from "./data.ts";

/**
 * The server draft of an editor, written only when the organizer asks for it:
 * a new activity kept for later, or changes to a saved one that are not ready.
 */
export function useDraftRecord<T extends object>({
  kind,
  activityId,
  initialDraftId,
}: {
  kind: DraftKind;
  activityId?: string;
  initialDraftId?: string;
}) {
  const [draftId, setDraftId] = useState(initialDraftId);
  const latest = useRef(draftId);
  latest.current = draftId;
  const save = async (title: string, payload: T) => {
    const result = await saveDraft({
      id: latest.current,
      kind,
      activityId: activityId ?? null,
      title: title.trim().slice(0, 120),
      payload,
    });
    latest.current = result.draftId;
    setDraftId(result.draftId);
    // A reload must reopen this draft, not the empty form or the template.
    if (!activityId && !location.search.includes("brouillon=" + result.draftId))
      history.replaceState(
        history.state,
        "",
        location.pathname + "?brouillon=" + result.draftId,
      );
    void refreshOrganizerData();
    return result;
  };
  /** Once the activity itself is saved, its draft has served its purpose. */
  const discard = async (id = latest.current) => {
    latest.current = undefined;
    setDraftId(undefined);
    if (id) await deleteDraft(id).catch(() => undefined);
    void refreshOrganizerData();
  };
  const use = (id: string | undefined) => {
    latest.current = id;
    setDraftId(id);
  };
  return { draftId, save, discard, setDraftId: use };
}

/** Loads a draft by id from the workspace overview. */
export async function fetchDraft<T>(id: string) {
  const workspace = await loadWorkspace();
  const draft = workspace.drafts.find((d) => d.id === id);
  if (!draft) throw new Error("not_found");
  return draft as ActivityDraft<T>;
}

/** The unsaved changes of an existing activity, if any. */
export async function fetchActivityDraft<T>(activityId: string) {
  const workspace = await loadWorkspace().catch(() => undefined);
  return workspace?.drafts.find((d) => d.activityId === activityId) as
    ActivityDraft<T> | undefined;
}
