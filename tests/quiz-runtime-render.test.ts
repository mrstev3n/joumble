import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availableQuizCommands } from "../src/features/quiz-control/commands.ts";
import {
  runtimeSnapshot,
  renderRuntime,
  runtimeLoader,
} from "./quiz-runtime-fixture.ts";

test("quiz runtime controls follow actual phase, pause and conductor", () => {
  const data = runtimeSnapshot();
  assert.deepEqual(availableQuizCommands(data), [
    "pause",
    "close_question",
    "cancel_question",
    "stop",
  ]);
  data.session.paused = true;
  assert.deepEqual(availableQuizCommands(data), ["resume", "stop"]);
  data.session.paused = false;
  data.session.phase = "reveal";
  assert.ok(availableQuizCommands(data).includes("next"));
  data.session.hold = true;
  assert.ok(availableQuizCommands(data).includes("release_hold"));
  assert.ok(!availableQuizCommands(data).includes("hold"));
  data.control!.canDrive = false;
  assert.deepEqual(availableQuizCommands(data), ["claim_driver"]);
  data.control!.canClaimDriver = false;
  assert.deepEqual(availableQuizCommands(data), []);
  data.control!.canDrive = true;
  data.session.phase = "results";
  assert.ok(availableQuizCommands(data).includes("release_hold"));
  data.session.phase = "finished";
  assert.deepEqual(availableQuizCommands(data), []);
});
test("quiz console renders real durations, exceptions and shared pause controls", () => {
  const html = renderRuntime(
    "src/features/quiz-control/QuizControl.tsx",
    runtimeSnapshot(),
  );
  assert.match(html, /20 s · exception/);
  assert.match(html, /8 s · hérité/);
  assert.match(html, /Mettre en pause commune/);
  assert.match(html, /Ouvrir la projection désignée/);
  assert.doesNotMatch(html, /Maintenir la correction/);
});
test("quiz projection renders exact tied ranks and full names without ordinal substitution", () => {
  const data = runtimeSnapshot();
  data.session.phase = "results";
  data.question = null;
  data.leaderboard[0].name =
    "Élodie — équipe de conception et prototypage très très long 🚀";
  const html = renderRuntime(
    "src/features/quiz-projection/QuizProjection.tsx",
    data,
  );
  assert.match(html, /Rang 1/);
  assert.match(html, /Rang 3/);
  assert.match(html, /1 bonne réponse/);
  assert.doesNotMatch(html, /1 bonnes réponses/);
  assert.doesNotMatch(html, /Rang 2/);
  assert.match(html, /Élodie — équipe de conception/);
  assert.match(html, /égalité complète partage le rang/);
});
test("projection follows room admissions and protects hidden participant names", () => {
  const data = runtimeSnapshot({ role: "projection" });
  const screen = "src/features/quiz-projection/QuizProjection.tsx";
  for (const phase of [
    "lobby",
    "countdown",
    "question",
    "reveal",
    "intermission",
    "results",
    "finished",
  ] as const) {
    data.session.phase = phase;
    data.session.admissionOpen = true;
    const markup = renderRuntime(screen, data);
    assert.match(markup, new RegExp('data-phase="' + phase + '"'));
    assert.match(
      markup,
      phase === "lobby" ? /data-theme="light"/ : /data-theme="dark"/,
    );
    if (phase === "results" || phase === "finished")
      assert.doesNotMatch(markup, /projection-qr/);
    else assert.match(markup, /projection-qr/);
    data.session.admissionOpen = false;
    assert.doesNotMatch(renderRuntime(screen, data), /projection-qr/);
  }
  data.session.phase = "lobby";
  data.session.admissionOpen = true;
  data.session.capacity = data.participantCount;
  const full = renderRuntime(screen, data);
  assert.match(full, /La salle est complète/);
  assert.doesNotMatch(full, /projection-qr/);
  data.session.leaderboardVisible = false;
  const hidden = renderRuntime(screen, data);
  assert.match(hidden, /2 participants/);
  assert.doesNotMatch(hidden, /Alex|Chloé/);
});

