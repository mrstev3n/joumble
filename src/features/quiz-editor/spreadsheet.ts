import {
  QUIZ_HINT_MAX,
  QUIZ_POINTS_MAX,
  type QuizQuestion,
} from "../../../shared/quiz.ts";
import { newChoice, newQuestion } from "./model.ts";

/**
 * Questions pasted from Excel or Google Sheets (tab separated) or read from a
 * CSV file. One row per question:
 * question, answers 1 to 6, correct answer(s), explanation, points, hint.
 */
export const SPREADSHEET_COLUMNS = [
  "Question",
  "Réponse 1",
  "Réponse 2",
  "Réponse 3",
  "Réponse 4",
  "Réponse 5",
  "Réponse 6",
  "Bonne réponse",
  "Explication",
  "Points",
  "Indice",
] as const;

export type SpreadsheetProblem =
  | "missing_text"
  | "too_few_choices"
  | "missing_correct"
  | "unknown_correct"
  | "all_correct"
  | "invalid_points"
  | "too_long";

export interface SpreadsheetResult {
  questions: QuizQuestion[];
  problems: { row: number; problem: SpreadsheetProblem }[];
}

function delimiter(firstLine: string) {
  if (firstLine.includes("\t")) return "\t";
  const count = (c: string) => firstLine.split(c).length - 1;
  return count(";") > count(",") ? ";" : ",";
}

/** RFC 4180 reading: quoted cells may hold the delimiter, quotes and new lines. */
export function readRows(source: string): string[][] {
  const textValue = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const sep = delimiter(textValue.split("\n", 1)[0] ?? "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < textValue.length; i++) {
    const c = textValue[i];
    if (quoted) {
      if (c === '"' && textValue[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows
    .map((r) => r.map((value) => value.trim()))
    .filter((r) => r.some(Boolean));
}

const isHeader = (row: string[]) =>
  /^question/i.test(row[0] ?? "") && /r[ée]ponse|answer/i.test(row[1] ?? "");

/** "2", "B", "1;3", "A et C" select by position; anything else must match an answer. */
function correctIndexes(cell: string, answers: string[]): number[] | null {
  const tokens = cell
    .split(/\s*(?:[;,/+&]|\bet\b|\band\b)\s*/i)
    .map((t) => t.trim())
    .filter(Boolean);
  const byPosition = tokens.map((t) =>
    /^[1-6]$/.test(t)
      ? Number(t) - 1
      : /^[a-f]$/i.test(t)
        ? t.toLowerCase().charCodeAt(0) - 97
        : -1,
  );
  if (tokens.length && byPosition.every((i) => i >= 0 && i < answers.length))
    return [...new Set(byPosition)];
  const wanted = cell.trim().toLowerCase();
  const exact = answers.findIndex((a) => a.toLowerCase() === wanted);
  if (exact >= 0) return [exact];
  const matched = tokens.map((t) =>
    answers.findIndex((a) => a.toLowerCase() === t.toLowerCase()),
  );
  return tokens.length && matched.every((i) => i >= 0)
    ? [...new Set(matched)]
    : null;
}

interface Layout {
  answers: number[];
  correct: number;
  explanation: number;
  points: number;
  hint: number;
}
/** Without a header, the template's order: question, six answers, then the rest. */
const DEFAULT_LAYOUT: Layout = {
  answers: [1, 2, 3, 4, 5, 6],
  correct: 7,
  explanation: 8,
  points: 9,
  hint: 10,
};
/** A header lets a sheet keep fewer answer columns, or put them in another order. */
function headerLayout(header: string[]): Layout {
  const find = (pattern: RegExp) => header.findIndex((h) => pattern.test(h));
  const answers = header
    .map((h, i) => (/^(r[ée]ponse|answer|choix|choice)\s*\d/i.test(h) ? i : -1))
    .filter((i) => i > 0)
    .slice(0, 6);
  return {
    answers: answers.length ? answers : DEFAULT_LAYOUT.answers,
    correct: find(/bonne|correct|juste|right/i),
    explanation: find(/explication|explanation/i),
    points: find(/^points?$/i),
    hint: find(/indice|hint/i),
  };
}

export function parseSpreadsheet(source: string): SpreadsheetResult {
  const rows = readRows(source);
  const questions: QuizQuestion[] = [];
  const problems: SpreadsheetResult["problems"] = [];
  const header = rows.length > 0 && isHeader(rows[0]);
  const layout = header ? headerLayout(rows[0]) : DEFAULT_LAYOUT;
  const offset = header ? 1 : 0;
  rows.slice(offset).forEach((cells, index) => {
    const row = index + offset + 1;
    const at = (i: number) => (i >= 0 ? (cells[i] ?? "") : "");
    const question = at(0);
    const answers = layout.answers.map(at).filter(Boolean);
    const correct = at(layout.correct);
    const explanation = at(layout.explanation);
    const points = at(layout.points);
    const hint = at(layout.hint);
    const fail = (problem: SpreadsheetProblem) =>
      problems.push({ row, problem });
    if (!question) return fail("missing_text");
    if (answers.length < 2) return fail("too_few_choices");
    if (!correct) return fail("missing_correct");
    if (
      question.length > 4000 ||
      explanation.length > 8000 ||
      hint.length > QUIZ_HINT_MAX ||
      answers.some((a) => a.length > 2000)
    )
      return fail("too_long");
    const keys = correctIndexes(correct, answers);
    if (!keys) return fail("unknown_correct");
    if (keys.length > 1 && keys.length === answers.length)
      return fail("all_correct");
    const pointValue = points ? Number(points) : 1;
    if (
      !Number.isInteger(pointValue) ||
      pointValue < 1 ||
      pointValue > QUIZ_POINTS_MAX
    )
      return fail("invalid_points");
    const multiple = keys.length > 1;
    const q = newQuestion({
      selectionMode: multiple ? "multiple" : "single",
      mediaMode: "text",
    });
    q.text = question;
    q.choices = answers.map((a) => ({ ...newChoice(), text: a }));
    if (multiple) q.correctChoiceIds = keys.map((k) => q.choices[k].id);
    else q.correctChoiceId = q.choices[keys[0]].id;
    q.explanation = explanation;
    if (pointValue > 1) q.points = pointValue;
    if (hint) q.hint = hint;
    questions.push(q);
  });
  return { questions, problems };
}

/** A filled example the organizer downloads, opens in a spreadsheet and completes. */
export function spreadsheetTemplate() {
  const rows = [
    [...SPREADSHEET_COLUMNS],
    [
      "Quelle est la capitale du Bénin ?",
      "Cotonou",
      "Porto-Novo",
      "Parakou",
      "",
      "",
      "",
      "2",
      "Porto-Novo est la capitale officielle ; Cotonou est le siège du gouvernement.",
      "1",
      "",
    ],
    [
      "Lesquels sont des nombres premiers ?",
      "2",
      "4",
      "7",
      "9",
      "",
      "",
      "A;C",
      "",
      "2",
      "Un nombre premier n’a que deux diviseurs.",
    ],
  ];
  const cell = (v: string) =>
    /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}
