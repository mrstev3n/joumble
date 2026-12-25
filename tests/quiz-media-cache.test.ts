import { test } from "node:test";
import assert from "node:assert/strict";
import { ImmutableQuizMediaCache } from "../worker/quiz/media-cache.ts";

test("100 authorized media reads coalesce, are immutable to callers and versions are separate", async () => {
  let loads = 0;
  const cache = new ImmutableQuizMediaCache(async (ref) => {
    loads++;
    return { base64: "aGVsbG8=", metadata: { ...ref } };
  });
  const ref = { id: "asset", version: 1 };
  const results = await Promise.all(
    Array.from({ length: 100 }, () => cache.get(ref)),
  );
  assert.equal(loads, 1);
  results[0].metadata.id = "changed";
  assert.equal((await cache.get(ref)).metadata.id, "asset");
  await cache.get({ ...ref, version: 2 });
  assert.equal(loads, 2);
  assert.equal(cache.stats().pending, 0);
});

test("LRU enforces the byte budget, oversize values do not persist, and failures can recover", async () => {
  let loads = 0;
  let failed = true;
  const cache = new ImmutableQuizMediaCache(
    async (ref) => {
      loads++;
      if (ref.id === "failure" && failed) throw new Error("unavailable");
      return ref.id === "large" ? "x".repeat(100) : "x".repeat(10);
    },
    { maxBytes: 30 },
  );
  await cache.get({ id: "a", version: 1 });
  await cache.get({ id: "b", version: 1 });
  await cache.get({ id: "a", version: 1 });
  await cache.get({ id: "c", version: 1 });
  await cache.get({ id: "a", version: 1 });
  assert.equal(loads, 3);
  await cache.get({ id: "b", version: 1 });
  assert.equal(loads, 4);
  assert.ok(cache.stats().bytes <= 30);
  const entries = cache.stats().entries;
  await cache.get({ id: "large", version: 1 });
  assert.equal(cache.stats().entries, entries);
  await assert.rejects(cache.get({ id: "failure", version: 1 }), /unavailable/);
  failed = false;
  await cache.get({ id: "failure", version: 1 });
  assert.ok(cache.stats().bytes <= 30);
});
