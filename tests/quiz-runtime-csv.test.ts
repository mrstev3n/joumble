import { test } from "node:test";
import assert from "node:assert/strict";
import {
  quizCsvCell,
  quizCsvDocument,
} from "../src/features/quiz-control/csv.ts";

test("CSV preserves UTF-8, quotes, separators, multiline cells and exact zero vs missing", () => {
  const csv = quizCsvDocument([
    ["pseudo", "score", "temps"],
    ['Élodie, "bleu" 🚀\néquipe', 0, null],
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"Élodie, ""bleu"" 🚀\néquipe","0",""\r\n$/);
  assert.equal(quizCsvCell(undefined), '""');
  assert.equal(quizCsvCell(false), '"false"');
});

test("CSV treats formula-like untrusted text as literal, including whitespace/control prefixes", () => {
  for (const value of [
    '=HYPERLINK("example")',
    "+1+2",
    "-1+2",
    "@SUM(A1)",
    "  =1+2",
    "\t=1+2",
    "\r\n+SUM(A1)",
    "\u0000=1+2",
    "\uFEFF@SUM(A1)",
    "\u200B=1+2",
    "\u202E+1+2",
  ]) {
    assert.ok(quizCsvCell(value).startsWith("\"'"));
  }
  assert.equal(quizCsvCell("Alex — équipe"), '"Alex — équipe"');
  assert.equal(quizCsvCell(-12), '"-12"');
});
