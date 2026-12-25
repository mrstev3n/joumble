import { useSyncExternalStore } from "react";
import { api, supabase } from "./client.ts";

export interface AccountRequest {
  status: "pending" | "approved" | "refused";
  name: string;
  organisation: string;
  message: string;
  reason: string;
  createdAt: string;
  decidedAt: string | null;
}
/** Fields after `organizer` are absent on a backend older than the accounts migration. */
export interface Profile {
  organizer: boolean;
  admin?: boolean;
  suspended?: boolean;
  /** A deleted account stays restorable until `eraseAt`, then it is erased. */
  deleted?: boolean;
  eraseAt?: string | null;
  request?: AccountRequest | null;
  pendingRequests?: number;
}
export interface AccountRequestDraft {
  name: string;
  organisation: string;
  message: string;
  locale: "fr" | "en";
}
export interface AdminRequest extends AccountRequest {
  id: string;
  userId: string;
  locale: "fr" | "en";
  attempts: number;
  email: string | null;
}
export interface AdminAccount {
  id: string;
  email: string | null;
  name: string | null;
  organisation: string | null;
  role: "organizer" | "admin";
  active: boolean;
  since: string | null;
  lastSeenAt: string | null;
  self: boolean;
  /** Absent on a backend older than the workspace migration. */
  activities?: number;
  games?: number;
  quizzes?: number;
  /** Set while a deleted account waits to be erased; absent on an older backend. */
  deletedAt?: string | null;
  eraseAt?: string | null;
}
export interface AdminInvite {
  email: string;
  name: string;
  organisation: string;
  createdAt: string;
}
export interface AdminOverview {
  requests: AdminRequest[];
  accounts: AdminAccount[];
  invites?: AdminInvite[];
}

let current: Profile | undefined;
const listeners = new Set<() => void>();
export function rememberProfile(profile: Profile | undefined) {
  current = profile;
  for (const listener of listeners) listener();
}
/** The profile read by the organizer gate, shared with the navigation shell. */
export const useProfile = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => current,
  );
export async function loadProfile() {
  const profile = await api<Profile>("/profile");
  rememberProfile(profile);
  return profile;
}

const post = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
export const requestAccount = (draft: AccountRequestDraft) =>
  api<{ request: AccountRequest }>("/account/request", post(draft));
export const adminOverview = () => api<AdminOverview>("/admin");
export const adminAction = (
  action:
    | "approve"
    | "refuse"
    | "suspend"
    | "restore"
    | "invite"
    | "cancel_invite"
    | "resend_invite"
    | "delete_account",
  payload: Record<string, unknown>,
) =>
  api<{
    request?: AdminRequest;
    mail?: "sent" | "manual";
    account?: {
      id: string;
      active: boolean;
      deletedAt?: string | null;
      eraseAt?: string | null;
    };
    invite?: AdminInvite;
    opened?: boolean;
    deleted?: boolean;
  }>("/admin/" + action, post(payload));

const DRAFT_KEY = "joumble_account_request";
const clean = (value: unknown): AccountRequestDraft | null => {
  if (!value || typeof value !== "object") return null;
  const draft = value as Record<string, unknown>;
  if (typeof draft.name !== "string" || !draft.name.trim()) return null;
  return {
    name: draft.name.slice(0, 80),
    organisation:
      typeof draft.organisation === "string"
        ? draft.organisation.slice(0, 120)
        : "",
    message:
      typeof draft.message === "string" ? draft.message.slice(0, 600) : "",
    locale: draft.locale === "en" ? "en" : "fr",
  };
};
/** The request written at sign-up waits here until the address is confirmed. */
export function keepDraft(draft: AccountRequestDraft, email: string) {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({ ...draft, email: email.trim().toLowerCase() }),
  );
}
export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}
/** Account metadata first: the confirmation may be opened on another device.
 * The local copy only serves the address it was written for. */
export async function pendingDraft(): Promise<AccountRequestDraft | null> {
  try {
    const user = (await supabase()?.auth.getUser())?.data.user;
    if (!user) return null;
    const remote = clean(user.user_metadata?.joumble_request);
    if (remote) return remote;
    const local = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    return local?.email && local.email === user.email?.toLowerCase()
      ? clean(local)
      : null;
  } catch {
    return null;
  }
}
