/**
 * Image bank behind the editor's "Search for an image". The organizer's
 * browser only talks to Joumble: the Worker queries the provider with its own
 * key, serves the thumbnails itself and, once an image is chosen, downloads
 * it so it enters the workspace's private media like an uploaded file.
 * Only the words searched leave Joumble, never the organizer's identity or
 * address. Another provider can replace Pixabay behind the same interface.
 */
import { QUIZ_MEDIA_MAX_BYTES } from "../../shared/quiz-access.ts";
import {
  IMAGE_BANK_SOURCE_NAMES,
  defaultImageBankSources,
  imageBankSourceLimit,
  type ImageBankHit,
  type ImageBankProvider,
  type ImageBankResults,
} from "../../shared/image-bank.ts";

export interface ImageBankImage {
  bytes: Uint8Array;
  mime: string;
  /** Media name in the library, which keeps the source visible. */
  name: string;
}
/** One provider, with identifiers of its own (without the "provider:" prefix). */
export interface ImageBankSource {
  provider: ImageBankProvider;
  search(
    query: string,
    page: number,
    locale: string,
  ): Promise<ImageBankResults>;
  image(id: string): Promise<ImageBankImage>;
}
/** A shared cache; the Worker uses Cloudflare's, the local demo a Map. */
export interface ImageBankCache {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, seconds: number): Promise<void>;
}
export type Fetch = typeof fetch;

export const DAY = 24 * 60 * 60;
export const IMAGE_BANK_PAGE_SIZE = 24;
const MAX_QUERY = 100;
const MAX_PAGE = 20;

