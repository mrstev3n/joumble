/**
 * Wikimedia Commons, searched through its public API without a key. Strong
 * on public figures, places and works, each file with its author and licence.
 * As with Pixabay, only the words searched leave Joumble.
 */
import { QUIZ_MEDIA_MAX_BYTES } from "../../shared/quiz-access.ts";
import type {
  ImageBankHit,
  ImageBankResults,
} from "../../shared/image-bank.ts";
import {
  DAY,
  IMAGE_BANK_PAGE_SIZE,
  imageCredit,
  previewDataUrl,
  readLimited,
  type Fetch,
  type ImageBankCache,
  type ImageBankSource,
} from "./source.ts";

/** Wikimedia asks automated clients to name themselves. */
export const WIKIMEDIA_USER_AGENT =
  "Joumble-image-search/1.0 (https://github.com/mrstev3n/joumble)";

interface CommonsPage {
  pageid: number;
  title: string;
  index?: number;
  imageinfo?: {
    thumburl?: string;
    url?: string;
    descriptionurl?: string;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: Record<string, { value?: string }>;
  }[];
}

/** Commons metadata is HTML; hidden duplicates and tags are dropped. */
export function commonsText(html: string | undefined) {
  if (!html) return "";
  return html
    .replace(/<([a-z]+)[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** Only Wikimedia's own image hosts are fetched. */
function commonsUrl(value: unknown): URL {
  if (typeof value !== "string") throw new Error("service_unavailable");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !["upload.wikimedia.org", "thumb.wikimedia.org"].includes(url.hostname)
  )
    throw new Error("service_unavailable");
  return url;
}

const accepted = /^image\/(jpeg|png|webp)$/;

export function createWikimediaSource({
  cache,
  fetch: get = fetch,
}: {
  cache: ImageBankCache;
  fetch?: Fetch;
}): ImageBankSource {
  const headers = { "User-Agent": WIKIMEDIA_USER_AGENT };
  const api = async (params: Record<string, string>) => {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.search = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "1",
      prop: "imageinfo",
      ...params,
    }).toString();
    const response = await get(url, {
      headers: { ...headers, Accept: "application/json" },
    });
    // The source's own quota, distinct from Joumble's limit per organizer.
    if (response.status === 429) throw new Error("source_busy");
    if (!response.ok) throw new Error("service_unavailable");
    const body = (await response.json()) as {
      query?: { pages?: Record<string, CommonsPage> };
      continue?: unknown;
    };
    return {
      pages: Object.values(body.query?.pages ?? {}),
      more: Boolean(body.continue),
    };
  };
  return {
    provider: "wikimedia",
    async search(query, page) {
      const cacheKey = `wikimedia:search:${page}:${query.toLowerCase()}`;
      const cached = await cache.get(cacheKey);
      if (cached) return JSON.parse(cached) as ImageBankResults;
      const { pages, more } = await api({
        generator: "search",
        gsrsearch: `${query} filetype:bitmap`,
        gsrnamespace: "6",
        gsrlimit: String(IMAGE_BANK_PAGE_SIZE),
        gsroffset: String((page - 1) * IMAGE_BANK_PAGE_SIZE),
        iiprop: "url|size|mime|extmetadata",
        iiurlwidth: "320",
        iiextmetadatafilter: "Artist|LicenseShortName|ObjectName",
      });
      pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const loaded = await Promise.all(
        pages.map(async (p): Promise<ImageBankHit | null> => {
          const info = p.imageinfo?.[0];
          if (!info?.thumburl || !accepted.test(info.mime ?? "")) return null;
          const thumb = await Promise.resolve()
            .then(() => commonsUrl(info.thumburl))
            .then((url) => previewDataUrl(get, url, headers))
            .catch(() => null);
          if (!thumb) return null;
          const meta = info.extmetadata ?? {};
          const artist = commonsText(meta.Artist?.value);
          const author = /^unknown author$/i.test(artist) ? "" : artist;
          const license = commonsText(meta.LicenseShortName?.value);
          const name =
            commonsText(meta.ObjectName?.value) ||
            p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "");
          return {
            id: `wikimedia:${p.pageid}`,
            source: "wikimedia",
            thumbnail: thumb,
            description: name,
            author,
            pageUrl:
              info.descriptionurl ??
              `https://commons.wikimedia.org/?curid=${p.pageid}`,
            ...(license ? { license } : {}),
            credit: imageCredit(author.slice(0, 120), "wikimedia", license),
            width: info.width ?? 0,
            height: info.height ?? 0,
          };
        }),
      );
      const result: ImageBankResults = {
        sources: ["wikimedia"],
        query,
        page,
        hasMore: more,
        hits: loaded.filter((hit): hit is ImageBankHit => hit !== null),
      };
      await cache.put(cacheKey, JSON.stringify(result), DAY);
      return result;
    },
    async image(id) {
      if (!/^\d{1,12}$/.test(id)) throw new Error("invalid_payload");
      // 1280 pixels wide: sharp on a projector, usually under 600 Ko.
      const { pages } = await api({
        pageids: id,
        iiprop: "url|mime",
        iiurlwidth: "1280",
      });
      const info = pages[0]?.imageinfo?.[0];
      if (!info?.thumburl) throw new Error("not_found");
      const response = await get(commonsUrl(info.thumburl), { headers });
      if (!response.ok) throw new Error("service_unavailable");
      const bytes = await readLimited(response, QUIZ_MEDIA_MAX_BYTES);
      const mime = (response.headers.get("Content-Type") ?? "").split(";")[0];
      const title = pages[0].title.replace(/^File:/, "");
      return {
        bytes,
        mime,
        name: `Wikimedia Commons · ${title}`.slice(0, 200),
      };
    },
  };
}
