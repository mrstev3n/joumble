import assert from "node:assert/strict";
import test from "node:test";
import { pickUpList } from "../src/features/organizer-space/pick-up.ts";
import type { CatalogItem } from "../src/features/organizer-space/data.ts";

const item = (key: string, status: CatalogItem["status"], draftId?: string) =>
  ({ key, status, draftId }) as CatalogItem;

test("an incomplete saved quiz is listed once in To pick up", () => {
  const list = pickUpList([
    item("quiz:a", "draft"),
    item("draft:b", "draft", "b"),
    item("challenge:c", "ready"),
    item("quiz:d", "archived"),
  ]);
  assert.deepEqual(
    list.map((i) => i.key),
    ["quiz:a", "draft:b", "challenge:c"],
  );
});
