import Anthropic from "@anthropic-ai/sdk";
import {
  boundedPlan,
  quizFromGenerated,
  quizGeneratedSchema,
  quizPlanSchema,
  type QuizGenerateRequest,
  type QuizGenerated,
  type QuizPlan,
} from "../shared/quiz-generate.ts";
import type { QuizContent } from "../shared/quiz.ts";
import { validateQuizShape } from "./quiz/validation.ts";

export type QuizGenerateResult = { plan: QuizPlan } | { content: QuizContent };
export type QuizGenerator = (
  request: QuizGenerateRequest,
) => Promise<QuizGenerateResult>;

const ROLE = `You help trainers prepare live quizzes for Joumble, a tool they use in workshops and classes. The organizer reviews and edits everything you write before using it.`;

const PLAN_SYSTEM = `${ROLE}

Propose a plan for the quiz: a short title and one line per question saying what that question checks (a concept, a fact, a step, a common mistake). Cover the important points of the material in a sensible order and avoid two lines checking the same thing. If the organizer gave a number of questions, propose exactly that many. Otherwise choose what the material supports: usually 5 to 12, never more than 30. If the request is vague, read it charitably and plan for the most likely audience. Each line stays under 120 characters. Write in the language requested.`;

const QUIZ_SYSTEM = `${ROLE}

Write the quiz from the plan: one question per plan line, in the same order. Questions check understanding, not trivia about wording. Each has one clear correct reading. Use "single" for one correct answer among 3 or 4 choices, "multiple" only when several answers are genuinely correct, and "truefalse" for a statement to judge (its two choices are the words for true and false, one of them correct). Wrong choices are plausible to someone who skimmed the material, never jokes. Keep questions under 200 characters and choices under 90, so they read well on a projected screen and a phone.

The explanation is shown after the answer: one or two sentences saying why the right answer is right, drawn from the material.

Base every question on the material provided. If there is only a short request, use well established knowledge on that subject and avoid facts that may have changed recently. Write in the language requested. The description is one sentence for the organizer.`;

function userText(r: QuizGenerateRequest) {
  const language = r.locale === "en" ? "English" : "French";
  const parts = [`Language: ${language}.`];
  if (r.material)
    parts.push(
      `The course material, as text extracted from "${r.material.name}":\n<material>\n${r.material.text}\n</material>`,
    );
  else parts.push("There is no course material, only the request below.");
  if (r.prompt)
    parts.push(`The organizer's request:\n<request>\n${r.prompt}\n</request>`);
  if (r.step === "plan")
    parts.push(
      r.count
        ? `Plan exactly ${r.count} questions.`
        : "Choose the number of questions.",
    );
  else if (r.plan)
    parts.push(
      `The plan the organizer approved, titled "${r.plan.title}". Write ${r.plan.items.length} questions, one per line; an empty line means a question of your choice:\n<plan>\n${r.plan.items
        .map((item, i) => `${i + 1}. ${item}`)
        .join("\n")}\n</plan>`,
    );
  return parts.join("\n\n");
}

/** Calls Claude through the official SDK. The key never leaves the Worker. */
export function createClaudeQuizGenerator(options: {
  apiKey: string;
  model?: string;
}): QuizGenerator {
  const client = new Anthropic({ apiKey: options.apiKey, maxRetries: 1 });
  // Claude Haiku 5.5: Steven's budget is about 0.50 USD a month, and a plan
  // plus a ten question quiz cost well under a cent with it.
  const model = options.model || "claude-haiku-5-5";
  const ask = async (
    system: string,
    schema: Record<string, unknown>,
    request: QuizGenerateRequest,
    maxTokens: number,
  ) => {
    let message: Anthropic.Message;
    try {
      message = await client.messages
        .stream({
          model,
          max_tokens: maxTokens,
          output_config: {
            effort: "low",
            format: { type: "json_schema", schema },
          },
          system,
          messages: [{ role: "user", content: userText(request) }],
        })
        .finalMessage();
    } catch (error) {
      if (error instanceof Anthropic.RateLimitError)
        throw new Error("rate_limited");
      if (error instanceof Anthropic.BadRequestError)
        throw new Error("generation_rejected");
      throw new Error("generation_failed");
    }
    if (message.stop_reason === "refusal")
      throw new Error("generation_refused");
    if (message.stop_reason === "max_tokens")
      throw new Error("generation_failed");
    return message.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
  };
  return async (request) => {
    if (request.step === "plan")
      return {
        plan: planFromText(
          await ask(PLAN_SYSTEM, quizPlanSchema, request, 3000),
        ),
      };
    // About 350 tokens a question with its choices and explanation, plus
    // room for brief thinking; the cap also bounds the bill.
    const count = request.plan?.items.length ?? 10;
    return {
      content: quizFromText(
        await ask(
          QUIZ_SYSTEM,
          quizGeneratedSchema,
          request,
          2000 + 450 * count,
        ),
        request.locale,
        request.plan?.title,
      ),
    };
  };
}

function planFromText(text: string): QuizPlan {
  let plan: QuizPlan;
  try {
    plan = boundedPlan(JSON.parse(text) as QuizPlan);
  } catch {
    throw new Error("generation_failed");
  }
  if (!plan.items.length) throw new Error("generation_failed");
  return plan;
}

/** Shared by the real generator and the local bench's simulated one. */
export function quizFromText(
  text: string,
  locale: "fr" | "en",
  title?: string,
): QuizContent {
  let output: QuizGenerated;
  try {
    output = JSON.parse(text) as QuizGenerated;
  } catch {
    throw new Error("generation_failed");
  }
  if (title?.trim()) output.title = title;
  const quiz = quizFromGenerated(output, locale);
  if (!quiz.questions.length) throw new Error("generation_failed");
  validateQuizShape(quiz);
  return quiz;
}

/** The local bench: fixed answers, so the whole path runs without a key. */
export function createSimulatedQuizGenerator(): QuizGenerator {
  return async (request) => {
    await new Promise((r) => setTimeout(r, 600));
    const en = request.locale === "en";
    const subject =
      request.material?.name || request.prompt.slice(0, 60) || "?";
    if (request.step === "plan")
      return {
        plan: {
          title: (en ? "Simulated quiz: " : "Quiz simulé : ") + subject,
          items: Array.from(
            { length: request.count ?? 6 },
            (_, i) =>
              (en ? "Simulated point " : "Point simulé ") +
              (i + 1) +
              " : " +
              subject,
          ),
        },
      };
    const items = request.plan?.items ?? [];
    const questions: QuizGenerated["questions"] = items.map((item, i) =>
      i % 3 === 2
        ? {
            kind: "truefalse",
            text: item || (en ? "Statement " : "Affirmation ") + (i + 1),
            explanation: en ? "Simulated explanation." : "Explication simulée.",
            choices: [
              { text: en ? "True" : "Vrai", correct: true },
              { text: en ? "False" : "Faux", correct: false },
            ],
          }
        : {
            kind: i % 3 === 1 ? "multiple" : "single",
            text: item || "Question " + (i + 1),
            explanation: en ? "Simulated explanation." : "Explication simulée.",
            choices: [
              { text: "A", correct: true },
              { text: "B", correct: i % 3 === 1 },
              { text: "C", correct: false },
              { text: "D", correct: false },
            ],
          },
    );
    return {
      content: quizFromText(
        JSON.stringify({
          title: subject,
          description: en
            ? "Generated on the local bench without calling Claude."
            : "Généré au banc local sans appeler Claude.",
          questions,
        }),
        request.locale,
        request.plan?.title,
      ),
    };
  };
}
