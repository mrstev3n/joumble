import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSpreadsheet,
  readRows,
  spreadsheetTemplate,
} from "../src/features/quiz-editor/spreadsheet.ts";
import {
  quizLaunchIssues,
  validateQuizShape,
} from "../worker/quiz/validation.ts";
import { multipleChoiceKeyIssue, defaultQuizSettings } from "../shared/quiz.ts";

test("a paste from a spreadsheet becomes questions, header skipped", () => {
  const paste = [
    "Question\tRéponse 1\tRéponse 2\tRéponse 3\tRéponse 4\tRéponse 5\tRéponse 6\tBonne réponse\tExplication\tPoints\tIndice",
    "Capitale du Bénin ?\tCotonou\tPorto-Novo\tParakou\t\t\t\tPorto-Novo\tOfficielle.\t3\tSur la lagune",
    "Nombres pairs ?\t1\t2\t3\t4\t\t\tB et D",
  ].join("\n");
  const { questions, problems } = parseSpreadsheet(paste);
  assert.deepEqual(problems, []);
  assert.equal(questions.length, 2);
  const [first, second] = questions;
  assert.equal(first.text, "Capitale du Bénin ?");
  assert.equal(first.choices.length, 3);
  assert.equal(first.correctChoiceId, first.choices[1].id);
  assert.equal(first.points, 3);
  assert.equal(first.hint, "Sur la lagune");
  assert.equal(second.selectionMode, "multiple");
  assert.deepEqual(second.correctChoiceIds, [
    second.choices[1].id,
    second.choices[3].id,
  ]);
  assert.equal(multipleChoiceKeyIssue(second), undefined);
  assert.equal(second.points, undefined);
});

test("a header lets a sheet keep only the answer columns it uses", () => {
  const { questions, problems } = parseSpreadsheet(
    [
      "Question;Réponse 1;Réponse 2;Réponse 3;Bonne réponse;Points",
      "Pattes d’une araignée ?;6;8;10;B;2",
    ].join("\n"),
  );
  assert.deepEqual(problems, []);
  assert.equal(questions[0].choices.length, 3);
  assert.equal(questions[0].correctChoiceId, questions[0].choices[1].id);
  assert.equal(questions[0].points, 2);
});

test("CSV cells may be quoted and hold separators and line breaks", () => {
  assert.deepEqual(readRows('a;"b;c";"d ""e"""\r\n"f\ng";h'), [
    ["a", "b;c", 'd "e"'],
    ["f\ng", "h"],
  ]);
  assert.deepEqual(readRows("x,y,z\n1,2,3"), [
    ["x", "y", "z"],
    ["1", "2", "3"],
  ]);
});

test("faulty rows are reported with their line and skipped", () => {
  const { questions, problems } = parseSpreadsheet(
    [
      "Sans réponse\tOui\t\t\t\t\t\t1",
      "\tA\tB\t\t\t\t\t1",
      "Clé inconnue\tA\tB\t\t\t\t\tZ",
      "Tout juste\tA\tB\t\t\t\t\t1;2",
      "Points\tA\tB\t\t\t\t\t1\t\t12",
      "Sans clé\tA\tB",
      "Bonne\tA\tB\t\t\t\t\tb",
    ].join("\n"),
  );
  assert.deepEqual(problems, [
    { row: 1, problem: "too_few_choices" },
    { row: 2, problem: "missing_text" },
    { row: 3, problem: "unknown_correct" },
    { row: 4, problem: "all_correct" },
    { row: 5, problem: "invalid_points" },
    { row: 6, problem: "missing_correct" },
  ]);
  assert.equal(questions.length, 1);
  assert.equal(questions[0].correctChoiceId, questions[0].choices[1].id);
});

test("the downloadable template imports cleanly and passes validation", () => {
  const { questions, problems } = parseSpreadsheet(spreadsheetTemplate());
  assert.deepEqual(problems, []);
  assert.equal(questions.length, 2);
  const content = {
    mode: "synchronized-quiz" as const,
    version: 1 as const,
    title: "Import",
    description: "",
    settings: { ...defaultQuizSettings },
    questions,
  };
  assert.doesNotThrow(() => validateQuizShape(content));
  assert.deepEqual(quizLaunchIssues(content), []);
});
