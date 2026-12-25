import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openTileCount,
  revealProgress,
} from "../src/features/quiz-projection/image-reveal.ts";

test("the question image uncovers with the server's remaining time and holds during a pause", () => {
  assert.equal(revealProgress(null, 20), 0);
  assert.equal(revealProgress(20, 20), 0);
  assert.equal(revealProgress(10, 20), 0.5);
  assert.equal(revealProgress(0, 20), 1);
  assert.equal(revealProgress(25, 20), 0);
  assert.equal(revealProgress(5, undefined), 0);
});

test("one tile is open at the start and the last one when time is up", () => {
  assert.equal(openTileCount(3, 0), 1);
  assert.equal(openTileCount(3, 0.5), 5);
  assert.equal(openTileCount(3, 1), 9);
  assert.equal(openTileCount(5, 0), 1);
  assert.equal(openTileCount(5, 1), 25);
});
