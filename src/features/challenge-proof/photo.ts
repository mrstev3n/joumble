/** The database keeps proofs of 1 MB at most; the phone aims well below. */
const MAX_BYTES = 900_000;
const MAX_SIDE = 1600;

export interface PreparedPhoto {
  mime: "image/jpeg" | "image/webp";
  base64: string;
  /** For the preview shown before sending. */
  url: string;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Shrinks a camera photo on the phone: at most 1600 px a side, under 900 KB by default. */
export async function preparePhoto(
  file: File,
  { maxSide = MAX_SIDE, maxBytes = MAX_BYTES } = {},
): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/")) throw new Error("invalid_proof");
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, quality),
    );
  for (const quality of [0.82, 0.7, 0.58, 0.46]) {
    let blob = await encode("image/webp", quality);
    // Some browsers fall back to PNG when WebP encoding is unavailable.
    if (!blob || blob.type !== "image/webp")
      blob = await encode("image/jpeg", quality);
    if (blob && blob.size <= maxBytes)
      return {
        mime: blob.type === "image/webp" ? "image/webp" : "image/jpeg",
        base64: await toBase64(blob),
        url: URL.createObjectURL(blob),
      };
  }
  throw new Error("invalid_proof");
}
