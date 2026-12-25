import { quizCommand, quizGet } from "./quiz-client.ts";
import type {
  QuizCommand,
  QuizContent,
  QuizSessionSetup,
} from "../../shared/quiz.ts";
/** Only a definitive client/business rejection ends an attempt. A 5xx/timeout/rate
 * limit can hide a committed mutation behind a proxy, so its key survives. */
function definitiveRejection(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    ![408, 429].includes(error.status)
  );
}
/** Screen-owned IDs survive explicit retries after an uncertain transport outcome. */
export function createEditorCommands() {
  let pending: { key: string; id: string } | undefined;
  return async (action: QuizCommand, payload: object) => {
    const key = JSON.stringify([action, payload]);
    if (pending?.key !== key) pending = { key, id: crypto.randomUUID() };
    const id = pending.id;
    const release = () => {
      if (pending?.id === id) pending = undefined;
    };
    try {
      const result = await quizCommand(action, payload, "organizer", id);
      release();
      return result;
    } catch (error) {
      if (definitiveRejection(error)) release();
      throw error;
    }
  };
}
// Access/media paths follow the canonical access/media router.
import { api, ApiError } from "./client.ts";
import {
  QUIZ_MEDIA_MAX_BYTES,
  QUIZ_MEDIA_TARGET_BYTES,
  type QuizSpace,
  type QuizMember,
  type QuizInvitation,
  type QuizWorkspaceListing,
  type QuizMedia,
} from "../../shared/quiz-access.ts";
export type { QuizWorkspaceListing } from "../../shared/quiz-access.ts";
import type { ImageBankResults } from "../../shared/image-bank.ts";
export interface QuizWorkspaceDetail {
  workspace: QuizSpace;
  members: QuizMember[];
  invitations: QuizInvitation[];
}
export const listQuizWorkspaces = () =>
  quizGet<QuizWorkspaceListing>("/workspaces");
export const listQuizSpaces = async () =>
  (await listQuizWorkspaces()).workspaces;
export const getQuizWorkspace = (id: string) =>
  quizGet<QuizWorkspaceDetail>(`/workspaces/${encodeURIComponent(id)}`);
export const getQuizPreparation = (id: string) =>
  quizGet<{ content: QuizContent; revision: number; workspaceId: string }>(
    `/sessions/${encodeURIComponent(id)}/content`,
  );
export const getQuizSetup = (id: string) =>
  quizGet<QuizSessionSetup>(`/sessions/${encodeURIComponent(id)}/setup`);
/** Image bank search through the Worker; the browser never calls the provider. */
export const searchImageBank = (
  workspaceId: string,
  query: string,
  page: number,
  locale: string,
  sources: string[] = [],
) =>
  quizGet<ImageBankResults>(
    `/image-bank/search?${new URLSearchParams({
      workspaceId,
      q: query,
      page: String(page),
      locale,
      sources: sources.join(","),
    })}`,
  );
export const listQuizMedia = (workspaceId: string) =>
  quizGet<{ media: QuizMedia[] }>(
    `/media?workspaceId=${encodeURIComponent(workspaceId)}`,
  );
export function createQuizAccessCommands() {
  let pending: { key: string; id: string } | undefined;
  return async function <T>(path: string, payload: object): Promise<T> {
    const body = JSON.stringify(payload);
    const key = path + body;
    if (pending?.key !== key) pending = { key, id: crypto.randomUUID() };
    const id = pending.id;
    const options = {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": id },
      body,
    };
    const release = () => {
      if (pending?.id === id) pending = undefined;
    };
    try {
      let result: T;
      try {
        result = await api<T>("/quiz" + path, options);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        result = await api<T>("/quiz" + path, options);
      }
      release();
      return result;
    } catch (error) {
      if (definitiveRejection(error)) release();
      throw error;
    }
  };
}
/** Longest side kept for an uploaded image: sharp on a projector. */
const UPLOAD_MAX_SIDE = 1920;
/**
 * Every uploaded image is made light in the browser before it is sent:
 * 1920 pixels at most, saved as WebP (JPEG where WebP cannot be written),
 * with the quality, then the size, lowered until it weighs no more than
 * QUIZ_MEDIA_TARGET_BYTES. Quality never goes below 0.75 nor the size below
 * 1536 pixels: a busy photo may stay a little heavier rather than blur. A
 * file already that light and small is kept.
 */
async function optimizedImage(file: File): Promise<File> {
  if (
    typeof createImageBitmap !== "function" ||
    typeof document === "undefined" ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const side = Math.max(bitmap.width, bitmap.height);
  if (file.size <= QUIZ_MEDIA_TARGET_BYTES && side <= UPLOAD_MAX_SIDE) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d");
  if (!g) {
    bitmap.close();
    return file;
  }
  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  let best: Blob | null = null;
  search: for (const shrink of [1, 0.8]) {
    const scale = Math.min(1, UPLOAD_MAX_SIDE / side) * shrink;
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    for (const quality of [0.85, 0.75]) {
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let blob = await encode("image/webp", quality);
      if (blob?.type !== "image/webp") {
        // JPEG has no transparency: a white ground instead of black.
        g.globalCompositeOperation = "destination-over";
        g.fillStyle = "#fff";
        g.fillRect(0, 0, canvas.width, canvas.height);
        blob = await encode("image/jpeg", quality);
      }
      if (blob && (!best || blob.size < best.size)) best = blob;
      if (blob && blob.size <= QUIZ_MEDIA_TARGET_BYTES) break search;
    }
  }
  bitmap.close();
  if (!best || best.size >= file.size) return file;
  const base = file.name.replace(/\.[a-z0-9]+$/i, "");
  return new File(
    [best],
    `${base}.${best.type === "image/webp" ? "webp" : "jpg"}`,
    { type: best.type },
  );
}
export async function quizImagePayload(
  original: File,
  workspaceId: string,
  id?: string,
) {
  const file = await optimizedImage(original);
  if (
    !workspaceId ||
    file.size === 0 ||
    file.size > QUIZ_MEDIA_MAX_BYTES ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw new Error("invalid_media");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += 8192)
    binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return {
    workspaceId,
    ...(id ? { id } : {}),
    name: file.name,
    mime: file.type,
    base64: btoa(binary),
  };
}
