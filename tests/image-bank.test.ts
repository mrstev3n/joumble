import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  combineImageBanks,
  createPixabaySource,
  createSearchLimiter,
  imageBankQuery,
  memoryImageBankCache,
} from "../worker/image-bank/source.ts";
import { createQuizAccessMediaRoutes } from "../worker/quiz-access/routes.ts";
import {
  commonsText,
  createWikimediaSource,
} from "../worker/image-bank/wikimedia.ts";
import {
  createOpenverseSource,
  flickrLarge,
  openverseLicense,
} from "../worker/image-bank/openverse.ts";
import type { ImageBankSource } from "../worker/image-bank/source.ts";

const png = await readFile(
  new URL("./fixtures/quiz-media/red.png", import.meta.url),
);
const hit = (id: number, preview = "https://cdn.pixabay.com/photo/p.png") => ({
  id,
  pageURL: `https://pixabay.com/photos/baobab-${id}/`,
  tags: "baobab, arbre, savane",
  previewURL: preview,
  largeImageURL: "https://pixabay.com/get/large.png",
  imageWidth: 1280,
  imageHeight: 853,
  user: "auteur",
});
function fakePixabay(hits = [hit(1), hit(2)]) {
  const calls: URL[] = [];
  const fetch = (async (input: URL | string) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname === "/api/") return Response.json({ totalHits: 60, hits });
    if (url.hostname === "evil.example") throw new Error("must not fetch");
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

test("image bank queries are trimmed and bounded", () => {
  assert.deepEqual(imageBankQuery("  baobab   géant ", "2"), {
    query: "baobab géant",
    page: 2,
  });
  for (const [q, page] of [
    ["", 1],
    [" ", 1],
    ["x".repeat(101), 1],
    ["baobab", 0],
    ["baobab", 21],
    ["baobab", "1.5"],
    [42, 1],
  ] as const)
    assert.throws(() => imageBankQuery(q, page), /invalid_payload/);
});

test("Pixabay search sends only the words, serves previews itself and keeps results 24 hours", async () => {
  const { calls, fetch } = fakePixabay([
    hit(1),
    hit(2, "https://evil.example/p.png"),
  ]);
  const source = createPixabaySource({
    key: "KEY",
    cache: memoryImageBankCache(),
    fetch,
  });
  const result = await source.search("baobab", 1, "fr");
  const api = calls.find((u) => u.pathname === "/api/")!;
  assert.equal(api.searchParams.get("q"), "baobab");
  assert.equal(api.searchParams.get("lang"), "fr");
  assert.equal(api.searchParams.get("safesearch"), "true");
  assert.deepEqual([...api.searchParams.keys()].sort(), [
    "key",
    "lang",
    "page",
    "per_page",
    "q",
    "safesearch",
  ]);
  // The preview on a foreign host is dropped, never fetched.
  assert.deepEqual(
    result.hits.map((h) => h.id),
    ["pixabay:1"],
  );
  assert.ok(result.hits[0].thumbnail.startsWith("data:image/png;base64,"));
  assert.deepEqual(result.sources, ["pixabay"]);
  assert.equal(result.hits[0].credit, result.hits[0].author + " · Pixabay");
  assert.equal(result.hasMore, true);
  const before = calls.length;
  assert.deepEqual(await source.search("baobab", 1, "fr"), result);
  assert.equal(calls.length, before, "the second search is served from cache");
});

test("a chosen Pixabay image is downloaded from Pixabay only, within the size limit", async () => {
  const { calls, fetch } = fakePixabay();
  const source = createPixabaySource({
    key: "KEY",
    cache: memoryImageBankCache(),
    fetch,
  });
  await source.search("baobab", 1, "fr");
  const apiCalls = calls.filter((u) => u.pathname === "/api/").length;
  const image = await source.image("1");
  assert.equal(
    calls.filter((u) => u.pathname === "/api/").length,
    apiCalls,
    "a hit seen in a search needs no new API call",
  );
  assert.equal(image.mime, "image/png");
  assert.equal(image.name, "Pixabay 1 · baobab, arbre, savane");
  assert.deepEqual(image.bytes, new Uint8Array(png));
  await assert.rejects(source.image("../1"), /invalid_payload/);

  const bad = createPixabaySource({
    key: "KEY",
    cache: memoryImageBankCache(),
    fetch: (async (input: URL | string) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/")
        return Response.json({
          totalHits: 1,
          hits: [{ ...hit(3), largeImageURL: "https://evil.example/x.png" }],
        });
      throw new Error("must not fetch");
    }) as typeof globalThis.fetch,
  });
  await assert.rejects(bad.image("3"), /service_unavailable/);

  const huge = createPixabaySource({
    key: "KEY",
    cache: memoryImageBankCache(),
    fetch: (async (input: URL | string) => {
      const url = new URL(String(input));
      if (url.pathname === "/api/")
        return Response.json({ totalHits: 1, hits: [hit(4)] });
      return new Response(new Uint8Array(6 * 1024 * 1024), {
        headers: { "Content-Type": "image/png" },
      });
    }) as typeof globalThis.fetch,
  });
  await assert.rejects(huge.image("4"), /invalid_media/);
});