test("quiz public question rendering has no correction before reveal and supports EN", () => {
  const data = runtimeSnapshot();
  data.question!.text =
    "Question multilingue العربية Français 🚀 " +
    "Une question longue. ".repeat(30);
  const html = renderRuntime(
    "src/features/quiz-projection/QuizProjection.tsx",
    data,
    "en",
  );
  assert.match(html, /Question multilingue/);
  assert.match(html, /answers received/);
  assert.doesNotMatch(html, /The correct answer/);
  assert.doesNotMatch(html, /elapsedMs|correctChoiceId|recordedAt/);
  data.session.phase = "reveal";
  data.correction = {
    correctChoiceId: "b",
    explanation: "Explication autorisée après révélation",
    explanationMedia: [],
    choices: [],
    cancelled: false,
  };
  const reveal = renderRuntime(
    "src/features/quiz-projection/QuizProjection.tsx",
    data,
    "en",
  );
  assert.match(reveal, /The correct answer/);
  assert.match(reveal, /Explication autorisée/);
});
test("quiz participant states preserve recovery and explain the last recorded choice", () => {
  const html = renderRuntime(
    "src/features/quiz-play/QuizPlay.tsx",
    runtimeSnapshot({ role: "participant" }),
  );
  assert.doesNotMatch(html, /Choix confirmé :|Aucun choix/);
  assert.match(html, /dernier choix enregistré/);
  assert.match(html, /aria-pressed="false"/);
  assert.match(html, /Revenir à l’entrée/);
  const data = runtimeSnapshot();
  data.session.paused = true;
  data.session.remainingMs = 18000;
  const paused = renderRuntime("src/features/quiz-play/QuizPlay.tsx", data);
  assert.match(paused, /Pause commune/);
  assert.match(paused, /disabled=""/);
});
test("quiz lobby identifies the participant and respects the visible roster", () => {
  const data = runtimeSnapshot({ role: "participant" });
  data.session.phase = "lobby";
  data.question = null;
  data.participantCount = 8;
  const player = "src/features/quiz-play/QuizPlay.tsx";
  const visible = renderRuntime(player, data);
  assert.match(visible, /Participants dans le salon/);
  assert.match(visible, /Béa/);
  assert.match(visible, /aria-current="true"[^]*?Vous/);
  assert.match(visible, /\+5 autres/);
  data.session.leaderboardVisible = false;
  const hidden = renderRuntime(player, data);
  assert.doesNotMatch(hidden, /Participants dans le salon|Béa/);
  assert.match(hidden, /<dt>Participants<\/dt><dd>8<\/dd>/);
});
test("quiz countdown uses server time and freezes exactly during shared pause", () => {
  const load = runtimeLoader({
    "/quiz-client.ts": {},
    "/lib/client.ts": { ApiError: class extends Error {} },
  });
  const { quizRemaining, quizExpected } = load("src/lib/quiz-session.ts");
  const data = runtimeSnapshot();
  assert.equal(quizRemaining(data, 1500), 19);
  assert.equal(quizRemaining(data, 99999), 0);
  data.session.paused = true;
  data.session.remainingMs = 17001;
  assert.equal(quizRemaining(data, 99999), 18);
  data.session.phase = "intermission";
  data.question = null;
  assert.equal(quizExpected(data).questionId, "q1");
});
test("quiz routes are additive and legacy routes remain present", () => {
  const app = readFileSync("src/App.tsx", "utf8");
  for (const route of [
    "/app/session/:key",
    "/join/:code?",
    "/play/:key",
    "/screen/:key",
    "/app/quiz/new",
    "/app/quiz/edit/:id",
    "/app/quiz/prepare/:key",
    "/app/quiz/session/:key",
    "/quiz/join/:code?",
    "/quiz/play/:key",
    "/quiz/screen/:key",
  ])
    assert.ok(app.includes(`path="${route}"`), route);
});

