import { api, ApiError } from "./client.ts";
import type {
  QuizCommand,
  QuizCommandResult,
  QuizSnapshot,
  QuizListing,
} from "../../shared/quiz.ts";
export type QuizActor = "organizer" | "participant" | "public";
const base = "/quiz";
async function request<T>(
  path: string,
  options: RequestInit,
  actor: QuizActor,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const init = { ...options, signal: controller.signal };
    if (actor !== "public") return await api<T>(base + path, init, actor);
    const response = await fetch("/api/v1" + base + path, init);
    const data = (await response.json()) as T & { error?: string };
    if (!response.ok)
      throw new ApiError(data.error || "service_unavailable", response.status);
    return data;
  } finally {
    clearTimeout(timer);
  }
}
/** Path relative to /api/v1/quiz; authentication is shared with the existing client. */
async function catalogue(actor: QuizActor): Promise<QuizListing> {
  const combined: QuizListing = {
    activities: [],
    activitySummaries: [],
    sessions: [],
  };
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await request<QuizListing>(
      "/activities" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      {},
      actor,
    );
    for (const key of [
      "activities",
      "activitySummaries",
      "sessions",
    ] as const) {
      // Catalogue pages can overlap if another organizer creates an item during the read.
      const rows = new Map((combined[key] ?? []).map((row) => [row.id, row]));
      for (const row of page[key] ?? []) rows.set(row.id, row);
      (combined[key] as unknown[]) = [...rows.values()];
    }
    cursor = page.nextCursor;
    if (cursor && seen.has(cursor))
      throw new ApiError("service_unavailable", 503);
    if (cursor) seen.add(cursor);
  } while (cursor);
  return combined;
}
export const quizGet = <T>(
  path: string,
  actor: QuizActor = "organizer",
): Promise<T> =>
  path === "/activities"
    ? (catalogue(actor) as Promise<T>)
    : request<T>(path, {}, actor);
/** Keep this object for an explicit retry. Never reuse it with a changed payload. */
export function createQuizCommand(
  action: QuizCommand,
  payload: object,
  actor: Exclude<QuizActor, "public"> = "organizer",
  requestId: string = crypto.randomUUID(),
) {
  const body = JSON.stringify(payload);
  const options: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": requestId,
    },
    body,
  };
  return {
    requestId,
    send: () =>
      request<QuizCommandResult>("/commands/" + action, options, actor),
  };
}
/** Transport failures replay once with the identical operation UUID/body. Business errors never replay. */
export async function quizCommand(
  action: QuizCommand,
  payload: object,
  actor: Exclude<QuizActor, "public"> = "organizer",
  requestId?: string,
): Promise<QuizCommandResult> {
  const operation = createQuizCommand(action, payload, actor, requestId);
  try {
    return await operation.send();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return operation.send();
  }
}
export const quizSnapshot = (
  key: string,
  role: "organizer" | "participant" | "projection",
) =>
  quizGet<QuizSnapshot>(
    (role === "projection" ? "/projection/" : "/sessions/") +
      encodeURIComponent(key),
    role === "projection" ? "public" : role,
  );
export const quizPresence = (key: string, lease: string) =>
  request<{ ok?: boolean }>(
    "/presence/" + encodeURIComponent(key),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lease }),
    },
    "public",
  );

/**
 * Images already read in this tab. A version never changes, so a page shown
 * again reuses it at once; only a successful read is kept.
 */
const mediaCache = new Map<string, Promise<Blob>>();
const MEDIA_CACHE_LIMIT = 200;

export function quizMediaBlob(
  ref: { id: string; version: number },
  context: { sessionKey?: string; audience?: "projection" | "session" } = {},
  actor: QuizActor = "organizer",
): Promise<Blob> {
  const key = ref.id + ":" + ref.version;
  const known = mediaCache.get(key);
  if (known) return known;
  const read = readMedia(ref, context, actor);
  mediaCache.set(key, read);
  if (mediaCache.size > MEDIA_CACHE_LIMIT)
    mediaCache.delete(mediaCache.keys().next().value!);
  read.catch(() => mediaCache.delete(key));
  return read;
}

async function readMedia(
  ref: { id: string; version: number },
  context: { sessionKey?: string; audience?: "projection" | "session" },
  actor: QuizActor,
): Promise<Blob> {
  const query = new URLSearchParams();
  if (context.sessionKey) query.set("sessionKey", context.sessionKey);
  if (context.audience) query.set("audience", context.audience);
  const headers = new Headers();
  if (actor !== "public") {
    const { token } = await import("./client.ts");
    const access = await token(actor);
    if (access) headers.set("Authorization", "Bearer " + access);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(
      `/api/v1/quiz/media/${encodeURIComponent(ref.id)}/${encodeURIComponent(ref.version)}?${query}`,
      { headers, signal: controller.signal },
    );
    if (!response.ok) {
      const data = (await response.json()) as { error?: string };
      throw new ApiError(data.error || "not_found", response.status);
    }
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(
        response.headers.get("Content-Type")?.split(";")[0] || "",
      )
    )
      throw new Error("invalid_media");
    return await response.blob();
  } finally {
    clearTimeout(timer);
  }
}