/** Words searched, trimmed and checked; anything else is refused. */
export function imageBankQuery(raw: unknown, rawPage: unknown) {
  if (typeof raw !== "string") throw new Error("invalid_payload");
  const query = raw.replace(/\s+/g, " ").trim();
  const page = rawPage === undefined ? 1 : Number(rawPage);
  if (
    !query ||
    query.length > MAX_QUERY ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > MAX_PAGE
  )
    throw new Error("invalid_payload");
  return { query, page };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Reads a response without ever holding more than `limit` bytes. */
export async function readLimited(response: Response, limit: number) {
  const declared = Number(response.headers.get("Content-Length") || 0);
  if (declared > limit) throw new Error("invalid_media");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("service_unavailable");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("invalid_media");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/** Only Pixabay's own hosts are fetched, whatever a response contains. */
function pixabayUrl(value: unknown): URL {
  if (typeof value !== "string") throw new Error("service_unavailable");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !["pixabay.com", "cdn.pixabay.com"].includes(url.hostname)
  )
    throw new Error("service_unavailable");
  return url;
}

interface PixabayHit {
  id: number;
  pageURL: string;
  tags: string;
  previewURL: string;
  largeImageURL: string;
  imageWidth: number;
  imageHeight: number;
  user: string;
}

export function createPixabaySource({
  key,
  cache,
  fetch: get = fetch,
}: {
  key: string;
  cache: ImageBankCache;
  fetch?: Fetch;
}): ImageBankSource {
  const api = async (params: Record<string, string>) => {
    const url = new URL("https://pixabay.com/api/");
    url.search = new URLSearchParams({
      key,
      safesearch: "true",
      ...params,
    }).toString();
    const response = await get(url, {
      headers: { Accept: "application/json" },
    });
    if (response.status === 429) throw new Error("source_busy");
    if (!response.ok) throw new Error("service_unavailable");
    const body = (await response.json()) as { hits?: PixabayHit[] };
    if (!Array.isArray(body.hits)) throw new Error("service_unavailable");
    return body as { totalHits: number; hits: PixabayHit[] };
  };
  // Pixabay asks for results to be kept 24 hours; the chosen hit is kept too,
  // so that importing it does not query the API again.
  const remember = (hit: PixabayHit) =>
    cache.put(`pixabay:hit:${hit.id}`, JSON.stringify(hit), DAY);
  return {
    provider: "pixabay",
    async search(query, page, locale) {
      const lang = locale === "en" ? "en" : "fr";
      const cacheKey = `pixabay:search2:${lang}:${page}:${query.toLowerCase()}`;
      const cached = await cache.get(cacheKey);
      if (cached) return JSON.parse(cached) as ImageBankResults;
      const body = await api({
        q: query,
        lang,
        page: String(page),
        per_page: String(IMAGE_BANK_PAGE_SIZE),
      });
      // A preview that fails to load drops its result, not the whole search.
      const loaded = await Promise.all(
        body.hits.map(async (hit): Promise<ImageBankHit | null> => {
          await remember(hit);
          const preview = await Promise.resolve()
            .then(() => get(pixabayUrl(hit.previewURL)))
            .catch(() => null);
          const mime = preview?.headers.get("Content-Type") ?? "";
          if (!preview?.ok || !/^image\/(jpeg|png|webp)$/.test(mime))
            return null;
          const bytes = await readLimited(preview, 200_000).catch(() => null);
          if (!bytes) return null;
          return {
            id: `pixabay:${hit.id}`,
            source: "pixabay",
            thumbnail: `data:${mime};base64,${bytesToBase64(bytes)}`,
            description: hit.tags,
            author: hit.user,
            pageUrl: pixabayUrl(hit.pageURL).toString(),
            credit: imageCredit(hit.user, "pixabay"),
            width: hit.imageWidth,
            height: hit.imageHeight,
          };
        }),
      );
      const hits = loaded.filter((hit): hit is ImageBankHit => hit !== null);
      const result: ImageBankResults = {
        sources: ["pixabay"],
        query,
        page,
        hasMore: page * IMAGE_BANK_PAGE_SIZE < Math.min(body.totalHits, 500),
        hits,
      };
      await cache.put(cacheKey, JSON.stringify(result), DAY);
      return result;
    },
    async image(id) {
      if (!/^\d{1,12}$/.test(id)) throw new Error("invalid_payload");
      const cached = await cache.get(`pixabay:hit:${id}`);
      let hit = cached ? (JSON.parse(cached) as PixabayHit) : undefined;
      if (!hit) {
        hit = (await api({ id })).hits[0];
        if (!hit) throw new Error("not_found");
        await remember(hit);
      }
      // 1280 pixels on the long side: sharp on a projector, well under 5 MiB.
      const response = await get(pixabayUrl(hit.largeImageURL));
      if (!response.ok) throw new Error("service_unavailable");
      const bytes = await readLimited(response, QUIZ_MEDIA_MAX_BYTES);
      const mime = (response.headers.get("Content-Type") ?? "").split(";")[0];
      const tags = hit.tags.replace(/\s+/g, " ").trim();
      return {
        bytes,
        mime,
        name: `Pixabay ${hit.id}${tags ? " · " + tags : ""}`.slice(0, 200),
      };
    },
  };
}

/** "Author · Site · Licence", leaving out what the provider does not give. */
export function imageCredit(
  author: string,
  provider: ImageBankProvider,
  license?: string,
) {
  return [author.trim(), IMAGE_BANK_SOURCE_NAMES[provider], license?.trim()]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 300);
}

/** A small preview fetched by the Worker, or null when it cannot be shown. */
export async function previewDataUrl(
  get: Fetch,
  url: URL,
  headers: Record<string, string> = {},
) {
  const response = await get(url, { headers }).catch(() => null);
  const mime = (response?.headers.get("Content-Type") ?? "").split(";")[0];
  if (!response?.ok || !/^image\/(jpeg|png|webp)$/.test(mime)) return null;
  const bytes = await readLimited(response, 200_000).catch(() => null);
  return bytes ? `data:${mime};base64,${bytesToBase64(bytes)}` : null;
}

