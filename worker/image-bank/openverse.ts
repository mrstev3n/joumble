/**
 * Openverse, the open licence catalogue of WordPress: Flickr photos under a
 * Creative Commons licence and other collections. Wikimedia is left out of
 * it, since Joumble searches Commons directly. A token raises the quota;
 * without one, the anonymous quota applies.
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

interface OpenverseImage {
  id: string;
  title?: string | null;
  creator?: string | null;
  license?: string;
  license_version?: string | null;
  url?: string;
  thumbnail?: string;
  foreign_landing_url?: string;
  source?: string;
  filetype?: string | null;
  width?: number | null;
  height?: number | null;
}

/** "by-sa" and "4.0" read as "CC BY-SA 4.0"; the public domain mark in words. */
export function openverseLicense(license?: string, version?: string | null) {
  if (!license) return "";
  if (license === "pdm") return "Public Domain Mark";
  if (license === "cc0") return "CC0";
  return `CC ${license.toUpperCase()}${version ? " " + version : ""}`;
}

const sourceName = (source?: string) =>
  source
    ? source
        .split("_")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
    : "";

/** Any public HTTPS host, never an address: Openverse points to many sites. */
function publicUrl(value: unknown): URL {
  if (typeof value !== "string") throw new Error("service_unavailable");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    /^[\d.]+$/.test(url.hostname) ||
    url.hostname.includes(":") ||
    url.hostname === "localhost" ||
    !url.hostname.includes(".")
  )
    throw new Error("service_unavailable");
  return url;
}
/**
 * Flickr serves each photo in several sizes; the 1024 pixel one ("_b") stays
 * well under the 2 Mio limit. An original ("_o") has its own secret and is
 * kept as it is.
 */
export function flickrLarge(url: URL): URL | null {
  if (!/(^|\.)staticflickr\.com$/.test(url.hostname)) return null;
  const match = url.pathname.match(/^(.*\/\d+_[0-9a-f]+)(_[a-z0-9])?\.jpg$/i);
  if (!match || match[2]?.toLowerCase() === "_o") return null;
  const large = new URL(url);
  large.pathname = `${match[1]}_b.jpg`;
  return large;
}
const openverseHost = (value: unknown) => {
  const url = publicUrl(value);
  if (url.hostname !== "api.openverse.org")
    throw new Error("service_unavailable");
  return url;
};

export function createOpenverseSource({
  cache,
  token,
  fetch: get = fetch,
}: {
  cache: ImageBankCache;
  token?: string;
  fetch?: Fetch;
}): ImageBankSource {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const api = async <T>(path: string, params: Record<string, string> = {}) => {
    const url = new URL(`https://api.openverse.org/v1/images/${path}`);
    url.search = new URLSearchParams(params).toString();
    const response = await get(url, { headers });
    // The source's own quota, distinct from Joumble's limit per organizer.
    if (response.status === 429) throw new Error("source_busy");
    if (response.status === 404) throw new Error("not_found");
    if (!response.ok) throw new Error("service_unavailable");
    return (await response.json()) as T;
  };
  const remember = (image: OpenverseImage) =>
    cache.put(`openverse:hit:${image.id}`, JSON.stringify(image), DAY);
  return {
    provider: "openverse",
    async search(query, page) {
      const cacheKey = `openverse:search:${page}:${query.toLowerCase()}`;
      const cached = await cache.get(cacheKey);
      if (cached) return JSON.parse(cached) as ImageBankResults;
      const body = await api<{
        page_count?: number;
        results?: OpenverseImage[];
      }>("", {
        q: query,
        page: String(page),
        // Anonymous requests get 20 results a page at most.
        page_size: String(token ? IMAGE_BANK_PAGE_SIZE : 20),
        mature: "false",
        excluded_source: "wikimedia",
      });
      const results = Array.isArray(body.results) ? body.results : [];
      const loaded = await Promise.all(
        results.map(async (image): Promise<ImageBankHit | null> => {
          if (image.filetype && !/^(jpe?g|png|webp)$/i.test(image.filetype))
            return null;
          const thumb = await Promise.resolve()
            .then(() => openverseHost(image.thumbnail))
            .then((url) => previewDataUrl(get, url))
            .catch(() => null);
          if (!thumb) return null;
          await remember(image);
          const author = (image.creator ?? "").slice(0, 120);
          const license = openverseLicense(
            image.license,
            image.license_version,
          );
          const site = sourceName(image.source);
          return {
            id: `openverse:${image.id}`,
            source: "openverse",
            thumbnail: thumb,
            description: image.title ?? "",
            author,
            pageUrl: image.foreign_landing_url ?? "https://openverse.org/",
            ...(license ? { license } : {}),
            // The site of origin (Flickr…) matters more than the catalogue.
            credit: site
              ? [author, site, license]
                  .filter(Boolean)
                  .join(" · ")
                  .slice(0, 300)
              : imageCredit(author, "openverse", license),
            width: image.width ?? 0,
            height: image.height ?? 0,
          };
        }),
      );
      const result: ImageBankResults = {
        sources: ["openverse"],
        query,
        page,
        hasMore: page < Math.min(body.page_count ?? 0, 20),
        hits: loaded.filter((hit): hit is ImageBankHit => hit !== null),
      };
      await cache.put(cacheKey, JSON.stringify(result), DAY);
      return result;
    },
    async image(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("invalid_payload");
      const cached = await cache.get(`openverse:hit:${id}`);
      const image = cached
        ? (JSON.parse(cached) as OpenverseImage)
        : await api<OpenverseImage>(`${id}/`);
      const original = publicUrl(image.url);
      const large = flickrLarge(original);
      let response = large
        ? await get(large, { redirect: "follow" })
        : await get(original, { redirect: "follow" });
      if (!response.ok && large)
        response = await get(original, { redirect: "follow" });
      if (!response.ok) throw new Error("service_unavailable");
      const bytes = await readLimited(response, QUIZ_MEDIA_MAX_BYTES);
      const mime = (response.headers.get("Content-Type") ?? "").split(";")[0];
      const title = (image.title ?? "").replace(/\s+/g, " ").trim();
      return {
        bytes,
        mime,
        name: `${sourceName(image.source) || "Openverse"}${title ? " · " + title : ""}`.slice(
          0,
          200,
        ),
      };
    },
  };
}