test("image-only choices identify confirmed A, desired B and the revealed correct image", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { quizChoiceLabel } =
    await import("../src/features/quiz-play/choice.ts");
  const data = runtimeSnapshot();
  data.question!.choices = [
    {
      id: "a",
      text: "",
      media: [{ id: "image-a", version: 1, alt: "Cercle rouge" }],
    },
    {
      id: "b",
      text: "",
      media: [{ id: "image-b", version: 1, alt: "Carré bleu", fit: "cover" }],
    },
  ];
  data.session.phase = "reveal";
  data.correction = {
    correctChoiceId: "b",
    explanation: "",
    explanationMedia: [],
    choices: [],
    cancelled: false,
  };
  assert.equal(
    quizChoiceLabel(data.question, "b", "Aucun", "Illustré"),
    "B · Carré bleu",
  );
  const load = runtimeLoader({
    "/lib/client.ts": {
      ApiError: class extends Error {},
      appConfig: () => ({ mode: "local" }),
    },
  });
  const { QuizCorrectionView, QuizAnswerStatus } = load(
    "src/features/quiz-play/view.tsx",
  );
  const correction = renderToStaticMarkup(
    React.createElement(QuizCorrectionView, {
      question: data.question,
      correction: data.correction,
      media: (refs: { id: string; alt: string }[]) =>
        refs.map((ref) =>
          React.createElement("img", {
            key: ref.id,
            alt: ref.alt,
            src: "/synthetic/" + ref.id,
          }),
        ),
    }),
  );
  assert.match(
    correction,
    /data-choice-index="1"[^>]*><span class="quiz-choice-symbol">B<\/span>\s*<bdi>Carré bleu<\/bdi>/,
  );
  assert.match(correction, /src="\/synthetic\/image-b"/);
  assert.doesNotMatch(correction, /image-a/);
  const status = renderToStaticMarkup(
    React.createElement(QuizAnswerStatus, {
      question: data.question,
      editable: true,
      answer: {
        desired: ["b"],
        confirmed: ["a"],
        revision: 1,
        pending: null,
        status: "sending",
      },
    }),
  );
  assert.match(status, /Enregistrement en cours/);
  assert.doesNotMatch(status, /Choix confirmé|Souhaité/);
  for (const file of [
    "src/features/quiz-play/QuizPlay.tsx",
    "src/features/quiz-projection/QuizProjection.tsx",
  ]) {
    const html = renderRuntime(file, data);
    assert.match(
      html,
      /(?:B · Carré bleu|quiz-choice-symbol[^>]*>B<[^]*?Carré bleu)/,
    );
    if (file.includes("quiz-projection")) {
      // The room sees every choice again, the right one marked, the others set back.
      assert.match(html, /data-result="other"[^]*?Cercle rouge/);
      assert.match(html, /data-result="correct"[^]*?Carré bleu/);
      assert.doesNotMatch(html, /Réessayer l’image|Actualiser/);
    } else {
      assert.match(html, /Cercle rouge/);
      assert.match(html, /class="quiz-image quiz-image-contain"/);
    }
    assert.match(html, /class="quiz-image quiz-image-cover"/);
    assert.doesNotMatch(html, /<(?:img|figure)\b[^>]* style="/);
  }
});

test("personal result shows a server rank outside Top N and keeps absent distinct from zero", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const load = runtimeLoader({
    "/lib/client.ts": { ApiError: class extends Error {} },
  });
  const { QuizPersonalResult } = load("src/features/quiz-play/view.tsx");
  const render = (result: { score: number; rank: number } | null) =>
    renderToStaticMarkup(
      React.createElement(QuizPersonalResult, { result, final: true }),
    );
  const outside = render({ score: 7, rank: 42 });
  assert.match(outside, /Votre résultat final/);
  assert.match(outside, /Votre score[^]*7 points/);
  assert.match(outside, /Votre rang[^]*42/);
  const singular = render({ score: 1, rank: 1 });
  assert.match(singular, /1 point<\/dd>/);
  assert.doesNotMatch(singular, /1 points/);
  const zero = render({ score: 0, rank: 100 });
  assert.match(zero, /0 points/);
  assert.match(zero, /Votre rang[^]*100/);
  const absent = render(null);
  assert.match(absent, /n’est pas disponible/);
  assert.doesNotMatch(absent, /0 points/);
});

test("private score and exact rank remain visible outside Top N while interim leaderboard is hidden", () => {
  const data = runtimeSnapshot({ role: "participant" });
  data.session.phase = "reveal";
  data.session.leaderboardVisible = false;
  data.leaderboard = [];
  data.participant!.result = {
    id: "p",
    name: "Alex",
    score: 7,
    correctElapsedMs: 12000,
    rank: 42,
  };
  const html = renderRuntime("src/features/quiz-play/QuizPlay.tsx", data);
  assert.match(html, /Votre résultat personnel/);
  assert.match(html, /Votre score[^]*7 points/);
  assert.match(html, /Votre rang[^]*42/);
  assert.match(html, /Classement intermédiaire masqué/);
  assert.doesNotMatch(html, /quiz-podium|<ol>/);
  for (const phase of ["results", "finished"] as const) {
    data.session.phase = phase;
    data.session.leaderboardVisible = true;
    data.leaderboard = [{ ...runtimeSnapshot().leaderboard[1], score: 8 }];
    const final = renderRuntime("src/features/quiz-play/QuizPlay.tsx", data);
    assert.match(final, /Votre résultat final/);
    assert.match(final, /Votre rang[^]*42/);
    assert.match(final, /Classement final/);
  }
  data.participant!.result = null;
  const absent = renderRuntime("src/features/quiz-play/QuizPlay.tsx", data);
  assert.match(absent, /n’est pas disponible/);
  assert.doesNotMatch(absent, /0 points/);
});

