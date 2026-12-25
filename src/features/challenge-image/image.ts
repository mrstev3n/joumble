import { ApiError, api, token } from "../../lib/client.ts";
import { preparePhoto } from "../challenge-proof/photo.ts";

/** The database keeps 512 KB at most; the device aims well below. */
const MAX_BYTES = 400_000;
const MAX_SIDE = 1280;

/** Shrinks the picture on the device, then stores it for the organizer. */
export async function uploadChallengeImage(file: File) {
  const photo = await preparePhoto(file, {
    maxSide: MAX_SIDE,
    maxBytes: MAX_BYTES,
  });
  URL.revokeObjectURL(photo.url);
  return api<{ id: string }>("/challenge-images", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mime: photo.mime, data: photo.base64 }),
  });
}

// A picture never changes under its identifier, so one download serves the page.
const cache = new Map<string, Promise<Blob>>();

export function challengeImageBlob(
  id: string,
  actor: "organizer" | "participant",
): Promise<Blob> {
  const key = actor + ":" + id;
  let pending = cache.get(key);
  if (!pending) {
    pending = (async () => {
      const access = await token(actor);
      const headers = new Headers();
      if (access) headers.set("Authorization", "Bearer " + access);
      const response = await fetch(
        "/api/v1/challenge-images/" + encodeURIComponent(id),
        { headers },
      );
      if (!response.ok) throw new ApiError("not_found", response.status);
      return response.blob();
    })();
    // A failure is not kept, so "Try again" asks the server again.
    pending.catch(() => cache.delete(key));
    cache.set(key, pending);
  }
  return pending;
}
