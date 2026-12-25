import { useSyncExternalStore } from "react";

/**
 * First-use guides. Each one shows once per device: finishing or skipping it
 * puts it away, and the help center or the profile brings it back.
 */
export type GuideId =
  | "organizer-space"
  | "quiz-editor"
  | "challenge-editor"
  | "quiz-console"
  | "challenge-console"
  | "quiz-player"
  | "challenge-player";

export type GuideState = "done" | "skipped";

export interface GuideStep {
  /** Value of the `data-guide` attribute of the element the step speaks of. */
  target?: string;
  title: { fr: string; en: string };
  text: { fr: string; en: string };
  /** What the step becomes in a game played remotely: other words, or "skip". */
  remote?:
    | { title: { fr: string; en: string }; text: { fr: string; en: string } }
    | "skip";
}

export interface GuideDefinition {
  id: GuideId;
  audience: "organizer" | "participant";
  name: { fr: string; en: string };
  /** Where the guide appears, written for the relaunch list. */
  where: { fr: string; en: string };
  /** Page to open after a relaunch, when there is a single one. */
  relaunchTo?: string;
  steps: GuideStep[];
}

const KEY = "joumble.guides";
const listeners = new Set<() => void>();
let cache: { raw: string | null; value: Record<string, GuideState> } = {
  raw: null,
  value: {},
};

function snapshot(): Record<string, GuideState> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache.value;
  }
  if (raw === cache.raw) return cache.value;
  let value: Record<string, GuideState> = {};
  try {
    const parsed = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object") value = parsed;
  } catch {
    value = {};
  }
  cache = { raw, value };
  return value;
}

function write(next: Record<string, GuideState>) {
  const raw = JSON.stringify(next);
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // Private browsing: the choice lasts while the page stays open.
  }
  cache = { raw, value: next };
  for (const listener of listeners) listener();
}

export function guideState(id: GuideId): GuideState | undefined {
  return snapshot()[id];
}

export function closeGuide(id: GuideId, state: GuideState) {
  write({ ...snapshot(), [id]: state });
}

export function relaunchGuide(id: GuideId) {
  const next = { ...snapshot() };
  delete next[id];
  write(next);
}

export function relaunchAllGuides(ids: GuideId[]) {
  const next = { ...snapshot() };
  for (const id of ids) delete next[id];
  write(next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener("storage", storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", storage);
  };
}

export function useGuideStates() {
  return useSyncExternalStore(subscribe, snapshot, () => cache.value);
}
