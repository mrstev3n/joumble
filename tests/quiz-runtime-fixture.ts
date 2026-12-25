import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import { defaultQuizSettings, type QuizSnapshot } from "../shared/quiz.ts";
export function runtimeSnapshot(
  overrides: Partial<QuizSnapshot> = {},
): QuizSnapshot {
  return {
    serverNow: "2026-10-30T12:00:00.000Z",
    role: "organizer",
    session: {
      id: "game",
      code: "QUIZ1234",
      title: "Quiz de démonstration",
      mode: "synchronized-quiz",
      version: 1,
      phase: "question",
      phaseRevision: 3,
      revision: 10,
      contentRevision: 1,
      roundIndex: 0,
      currentQuestionId: "q1",
      questionCount: 2,
      deadline: "2026-10-30T12:00:20.000Z",
      paused: false,
      pauseReason: null,
      remainingMs: null,
      driverId: "host",
      driverEpoch: 1,
      capacity: 100,
      admissionOpen: true,
      interrupted: false,
      effectiveTiming: {
        answerSeconds: 20,
        revealSeconds: 8,
        intermissionSeconds: 4,
        progression: "manual",
      },
      hold: false,
      archivedAt: null,
    },
    question: {
      id: "q1",
      text: "Une question à choix unique ?",
      media: [],
      choices: [
        { id: "a", text: "Choix A", media: [] },
        { id: "b", text: "Choix B", media: [] },
      ],
    },
    correction: null,
    responseCount: 1,
    participantCount: 2,
    leaderboard: [
      { id: "p", name: "Alex", score: 1, correctElapsedMs: 1000, rank: 1 },
      { id: "p2", name: "Béa", score: 1, correctElapsedMs: 1000, rank: 1 },
      { id: "p3", name: "Chloé", score: 0, correctElapsedMs: 0, rank: 3 },
    ],
    participant: {
      id: "p",
      name: "Alex",
      answer: {
        questionId: "q1",
        choiceId: "a",
        revision: 1,
        recordedAt: "2026-10-30T12:00:01.000Z",
        elapsedMs: 1000,
      },
      excluded: false,
    },
    control: {
      canDrive: true,
      participants: [{ id: "p", name: "Alex", excluded: false }],
      timing: {
        settings: defaultQuizSettings,
        overrides: { answerSeconds: 20 },
      },
    },
    ...overrides,
  };
}
export function runtimeLoader(stubs: Record<string, unknown> = {}) {
  const require = createRequire(import.meta.url);
  const cache = new Map<string, { exports: any }>();
  function load(file: string): any {
    for (const [suffix, value] of Object.entries(stubs))
      if (file.endsWith(suffix)) return value;
    if (file.endsWith(".css")) return {};
    if (cache.has(file)) return cache.get(file)!.exports;
    const module = { exports: {} };
    cache.set(file, module);
    const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: file,
    }).outputText;
    new Function("require", "module", "exports", compiled)(
      (specifier: string) =>
        specifier in stubs
          ? stubs[specifier]
          : specifier.startsWith(".")
            ? load(path.resolve(path.dirname(file), specifier))
            : require(specifier),
      module,
      module.exports,
    );
    return module.exports;
  }
  return (file: string) => load(path.resolve(file));
}
export function renderRuntime(file: string, data: QuizSnapshot, locale = "fr") {
  const load = runtimeLoader({
    "/lib/client.ts": {
      appConfig: () => ({ mode: "local" }),
      token: async () => "synthetic",
      ApiError: class extends Error {},
    },
    "/lib/quiz-client.ts": {
      quizCommand: async () => ({}),
      quizMediaBlob: async () => {
        throw new Error("not_loaded_in_static_render");
      },
    },
    "/lib/quiz-session.ts": {
      useQuizSession: () => ({
        data,
        seconds: 20,
        stale: false,
        online: true,
        updatedAt: 1793361600000,
        refresh: async () => data,
      }),
      quizExpected: () => ({}),
    },
  });
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries({
    localStorage: { getItem: () => locale },
    sessionStorage: { getItem: () => null },
    location: {
      origin: "http://127.0.0.1:15173",
      hash: "",
      pathname: "/quiz/screen/game",
      search: "",
    },
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  try {
    const Component = load(file).default;
    const { LocaleProvider } = load("src/lib/i18n.tsx");
    return renderToStaticMarkup(
      React.createElement(
        StaticRouter,
        { location: "/" },
        React.createElement(
          LocaleProvider,
          null,
          React.createElement(Component),
        ),
      ),
    );
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