/** The sources Joumble offers, searched together and imported by "provider:id". */
export interface ImageBanks {
  providers: ImageBankProvider[];
  search(
    query: string,
    page: number,
    locale: string,
    sources: string[],
  ): Promise<ImageBankResults>;
  image(id: string): Promise<ImageBankImage>;
}

export function combineImageBanks(list: ImageBankSource[]): ImageBanks {
  const providers = list.map((source) => source.provider);
  const find = (provider: string) =>
    list.find((source) => source.provider === provider);
  return {
    providers,
    async search(query, page, locale, sources) {
      const asked = [...new Set(sources)].filter((p) => find(p));
      const chosen = (
        asked.length ? asked : defaultImageBankSources(providers)
      ).slice(0, imageBankSourceLimit(providers.length));
      const settled = await Promise.allSettled(
        chosen.map((p) => find(p)!.search(query, page, locale)),
      );
      const results = settled.flatMap((r) =>
        r.status === "fulfilled" ? [r.value] : [],
      );
      if (!results.length) {
        const failure = settled.find((r) => r.status === "rejected");
        throw failure?.reason instanceof Error
          ? failure.reason
          : new Error("service_unavailable");
      }
      // One from each source in turn, so that no source buries the other.
      const hits: ImageBankHit[] = [];
      const longest = Math.max(...results.map((r) => r.hits.length));
      for (let i = 0; i < longest; i++)
        for (const r of results) if (r.hits[i]) hits.push(r.hits[i]);
      const unavailable = chosen.filter(
        (_, i) => settled[i].status === "rejected",
      ) as ImageBankProvider[];
      return {
        ...(unavailable.length ? { unavailable } : {}),
        sources: results.flatMap((r) => r.sources),
        query,
        page,
        hasMore: results.some((r) => r.hasMore),
        hits,
      };
    },
    async image(id) {
      const at = id.indexOf(":");
      // A bare number is a template's Pixabay photo.
      const [provider, own] =
        at < 0 ? ["pixabay", id] : [id.slice(0, at), id.slice(at + 1)];
      const source =
        find(provider) ?? (provider === "pixabay" ? find("demo") : undefined);
      if (!source) throw new Error("invalid_payload");
      return source.image(own);
    },
  };
}

/**
 * Searches per organizer and per minute, within one Worker instance. It
 * spares the shared provider quota from a runaway client; the cache absorbs
 * repeated searches.
 */
export function createSearchLimiter(perMinute = 60, now = () => Date.now()) {
  const recent = new Map<string, number[]>();
  return (who: string) => {
    const t = now();
    const kept = (recent.get(who) ?? []).filter((at) => t - at < 60_000);
    if (kept.length >= perMinute) throw new Error("rate_limited");
    kept.push(t);
    recent.set(who, kept);
    if (recent.size > 5000) recent.delete(recent.keys().next().value!);
  };
}

/** Cloudflare's cache, keyed by an internal address that never leaves the Worker. */
export function cloudflareImageBankCache(): ImageBankCache {
  const address = (key: string) =>
    "https://image-bank.joumble.internal/" + encodeURIComponent(key);
  return {
    async get(key) {
      const hit = await (caches as unknown as { default: Cache }).default.match(
        address(key),
      );
      return hit ? hit.text() : null;
    },
    async put(key, value, seconds) {
      await (caches as unknown as { default: Cache }).default.put(
        address(key),
        new Response(value, {
          headers: { "Cache-Control": `max-age=${seconds}` },
        }),
      );
    },
  };
}

export function memoryImageBankCache(now = () => Date.now()): ImageBankCache {
  const store = new Map<string, { value: string; until: number }>();
  return {
    async get(key) {
      const entry = store.get(key);
      if (!entry || entry.until < now()) return null;
      return entry.value;
    },
    async put(key, value, seconds) {
      store.set(key, { value, until: now() + seconds * 1000 });
    },
  };
}
