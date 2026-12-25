import { useEffect, useSyncExternalStore } from "react";
import { api } from "../../lib/client.ts";

export type NoticeKind =
  "account" | "invite" | "member" | "review" | "proofs" | "finished";
/** One notification, computed by the server from the current state. */
export interface Notice {
  key: string;
  kind: NoticeKind;
  /** Someone waits for an answer: an account request or an invitation. */
  request?: boolean;
  title: string;
  detail?: string;
  code?: string;
  id?: string;
  game?: "challenge" | "quiz";
  count?: number;
  at: string;
  read: boolean;
}

interface State {
  items?: Notice[];
  failed: boolean;
}
let state: State = { failed: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
};
let loadedAt = 0;
let inflight: Promise<void> | undefined;

/** Reads the notifications again, at most once a minute unless forced. */
export function refreshNotifications(force = false) {
  if (inflight) return inflight;
  if (!force && Date.now() - loadedAt < 60000) return Promise.resolve();
  inflight = api<{ items: Notice[] }>("/notifications")
    .then((value) => {
      loadedAt = Date.now();
      set({ items: value.items, failed: false });
    })
    .catch(() => set({ failed: true }))
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}

function send(action: "read" | "read_all", body: object, keys: string[]) {
  const before = state.items;
  // Shown read at once; restored if the server refuses.
  set({
    items: before?.map((n) =>
      keys.includes(n.key) ? { ...n, read: true } : n,
    ),
  });
  return api("/notifications/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => set({ items: before }));
}
export const markRead = (key: string) =>
  state.items?.some((n) => n.key === key && !n.read)
    ? send("read", { keys: [key] }, [key])
    : Promise.resolve();
export const markAllRead = () =>
  send(
    "read_all",
    {},
    (state.items ?? []).map((n) => n.key),
  );

if (typeof window !== "undefined") {
  window.addEventListener("joumble:signed-out", () => {
    loadedAt = 0;
    set({ items: undefined, failed: false });
  });
  // Coming back to the tab is when something new is likely.
  window.addEventListener("focus", () => {
    if (listeners.size) void refreshNotifications();
  });
}

export function useNotifications() {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    void refreshNotifications();
  }, []);
  return value;
}

export const noticeUrl = (n: Notice) =>
  n.kind === "account"
    ? "/app/admin"
    : n.kind === "invite" || n.kind === "member"
      ? "/app/equipe"
      : n.game === "quiz"
        ? "/app/quiz/session/" + n.id
        : "/app/session/" + n.id;
