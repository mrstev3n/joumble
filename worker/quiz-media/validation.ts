import {
  QUIZ_MEDIA_MAX_BYTES,
  QUIZ_MEDIA_MAX_DIMENSION,
  QUIZ_MEDIA_MAX_PIXELS,
  type QuizMedia,
} from "../../shared/quiz-access.ts";

const invalid = (): never => {
  throw new Error("invalid_media");
};
const ascii = (b: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...b.subarray(at, at + n));
const view = (b: Uint8Array) =>
  new DataView(b.buffer, b.byteOffset, b.byteLength);
function dimensions(width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > QUIZ_MEDIA_MAX_DIMENSION ||
    height > QUIZ_MEDIA_MAX_DIMENSION ||
    width * height > QUIZ_MEDIA_MAX_PIXELS
  )
    invalid();
  return { width, height };
}
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
async function png(b: Uint8Array) {
  const d = view(b);
  if (ascii(b, 0, 8) !== "\x89PNG\r\n\x1a\n") invalid();
  let at = 8,
    width = 0,
    height = 0,
    stride = 0,
    sawData = false,
    endedData = false,
    palette = false;
  const chunks: Uint8Array[] = [];
  while (at + 12 <= b.length) {
    const length = d.getUint32(at),
      type = ascii(b, at + 4, 4),
      end = at + 12 + length;
    if (
      end > b.length ||
      !/^[A-Za-z]{4}$/.test(type) ||
      crc32(b.subarray(at + 4, end - 4)) !== d.getUint32(end - 4)
    )
      invalid();
    if (at === 8 && type !== "IHDR") invalid();
    if (type === "IHDR") {
      if (at !== 8 || length !== 13) invalid();
      width = d.getUint32(at + 8);
      height = d.getUint32(at + 12);
      dimensions(width, height);
      const depth = b[at + 16],
        color = b[at + 17];
      const channels: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
      if (
        !channels[color] ||
        !(
          color === 0 ? [1, 2, 4, 8, 16] : color === 3 ? [1, 2, 4, 8] : [8, 16]
        ).includes(depth) ||
        b[at + 18] ||
        b[at + 19] ||
        b[at + 20]
      )
        invalid();
      palette = color === 3;
      stride = Math.ceil((width * channels[color] * depth) / 8) + 1;
    } else if (type === "PLTE") {
      if (sawData || !length || length % 3 || length > 768) invalid();
      palette = false;
    } else if (type === "IDAT") {
      if (endedData || palette) invalid();
      sawData = true;
      chunks.push(b.slice(at + 8, end - 4));
    } else if (type === "IEND") {
      if (length || end !== b.length || !sawData) invalid();
      const packed = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
      let offset = 0;
      for (const c of chunks) {
        packed.set(c, offset);
        offset += c.length;
      }
      const stream = new Blob([packed])
        .stream()
        .pipeThrough(new DecompressionStream("deflate"));
      const reader = stream.getReader();
      let count = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const byte of value) {
            if (count % stride === 0 && byte > 4) invalid();
            count++;
          }
          if (count > stride * height) invalid();
        }
      } catch {
        await reader.cancel().catch(() => {});
        invalid();
      }
      if (count !== stride * height) invalid();
      return { width, height };
    } else {
      if (sawData) endedData = true;
      if (type[0] === type[0].toUpperCase()) invalid(); // Unknown critical chunk.
      if (["acTL", "fcTL", "fdAT"].includes(type)) invalid(); // Static images only.
    }
    at = end;
  }
  return invalid();
}
function jpeg(b: Uint8Array) {
  if (b[0] !== 255 || b[1] !== 216) invalid();
  let at = 2,
    size: { width: number; height: number } | undefined,
    scan = false;
  const d = view(b);
  while (at < b.length) {
    if (b[at++] !== 255) invalid();
    while (b[at] === 255) at++;
    const marker = b[at++];
    if (marker === 217) {
      if (!size || !scan || at !== b.length) invalid();
      return size!;
    }
    if (
      marker === undefined ||
      marker === 0 ||
      marker === 216 ||
      (marker >= 208 && marker <= 215) ||
      at + 2 > b.length
    )
      invalid();
    const length = d.getUint16(at),
      end = at + length;
    if (length < 2 || end > b.length) invalid();
    if ([192, 193, 194].includes(marker)) {
      if (length < 11 || size || b[at + 2] !== 8) invalid();
      size = dimensions(d.getUint16(at + 5), d.getUint16(at + 3));
      const components = b[at + 7];
      if (![1, 3, 4].includes(components) || length !== 8 + components * 3)
        invalid();
    } else if (
      marker >= 195 &&
      marker <= 207 &&
      ![196, 200, 204].includes(marker)
    )
      invalid();
    if (marker === 218) {
      if (!size || length < 6) invalid();
      scan = true;
      at = end;
      while (at < b.length) {
        if (b[at] !== 255) {
          at++;
          continue;
        }
        let next = at + 1;
        while (b[next] === 255) next++;
        if (b[next] === 0 || (b[next] >= 208 && b[next] <= 215)) {
          at = next + 1;
          continue;
        }
        break;
      }
    } else at = end;
  }
  return invalid();
}
function webp(b: Uint8Array) {
  const d = view(b);
  if (
    ascii(b, 0, 4) !== "RIFF" ||
    ascii(b, 8, 4) !== "WEBP" ||
    d.getUint32(4, true) + 8 !== b.length
  )
    invalid();
  let at = 12,
    size: { width: number; height: number } | undefined,
    canvas: { width: number; height: number } | undefined;
  while (at + 8 <= b.length) {
    const type = ascii(b, at, 4),
      length = d.getUint32(at + 4, true),
      start = at + 8,
      end = start + length;
    if (end > b.length) invalid();
    if (type === "VP8X") {
      if (at !== 12 || length !== 10 || b[start] & 2) invalid();
      const u24 = (n: number) => b[n] | (b[n + 1] << 8) | (b[n + 2] << 16);
      canvas = dimensions(u24(start + 4) + 1, u24(start + 7) + 1);
    } else if (type === "VP8 ") {
      if (
        size ||
        length < 10 ||
        b[start] & 1 ||
        ascii(b, start + 3, 3) !== "\x9d\x01\x2a"
      )
        invalid();
      size = dimensions(
        d.getUint16(start + 6, true) & 0x3fff,
        d.getUint16(start + 8, true) & 0x3fff,
      );
    } else if (type === "VP8L") {
      if (size || length < 5 || b[start] !== 47) invalid();
      const bits = d.getUint32(start + 1, true);
      if (bits >>> 29) invalid();
      size = dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    } else if (!["ALPH", "ICCP", "EXIF", "XMP "].includes(type)) invalid();
    at = end + (length % 2);
  }
  if (
    at !== b.length ||
    !size ||
    (canvas && (canvas.width !== size.width || canvas.height !== size.height))
  )
    invalid();
  return size!;
}
export function decodeMediaBase64(value: unknown): Uint8Array {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length > Math.ceil(QUIZ_MEDIA_MAX_BYTES / 3) * 4 ||
    value.length % 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
  )
    invalid();
  const bytes = Uint8Array.from(atob(value as string), (c) => c.charCodeAt(0));
  if (bytes.length > QUIZ_MEDIA_MAX_BYTES) invalid();
  return bytes;
}
export async function validateMediaBytes(
  bytes: Uint8Array,
  mime: unknown,
): Promise<
  Pick<QuizMedia, "mime" | "width" | "height" | "byteLength" | "sha256">
> {
  if (!bytes.length || bytes.length > QUIZ_MEDIA_MAX_BYTES) invalid();
  let size: { width: number; height: number };
  try {
    size =
      mime === "image/png"
        ? await png(bytes)
        : mime === "image/jpeg"
          ? jpeg(bytes)
          : mime === "image/webp"
            ? webp(bytes)
            : invalid();
  } catch {
    return invalid();
  }
  const sha256 = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.slice().buffer)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  return {
    ...size,
    mime: mime as QuizMedia["mime"],
    byteLength: bytes.length,
    sha256,
  };
}
