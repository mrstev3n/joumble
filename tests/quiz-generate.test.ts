import { test } from "node:test";
import assert from "node:assert/strict";
import {
  QUIZ_GENERATE_MATERIAL_MAX,
  quizFromGenerated,
  readQuizGenerateRequest,
} from "../shared/quiz-generate.ts";
import { validateQuizShape } from "../worker/quiz/validation.ts";
import { createApi } from "../worker/api.ts";
import { createSimulatedQuizGenerator } from "../worker/quiz-generate.ts";

test("a generated draft becomes a quiz the engine accepts", () => {
  const quiz = quizFromGenerated(
    {
      title: "Premiers secours",
      description: "Pour l'accueil.",
      questions: [
        {
          kind: "single",
          text: "Numéro d'urgence européen ?",
          explanation: "Le 112 fonctionne partout dans l'Union.",
          choices: [
            { text: "112", correct: true },
            { text: "911", correct: false },
            { text: "999", correct: false },
          ],
        },
        {
          kind: "multiple",
          text: "Signes d'un malaise ?",
          explanation: "",
          choices: [
            { text: "Sueurs", correct: true },
            { text: "Pâleur", correct: true },
            { text: "Faim", correct: false },
          ],
        },
        {
          kind: "truefalse",
          text: "On peut donner à boire à une personne inconsciente.",
          explanation: "Risque d'étouffement.",
          choices: [
            { text: "Vrai", correct: false },
            { text: "Faux", correct: true },
          ],
        },
        // Dropped: no correct answer, and too few choices.
        {
          kind: "single",
          text: "Sans réponse juste",
          explanation: "",
          choices: [
            { text: "A", correct: false },
            { text: "B", correct: false },
          ],
        },
        {
          kind: "single",
          text: "Un seul choix",
          explanation: "",
          choices: [{ text: "A", correct: true }],
        },
      ],
    },
    "fr",
  );
  validateQuizShape(quiz);
  assert.equal(quiz.questions.length, 3);
  const [single, multiple, tf] = quiz.questions;
  assert.equal(single.correctChoiceId, single.choices[0].id);
  assert.equal(multiple.selectionMode, "multiple");
  assert.deepEqual(multiple.correctChoiceIds, [
    multiple.choices[0].id,
    multiple.choices[1].id,
  ]);
  assert.equal(tf.questionType, "truefalse");
  assert.equal(tf.correctChoiceId, tf.choices[1].id);
});

test("generation requests are bounded before reaching Claude", () => {
  const ok = readQuizGenerateRequest({
    step: "plan",
    prompt: "Les volcans",
    count: 13,
  });
  assert.equal(ok.count, 13);
  // The count is the organizer's to leave out.
  readQuizGenerateRequest({ step: "plan", prompt: "Les volcans" });
  assert.equal(ok.locale, "fr");
  for (const bad of [
    null,
    { prompt: "x", count: 5 },
    { step: "plan", prompt: "", count: 10 },
    { step: "plan", prompt: "x", count: 31 },
    { step: "plan", prompt: "x".repeat(2001) },
    { step: "quiz", prompt: "x" },
    { step: "quiz", prompt: "x", plan: { title: "T", items: [] } },
    {
      step: "plan",
      prompt: "",
      material: {
        name: "c.pdf",
        text: "x".repeat(QUIZ_GENERATE_MATERIAL_MAX + 1),
      },
    },
  ])
    assert.throws(() => readQuizGenerateRequest(bad), /invalid_payload/);
});

test("only an organizer may generate, and the draft comes back", async () => {
  const api = createApi({
    config: { configured: true, mode: "local" },
    call: async () => ({}),
    verify: async () => true,
    generateQuiz: createSimulatedQuizGenerator(),
    quiz: {
      service: {} as never,
      resolve: async (token) =>
        token === "org"
          ? { id: "o1", kind: "organizer" }
          : { id: "p1", kind: "participant" },
    },
  });
  const ask = (token: string, body: Record<string, unknown>) =>
    api.request("/api/v1/quiz/generate", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt: "Les volcans", ...body }),
    });
  assert.equal((await ask("guest", { step: "plan" })).status, 403);
  const planned = await ask("org", { step: "plan", count: 4 });
  assert.equal(planned.status, 200);
  const { plan } = (await planned.json()) as {
    plan: { title: string; items: string[] };
  };
  assert.equal(plan.items.length, 4);
  plan.items.push("");
  const written = await ask("org", { step: "quiz", plan });
  assert.equal(written.status, 200);
  const { content } = (await written.json()) as { content: unknown };
  validateQuizShape(content);
  assert.equal(content.questions.length, 5);
  assert.equal(content.title, plan.title);
});

test("the correction page delay is bounded", () => {
  const quiz = (pageSeconds?: number) => {
    const q = quizFromGenerated(
      {
        title: "T",
        description: "",
        questions: [
          {
            kind: "single",
            text: "Q ?",
            explanation: "",
            choices: [
              { text: "A", correct: true },
              { text: "B", correct: false },
            ],
          },
        ],
      },
      "fr",
    );
    if (pageSeconds !== undefined) q.settings.pageSeconds = pageSeconds;
    return q;
  };
  validateQuizShape(quiz());
  validateQuizShape(quiz(2));
  validateQuizShape(quiz(15));
  for (const bad of [1, 16, 3.5])
    assert.throws(() => validateQuizShape(quiz(bad)));
});