test("an organizer's searches are limited per minute", () => {
  let now = 0;
  const limit = createSearchLimiter(3, () => now);
  limit("a");
  limit("a");
  limit("a");
  assert.throws(() => limit("a"), /rate_limited/);
  limit("b");
  now = 60_001;
  limit("a");
});

test("image bank routes require a key, a prepare right, and import through media validation", async () => {
  const calls: { action: string; payload: Record<string, unknown> }[] = [];
  const backend = {
    call: async (
      _name: string,
      args: Record<string, unknown>,
      token: string | null,
    ) => {
      assert.equal(token, "organizer-token");
      const { p_action: action, p_payload: payload } = args as {
        p_action: string;
        p_payload: Record<string, unknown>;
      };
      calls.push({ action, payload });
      return action === "import" ? { id: payload.id, version: 1 } : {};
    },
    getSnapshot: async () => {
      throw new Error("unused");
    },
    readMedia: async () => {
      throw new Error("unused");
    },
  };
  const workspaceId = "00000000-0000-4000-8000-000000000001";
  const headers = { Authorization: "Bearer organizer-token" };
  const off = createQuizAccessMediaRoutes(backend);
  const closed = await off.request(
    `/image-bank/search?workspaceId=${workspaceId}&q=baobab`,
    { headers },
  );
  assert.equal(closed.status, 503);
  assert.deepEqual(await closed.json(), { error: "image_bank_unavailable" });

  const { fetch } = fakePixabay();
  const app = createQuizAccessMediaRoutes({
    ...backend,
    imageBank: combineImageBanks([
      createPixabaySource({
        key: "KEY",
        cache: memoryImageBankCache(),
        fetch,
      }),
    ]),
    limitImageSearch: createSearchLimiter(1),
  });
  const found = await app.request(
    `/image-bank/search?workspaceId=${workspaceId}&q=baobab`,
    { headers },
  );
  assert.equal(found.status, 200);
  assert.equal(((await found.json()) as { hits: unknown[] }).hits.length, 2);
  assert.deepEqual(calls.at(-1), {
    action: "authorize",
    payload: { workspaceId, permission: "prepare" },
  });
  const again = await app.request(
    `/image-bank/search?workspaceId=${workspaceId}&q=baobab`,
    { headers },
  );
  assert.equal(again.status, 429);

  const importId = "00000000-0000-4000-8000-0000000000aa";
  const imported = await app.request("/image-bank/import", {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
      "Idempotency-Key": importId,
    },
    body: JSON.stringify({ workspaceId, imageId: "1" }),
  });
  assert.equal(imported.status, 200);
  const sent = calls.at(-1)!;
  assert.equal(sent.action, "import");
  assert.equal(sent.payload.name, "Pixabay 1 · baobab, arbre, savane");
  assert.equal(sent.payload.mime, "image/png");
  assert.equal(sent.payload.id, importId);
  assert.equal(sent.payload.base64, png.toString("base64"));
  assert.equal(
    calls.at(-2)?.action,
    "authorize",
    "the right is checked before the download",
  );
});

const pngResponse = () =>
  new Response(png, { headers: { "Content-Type": "image/png" } });

test("Wikimedia Commons hits carry author and licence, previews from Wikimedia only", async () => {
  const calls: URL[] = [];
  const agents: (string | null)[] = [];
  const fetch = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    agents.push(new Headers(init?.headers).get("User-Agent"));
    if (url.hostname === "commons.wikimedia.org")
      return Response.json({
        continue: { gsroffset: 24 },
        query: {
          pages: {
            "7": {
              pageid: 7,
              title: "File:Angélique Kidjo 2023.jpg",
              index: 1,
              imageinfo: [
                {
                  thumburl: "https://upload.wikimedia.org/t/7.jpg",
                  descriptionurl:
                    "https://commons.wikimedia.org/wiki/File:A.jpg",
                  mime: "image/jpeg",
                  width: 800,
                  height: 600,
                  extmetadata: {
                    Artist: {
                      value:
                        '<a href="x">Jean Dupont</a><span style="display: none;">Jean Dupont</span>',
                    },
                    LicenseShortName: { value: "CC BY-SA 4.0" },
                  },
                },
              ],
            },
            "8": {
              pageid: 8,
              title: "File:Evil.jpg",
              index: 2,
              imageinfo: [
                { thumburl: "https://evil.example/8.jpg", mime: "image/jpeg" },
              ],
            },
          },
        },
      });
    return pngResponse();
  }) as typeof globalThis.fetch;
  const source = createWikimediaSource({
    cache: memoryImageBankCache(),
    fetch,
  });
  const result = await source.search("Angélique Kidjo", 1, "fr");
  assert.deepEqual(
    result.hits.map((h) => h.id),
    ["wikimedia:7"],
  );
  assert.equal(
    result.hits[0].credit,
    "Jean Dupont · Wikimedia Commons · CC BY-SA 4.0",
  );
  assert.equal(result.hasMore, true);
  assert.ok(!calls.some((u) => u.hostname === "evil.example"));
  assert.ok(agents.every((a) => a?.startsWith("Joumble")));
  assert.equal(commonsText("Unknown&nbsp;author"), "Unknown author");
});

