import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QuizDetailedResults } from "../shared/quiz.ts";
import { quizResultsCsv } from "../src/features/quiz-control/results.ts";
import {
  runtimeLoader,
  runtimeSnapshot,
  renderRuntime,
} from "./quiz-runtime-fixture.ts";
function results(): QuizDetailedResults {
  return {
    serverNow: "2026-10-30T12:00:00.000Z",
    session: {
      id: "game",
      title: "Quiz fictif",
      phase: "finished",
      interrupted: false,
      contentRevision: 1,
    },
    rounds: [
      {
        questionId: "q1",
        number: 1,
        text: "Question révélée",
        cancelled: true,
      },
    ],
    participants: [
      {
        id: "p1",
        name: '=HYPERLINK("example")',
        excluded: true,
        score: 0,
        correctElapsedMs: 0,
        rank: null,
        answers: [
          {
            questionId: "q1",
            choiceId: "b",
            choiceText: "",
            choiceLabel: "B · Carré bleu",
            status: "cancelled",
            score: 0,
            elapsedMs: 1400,
            recordedAt: "2026-10-30T11:59:00.000Z",
            revision: 2,
          },
        ],
      },
    ],
  };
}
test("detailed results export keeps revealed rounds, excluded history and explicit zeros without unknown fields", () => {
  const data = results();
  Object.assign(data, {
    secret: "never-export-me",
    projectionToken: "never-export-a-lease",
  });
  data.participants[0].answers.push({
    ...data.participants[0].answers[0],
    questionId: "future",
    choiceText: "future-answer-never-export",
  });
  const csv = quizResultsCsv(data);
  assert.match(csv, /"'\=HYPERLINK\(""example""\)"/);
  assert.match(csv, /"true","","0","0"/);
  assert.match(
    csv,
    /"1","q1","Question révélée","true","b","B · Carré bleu","","cancelled","0","1400"/,
  );
  assert.doesNotMatch(csv, /never-export|future-answer/);
  data.rounds = [];
  const empty = quizResultsCsv(data);
  assert.match(empty, /Quiz fictif/);
  assert.doesNotMatch(empty, /Question révélée|Carré bleu/);
});
test("multiple-answer CSV retains every selected ID in one round", () => {
  const data = results();
  Object.assign(data.participants[0].answers[0], {
    choiceIds: ["a", "c"],
    choiceLabel: "A · Rouge, C · Bleu",
    choiceId: "a",
  });
  assert.match(quizResultsCsv(data), /"a \| c","A · Rouge, C · Bleu"/);
});
test("detailed result table presents excluded status, cancellation and absence of rank honestly", () => {
  const load = runtimeLoader({
    "/lib/client.ts": { ApiError: class extends Error {} },
  });
  const { QuizResultsTable } = load(
    "src/features/quiz-control/QuizResults.tsx",
  );
  const html = renderToStaticMarkup(
    React.createElement(QuizResultsTable, { data: results() }),
  );
  assert.match(html, /Résultats par participant/);
  assert.match(html, /Question annulée/);
  assert.match(html, /B · Carré bleu/);
  assert.match(html, /<td>Indisponible<\/td>/);
  const legacy = results();
  const answer = legacy.participants[0].answers[0];
  answer.choiceId = "internal-choice-key";
  answer.choiceIds = ["internal-choice-key"];
  answer.choiceText = null;
  answer.choiceLabel = null;
  const fallback = renderToStaticMarkup(
    React.createElement(QuizResultsTable, { data: legacy }),
  );
  assert.match(fallback, /Libellé indisponible/);
  assert.doesNotMatch(fallback, /internal-choice-key/);
  assert.match(html, /tabindex="0"/);
});
test("console offers private details only with results permission and allows the driver to reopen admissions during play", () => {
  const data = runtimeSnapshot();
  data.session.phase = "finished";
  data.control!.canViewResults = false;
  assert.doesNotMatch(
    renderRuntime("src/features/quiz-control/QuizControl.tsx", data),
    /Consulter les résultats détaillés/,
  );
  data.control!.canViewResults = true;
  assert.match(
    renderRuntime("src/features/quiz-control/QuizControl.tsx", data),
    /Consulter les résultats détaillés/,
  );
  data.session.phase = "question";
  data.session.admissionOpen = false;
  const active = renderRuntime(
    "src/features/quiz-control/QuizControl.tsx",
    data,
  );
  assert.match(active, /Ouvrir les nouvelles admissions/);
  assert.match(active, /pendant la partie/);
  data.session.phase = "lobby";
  assert.match(
    renderRuntime("src/features/quiz-control/QuizControl.tsx", data),
    /Ouvrir les nouvelles admissions/,
  );
});
test("export rechecks server permission and clears cached details after revocation", async () => {
  const states: any[] = [];
  const refs: any[] = [];
  let stateIndex = 0,
    refIndex = 0;
  const hooks = {
    ...React,
    useState: (initial: any) => {
      const index = stateIndex++;
      if (!(index in states))
        states[index] = typeof initial === "function" ? initial() : initial;
      return [
        states[index],
        (value: any) => {
          states[index] =
            typeof value === "function" ? value(states[index]) : value;
        },
      ];
    },
    useRef: (initial: any) => {
      const index = refIndex++;
      return (refs[index] ||= { current: initial });
    },
    useEffect: () => {},
  };
  let reads = 0;
  class ApiError extends Error {
    code = "forbidden";
    status = 403;
  }
  const load = runtimeLoader({
    react: hooks,
    "/lib/i18n.tsx": {
      useLocale: () => ({ locale: "fr", t: (fr: string) => fr }),
    },
    "/lib/quiz-client.ts": {
      quizGet: async () => {
        reads++;
        if (reads === 1) return results();
        throw new ApiError();
      },
    },
    "/lib/client.ts": { ApiError },
  });
  const { QuizResults } = load("src/features/quiz-control/QuizResults.tsx");
  const tree = () => {
    stateIndex = 0;
    refIndex = 0;
    return QuizResults({ sessionId: "game" });
  };
  const find = (node: any, text: string): any => {
    if (!node || typeof node !== "object") return;
    if (node.props?.children === text) return node;
    for (const child of [node.props?.children].flat(Infinity)) {
      const found = find(child, text);
      if (found) return found;
    }
  };
  const initial = tree();
  find(initial, "Consulter les résultats détaillés").props.onClick();
  find(initial, "Consulter les résultats détaillés").props.onClick();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(reads, 1);
  assert.equal(find(tree(), "Exporter en CSV").props.disabled, false);
  find(tree(), "Exporter en CSV").props.onClick();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(reads, 2);
  assert.equal(find(tree(), "Exporter en CSV").props.disabled, true);
  assert.equal(states[0], undefined);
  assert.ok(states[1] instanceof ApiError);
});
