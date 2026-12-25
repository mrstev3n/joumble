import {
  defaultQuizSettings,
  type QuizChoice,
  type QuizContent,
  type QuizQuestion,
} from "./quiz.ts";

/**
 * Quiz generation, in two steps. The organizer describes the need (a request,
 * course material, or both); Claude proposes a plan the organizer edits; the
 * quiz is then written from that plan and opens in the editor for review.
 * Nothing is launched without the organizer reading it first.
 */
export const QUIZ_GENERATE_COUNT_MIN = 1;
export const QUIZ_GENERATE_COUNT_MAX = 30;
export const QUIZ_GENERATE_PROMPT_MAX = 2_000;
/**
 * Course material is sent as plain text only: the browser extracts the text
 * of a PDF and drops its images and drawings, which would cost far more to
 * read than the words. About 10,000 tokens at most, a fraction of a cent. A
 * longer document is refused whole rather than half read.
 */
export const QUIZ_GENERATE_MATERIAL_MAX = 40_000;
export const QUIZ_PLAN_ITEM_MAX = 300;

export interface QuizPlan {
  title: string;
  /** One line per question: what it checks. */
  items: string[];
}

export interface QuizGenerateRequest {
  step: "plan" | "quiz";
  prompt: string;
  /** The organizer's idea of the count; absent lets Claude propose one. */
  count?: number;
  locale: "fr" | "en";
  material?: { name: string; text: string };
  /** Required for the quiz step: the plan as the organizer left it. */
  plan?: QuizPlan;
}

export const quizPlanSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "items"],
  properties: {
    title: { type: "string" },
    items: { type: "array", items: { type: "string" } },
  },
} as const;

/** What Claude must return: questions with choices, nothing about layout. */
export interface QuizGenerated {
  title: string;
  description: string;
  questions: {
    kind: "single" | "multiple" | "truefalse";
    text: string;
    explanation: string;
    choices: { text: string; correct: boolean }[];
  }[];
}

export const quizGeneratedSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "questions"],
  properties: {
    title: { type: "string" },
    description: { type: "string" },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "text", "explanation", "choices"],
        properties: {
          kind: { type: "string", enum: ["single", "multiple", "truefalse"] },
          text: { type: "string" },
          explanation: { type: "string" },
          choices: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["text", "correct"],
              properties: {
                text: { type: "string" },
                correct: { type: "boolean" },
              },
            },
          },
        },
      },
    },
  },
} as const;

const validCount = (n: unknown): n is number =>
  Number.isInteger(n) &&
  (n as number) >= QUIZ_GENERATE_COUNT_MIN &&
  (n as number) <= QUIZ_GENERATE_COUNT_MAX;

/** Keeps a plan Claude proposed within what the quiz step accepts. */
export function boundedPlan(plan: QuizPlan): QuizPlan {
  return {
    title: clip(plan.title, 200),
    items: (plan.items ?? [])
      .map((item) => clip(item, QUIZ_PLAN_ITEM_MAX))
      .filter(Boolean)
      .slice(0, QUIZ_GENERATE_COUNT_MAX),
  };
}

/** Checks what the organizer sends before anything reaches Claude. */
export function readQuizGenerateRequest(value: unknown): QuizGenerateRequest {
  const bad = () => {
    throw new Error("invalid_payload");
  };
  if (!value || typeof value !== "object") bad();
  const v = value as Record<string, unknown>;
  const step = v.step === "quiz" ? "quiz" : v.step === "plan" ? "plan" : bad();
  const prompt = typeof v.prompt === "string" ? v.prompt.trim() : "";
  if (prompt.length > QUIZ_GENERATE_PROMPT_MAX) bad();
  if (v.count !== undefined && !validCount(v.count)) bad();
  const locale = v.locale === "en" ? "en" : "fr";
  let material: QuizGenerateRequest["material"];
  if (v.material !== undefined) {
    const m = v.material as Record<string, unknown>;
    if (
      !m ||
      typeof m.name !== "string" ||
      typeof m.text !== "string" ||
      m.text.length > QUIZ_GENERATE_MATERIAL_MAX
    )
      bad();
    const text = String(m.text).trim();
    if (text) material = { name: String(m.name).slice(0, 200), text };
  }
  if (!prompt && !material) bad();
  let plan: QuizPlan | undefined;
  if (step === "quiz") {
    const raw = v.plan as Record<string, unknown> | undefined;
    if (
      !raw ||
      typeof raw.title !== "string" ||
      !Array.isArray(raw.items) ||
      !raw.items.every((item) => typeof item === "string") ||
      raw.items.some((item) => (item as string).length > QUIZ_PLAN_ITEM_MAX) ||
      !validCount(raw.items.length) ||
      raw.title.length > 200
    )
      bad();
    plan = {
      title: String(raw!.title).trim(),
      items: (raw!.items as string[]).map((item) => item.trim()),
    };
  }
  return {
    step: step as "plan" | "quiz",
    prompt,
    ...(v.count !== undefined ? { count: v.count as number } : {}),
    locale,
    ...(material ? { material } : {}),
    ...(plan ? { plan } : {}),
  };
}

const clip = (s: unknown, max: number) =>
  typeof s === "string" ? s.trim().slice(0, max) : "";

/**
 * Turns Claude's answer into a quiz the engine accepts. Questions that cannot
 * be played (no correct answer, too few choices) are dropped rather than
 * repaired by guessing.
 */
export function quizFromGenerated(
  output: QuizGenerated,
  locale: "fr" | "en",
): QuizContent {
  const questions: QuizQuestion[] = [];
  for (const g of output.questions ?? []) {
    const text = clip(g.text, 4000);
    if (!text) continue;
    const truefalse = g.kind === "truefalse";
    let raw = (g.choices ?? [])
      .map((c) => ({ text: clip(c.text, 2000), correct: Boolean(c.correct) }))
      .filter((c) => c.text)
      .slice(0, truefalse ? 2 : 6);
    if (truefalse && raw.length !== 2) {
      const right = raw.find((c) => c.correct);
      const yes = locale === "en" ? "True" : "Vrai";
      const no = locale === "en" ? "False" : "Faux";
      const isTrue = right ? /^(vrai|true)$/i.test(right.text) : true;
      raw = [
        { text: yes, correct: isTrue },
        { text: no, correct: !isTrue },
      ];
    }
    const correct = raw.filter((c) => c.correct).length;
    if (raw.length < 2 || correct === 0) continue;
    const multiple = !truefalse && (g.kind === "multiple" || correct > 1);
    const choices: QuizChoice[] = raw.map((c) => ({
      id: crypto.randomUUID(),
      text: c.text,
      media: [],
      explanation: "",
      explanationMedia: [],
    }));
    const rightIds = choices.filter((_, i) => raw[i].correct).map((c) => c.id);
    questions.push({
      id: crypto.randomUUID(),
      ...(truefalse ? { questionType: "truefalse" as const } : {}),
      ...(multiple ? { selectionMode: "multiple" as const } : {}),
      internalTitle: "",
      text,
      media: [],
      choices,
      correctChoiceId: multiple ? null : rightIds[0],
      ...(multiple ? { correctChoiceIds: rightIds } : {}),
      explanation: clip(g.explanation, 8000),
      explanationMedia: [],
      timing: {},
    });
  }
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: clip(output.title, 200),
    description: clip(output.description, 4000),
    settings: { ...defaultQuizSettings },
    questions: questions.slice(0, 100),
  };
}