test("interim public leaderboard is omitted, console remains informed and final leaderboard is visible", () => {
  const data = runtimeSnapshot({ role: "projection" });
  data.session.phase = "reveal";
  data.session.leaderboardVisible = false;
  data.participant = undefined;
  data.leaderboard = [];
  const hidden = renderRuntime(
    "src/features/quiz-projection/QuizProjection.tsx",
    data,
    "en",
  );
  assert.match(hidden, /Interim leaderboard hidden/);
  assert.doesNotMatch(hidden, /quiz-podium|<ol>/);
  data.role = "organizer";
  data.leaderboard = runtimeSnapshot().leaderboard;
  const control = renderRuntime(
    "src/features/quiz-control/QuizControl.tsx",
    data,
  );
  assert.match(control, /masqué aux participants/);
  assert.match(control, /<ol>/);
  for (const phase of ["results", "finished"] as const) {
    data.role = "projection";
    data.session.phase = phase;
    data.session.leaderboardVisible = true;
    const final = renderRuntime(
      "src/features/quiz-projection/QuizProjection.tsx",
      data,
    );
    assert.match(final, /Classement final/);
    assert.match(final, /quiz-podium/);
    assert.doesNotMatch(final, /Classement intermédiaire masqué/);
  }
});

test("player and projection reveal only the correct explanations for a multi-answer question", () => {
  const data = runtimeSnapshot();
  data.question!.selectionMode = "multiple";
  data.question!.choices.push({ id: "c", text: "Choix C", media: [] });
  const player = "src/features/quiz-play/QuizPlay.tsx";
  assert.match(
    renderRuntime(player, data),
    /Cochez toutes les bonnes réponses/,
  );
  data.session.phase = "reveal";
  data.correction = {
    correctChoiceId: null,
    correctChoiceIds: ["a", "c"],
    cancelled: false,
    explanation: "",
    explanationMedia: [],
    choices: [
      { id: "a", explanation: "Raison A", explanationMedia: [] },
      { id: "b", explanation: "Distracteur privé", explanationMedia: [] },
      { id: "c", explanation: "Raison C", explanationMedia: [] },
    ],
  };
  for (const path of [
    player,
    "src/features/quiz-projection/QuizProjection.tsx",
  ]) {
    const html = renderRuntime(path, data);
    assert.match(html, /Les bonnes réponses/);
    assert.match(html, /Raison A/);
    assert.match(html, /Raison C/);
    assert.doesNotMatch(html, /Distracteur privé/);
  }
  data.correction.explanation = "Explication commune";
  const html = renderRuntime(player, data);
  assert.match(html, /Explication commune/);
  assert.doesNotMatch(html, /Raison A|Raison C|Distracteur privé/);
});

test("only occupied final ranks get a marker and tied ranks share the same step", async () => {
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { QuizRanking } = runtimeLoader()("src/features/quiz-play/view.tsx");
  const data = runtimeSnapshot();
  const render = (podium: boolean, animatePodium: boolean) =>
    renderToStaticMarkup(
      React.createElement(QuizRanking, { data, podium, animatePodium }),
    );
  const steps = (html: string) =>
    Array.from(html.matchAll(/data-podium-step="(\d+)"/g), (m) => m[1]);
  assert.deepEqual(steps(render(true, true)), ["1", "1", "0"]);
  data.leaderboard[1].rank = 2;
  assert.deepEqual(steps(render(true, true)), ["2", "1", "0"]);
  assert.deepEqual(steps(render(true, false)), []);
  assert.doesNotMatch(render(false, false), /quiz-podium-accent/);
});

test("mobile reveal leads with the correction and keeps the prompt and recorded choice as read-only content", () => {
  const data = runtimeSnapshot({ role: "participant" });
  data.session.phase = "reveal";
  data.question!.selectionMode = "multiple";
  data.question!.media = [
    { id: "scene", version: 1, alt: "Carte du littoral" },
  ];
  data.correction = {
    correctChoiceId: "b",
    correctChoiceIds: ["b"],
    explanation: "Explication de la réponse.",
    explanationMedia: [],
    choices: [],
    cancelled: false,
  };
  const player = "src/features/quiz-play/QuizPlay.tsx";
  const html = renderRuntime(player, data);
  assert.ok(html.indexOf("La bonne réponse") < html.indexOf("Votre sélection"));
  assert.ok(
    html.indexOf("La bonne réponse") < html.indexOf(data.question!.text),
  );
  assert.match(html, /Votre sélection[^]*A · Choix A/);
  assert.match(html, /Carte du littoral/);
  assert.doesNotMatch(
    html,
    /Cochez toutes|class="quiz-choice"|class="quiz-answer-status"/,
  );
  data.correction.cancelled = true;
  const cancelled = renderRuntime(player, data);
  assert.match(cancelled, /Question annulée/);
  assert.match(cancelled, /Carte du littoral/);
  assert.doesNotMatch(
    cancelled,
    /Explication de la réponse|quiz-correct-choice|Cochez toutes/,
  );
});