test("Openverse leaves Wikimedia out and names the site of origin", async () => {
  const calls: URL[] = [];
  const fetch = (async (input: URL | string) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname === "/v1/images/")
      return Response.json({
        page_count: 3,
        results: [
          {
            id: "fa0ba856-5515-45c9-948d-60105a15bd2b",
            title: "Baobab",
            creator: "Awa",
            license: "by",
            license_version: "2.0",
            url: "https://live.staticflickr.com/b.jpg",
            thumbnail:
              "https://api.openverse.org/v1/images/fa0ba856-5515-45c9-948d-60105a15bd2b/thumb/",
            foreign_landing_url: "https://www.flickr.com/photos/x/1",
            source: "flickr",
            filetype: "jpg",
          },
        ],
      });
    return pngResponse();
  }) as typeof globalThis.fetch;
  const source = createOpenverseSource({
    cache: memoryImageBankCache(),
    fetch,
  });
  const result = await source.search("baobab", 1, "fr");
  const api = calls.find((u) => u.pathname === "/v1/images/")!;
  assert.equal(api.searchParams.get("excluded_source"), "wikimedia");
  assert.equal(api.searchParams.get("mature"), "false");
  assert.equal(result.hits[0].credit, "Awa · Flickr · CC BY 2.0");
  const image = await source.image("fa0ba856-5515-45c9-948d-60105a15bd2b");
  assert.equal(image.name, "Flickr · Baobab");
  assert.equal(calls.at(-1)!.hostname, "live.staticflickr.com");
  assert.equal(openverseLicense("cc0"), "CC0");
  const flickr = (u: string) => flickrLarge(new URL(u))?.href ?? null;
  assert.equal(
    flickr("https://live.staticflickr.com/25/188273742_eddcf15f0a.jpg"),
    "https://live.staticflickr.com/25/188273742_eddcf15f0a_b.jpg",
  );
  assert.equal(
    flickr("https://farm1.staticflickr.com/25/188273742_eddcf15f0a_z.jpg"),
    "https://farm1.staticflickr.com/25/188273742_eddcf15f0a_b.jpg",
  );
  assert.equal(flickr("https://live.staticflickr.com/25/1_abc_o.jpg"), null);
  assert.equal(flickr("https://example.org/1_abc.jpg"), null);
  assert.equal(openverseLicense("by-nc-sa", "4.0"), "CC BY-NC-SA 4.0");
});

test("a search asks two sources at most, in turn, and imports by provider", async () => {
  const asked: string[] = [];
  const fake = (provider: "pixabay" | "wikimedia" | "openverse") =>
    ({
      provider,
      async search(query, page) {
        asked.push(provider);
        return {
          sources: [provider],
          query,
          page,
          hasMore: provider === "openverse",
          hits: [1, 2].map((n) => ({
            id: `${provider}:${n}`,
            source: provider,
            thumbnail: "",
            description: "",
            author: "",
            pageUrl: "",
            credit: "",
            width: 0,
            height: 0,
          })),
        };
      },
      async image(id) {
        return {
          bytes: new Uint8Array(),
          mime: "image/png",
          name: `${provider} ${id}`,
        };
      },
    }) satisfies ImageBankSource;
  const banks = combineImageBanks([
    fake("openverse"),
    fake("wikimedia"),
    fake("pixabay"),
  ]);
  const result = await banks.search("x", 1, "fr", [
    "wikimedia",
    "openverse",
    "pixabay",
  ]);
  assert.deepEqual(asked, ["wikimedia", "openverse"]);
  assert.deepEqual(
    result.hits.map((h) => h.id),
    ["wikimedia:1", "openverse:1", "wikimedia:2", "openverse:2"],
  );
  assert.equal(result.hasMore, true);
  asked.length = 0;
  await banks.search("x", 1, "fr", ["unknown"]);
  assert.deepEqual(
    asked,
    ["wikimedia", "openverse"],
    "an unknown source falls back to Wikimedia with Openverse",
  );
  // A source over its own quota leaves the others answering.
  const busy = {
    ...fake("openverse"),
    async search(): Promise<never> {
      throw new Error("source_busy");
    },
  } satisfies ImageBankSource;
  const partly = combineImageBanks([busy, fake("wikimedia"), fake("pixabay")]);
  const some = await partly.search("x", 1, "fr", ["openverse", "wikimedia"]);
  assert.deepEqual(some.unavailable, ["openverse"]);
  assert.equal(some.hits.length, 2);
  await assert.rejects(
    partly.search("x", 1, "fr", ["openverse"]),
    /source_busy/,
  );
  assert.equal((await banks.image("wikimedia:42")).name, "wikimedia 42");
  assert.equal((await banks.image("123")).name, "pixabay 123");
  await assert.rejects(banks.image("nowhere:1"), /invalid_payload/);
});
