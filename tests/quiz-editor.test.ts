import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import {
  newQuiz,
  newQuestion,
  newChoice,
  duplicateQuestion,
  moveItem,
  quizReadiness,
  replaceMediaVersion,
  createQuizDuplicator,
  withConsistentMedia,
} from "../src/features/quiz-editor/model.ts";
import {
  effectiveQuizTiming,
  estimateQuizDuration,
  type QuizContent,
} from "../shared/quiz.ts";

function quizWithQuestion(): QuizContent {
  return { ...newQuiz(), questions: [newQuestion()] };
}

test("editor timing: source 339/319s, per-question zero/exception/manual and no final intermission", () => {
  const content = quizWithQuestion();
  content.questions = Array.from({ length: 10 }, () => newQuestion());
  assert.deepEqual(estimateQuizDuration(content), {
    totalSeconds: 339,
    untilResultsSeconds: 319,
    manualStops: 10,
  });
  content.settings.progression = "automatic";
  content.questions[0].timing = {
    answerSeconds: 30,
    intermissionSeconds: 0,
    progression: "manual",
  };
  content.questions[9].timing = { intermissionSeconds: 120 };
  assert.deepEqual(effectiveQuizTiming(content, content.questions[0]), {
    answerSeconds: 30,
    revealSeconds: 8,
    intermissionSeconds: 0,
    progression: "manual",
  });
  assert.deepEqual(estimateQuizDuration(content), {
    totalSeconds: 345,
    untilResultsSeconds: 325,
    manualStops: 1,
  });
  content.questions = [];
  assert.equal(estimateQuizDuration(content).totalSeconds, 23);
});

test("question duplication remaps answer and choice IDs while preserving immutable media version and source", () => {
  const original = newQuestion();
  original.text = "Qu’observez-vous ? 👩🏾‍🔬";
  original.media = [{ id: "image", version: 3, alt: "Diagramme" }];
  original.choices[0].text = "Le bon choix";
  original.correctChoiceId = original.choices[0].id;
  original.choices[0].explanation = "Corrigé";
  const snapshot = structuredClone(original);
  const copy = duplicateQuestion(original);
  assert.notEqual(copy.id, original.id);
  assert.notEqual(copy.choices[0].id, original.choices[0].id);
  assert.equal(copy.correctChoiceId, copy.choices[0].id);
  assert.deepEqual(copy.media, original.media);
  copy.media[0].alt = "Modified";
  assert.deepEqual(original, snapshot);
  assert.notEqual(newQuestion().id, newQuestion().id);
});

test("ordering and advisory readiness preserve drafts and identify missing launch content", () => {
  const quiz = quizWithQuestion();
  assert.deepEqual(quizReadiness(quiz), [
    "title",
    "questions.0.text",
    "questions.0.choices.0",
    "questions.0.choices.1",
    "questions.0.correctChoiceId",
  ]);
  quiz.title = "Une longue activité 🧩";
  const q = quiz.questions[0];
  q.media = [{ id: "image", version: 1, alt: "Illustration" }];
  q.choices[0].text = "A";
  q.choices[1].media = [{ id: "choice", version: 1, alt: "B" }];
  q.correctChoiceId = q.choices[0].id;
  assert.deepEqual(quizReadiness(quiz), []);
  const ordered = ["a", "b", "c"];
  assert.deepEqual(moveItem(ordered, 0, -1), ordered);
  assert.deepEqual(moveItem(ordered, 0, 1), ["b", "a", "c"]);
  assert.deepEqual(ordered, ["a", "b", "c"]);
});

const compiled = async () => {
  const output = await build({
    stdin: {
      contents: `
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {QuestionStage} from './src/features/quiz-editor/QuestionStage.tsx';
import {QuestionPanel} from './src/features/quiz-editor/QuestionPanel.tsx';
import {NewQuestionForm} from './src/features/quiz-editor/QuestionFormat.tsx';
// The editor shows one question at a time: its stage, then its settings column; an empty quiz shows the format chooser.
function Questions({content,workspaceId}){const q=content.questions[0];if(!q)return React.createElement(NewQuestionForm,{onAdd(){}});const change=()=>{};return React.createElement(React.Fragment,null,React.createElement(QuestionStage,{question:q,workspaceId,onChange:change,onEditImages(){}}),React.createElement(QuestionPanel,{content,question:q,workspaceId,onChange:change}));}
import {TimingSettings} from './src/features/quiz-editor/Timing.tsx';
import {previewSnapshot} from './src/features/quiz-editor/preview-message.ts';
import {PermissionFields} from './src/features/quiz-editor/Workspace.tsx';
import {SessionSetupForm,sessionSetupPayload} from './src/features/quiz-editor/SessionSetup.tsx';
import {QuizLibrary} from './src/features/quiz-editor/Library.tsx';
import Editor,{QuizPreparation} from './src/features/QuizEditor.tsx';
import {createEditorCommands,createQuizAccessCommands,quizImagePayload} from './src/lib/quiz-editor-client.ts';
import {context} from 'quiz-editor-context';
export {previewSnapshot,createEditorCommands,createQuizAccessCommands,quizImagePayload,sessionSetupPayload,context};
export function render(component,props,locale='fr'){context.locale=locale;const C={Questions,TimingSettings,PermissionFields,Editor,QuizPreparation,SessionSetupForm,QuizLibrary}[component];return renderToStaticMarkup(React.createElement(C,props));}
`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    loader: { ".css": "empty" },
    external: ["react", "react-dom/server"],
    plugins: [
      {
        name: "editor-services",
        setup(b) {
          b.onResolve(
            {
              filter:
                /quiz-editor-context|^react-router$|(?:\/lib\/|\.\/)(client\.ts|quiz-client\.ts|session\.ts|i18n\.tsx)$/,
            },
            (args) => ({ path: args.path, namespace: "editor-test" }),
          );
          b.onResolve({ filter: /^react$/ }, (args) =>
            args.importer.endsWith("/features/QuizEditor.tsx")
              ? { path: "editor-hooks", namespace: "editor-test" }
              : args.importer.endsWith("/quiz-editor/Library.tsx")
                ? { path: "library-hooks", namespace: "editor-test" }
                : args.importer.endsWith("/quiz-editor/SessionSetup.tsx")
                  ? { path: "setup-hooks", namespace: "editor-test" }
                  : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "editor-test" }, ({ path }) => ({
            contents:
              path === "quiz-editor-context"
                ? `export const context={calls:[],states:undefined,locale:'fr',params:{},failures:0};`
                : path === "setup-hooks"
                  ? `export {useRef} from 'react';import {context} from 'quiz-editor-context';export const useEffect=()=>{};export const useState=initial=>[context.setupStates?context.setupStates.shift():typeof initial==='function'?initial():initial,()=>{}];`
                  : path === "library-hooks"
                    ? `export {useRef} from 'react';import {context} from 'quiz-editor-context';export const useEffect=()=>{};export const useState=initial=>[context.libraryStates?context.libraryStates.shift():typeof initial==='function'?initial():initial,()=>{}];`
                    : path === "editor-hooks"
                      ? `export {useRef} from 'react';import {context} from 'quiz-editor-context';export const useEffect=()=>{};export const useState=initial=>[context.states?context.states.shift():typeof initial==='function'?initial():initial,()=>{}];`
                      : path === "react-router"
                        ? `import React from 'react';import {context} from 'quiz-editor-context';export const useNavigate=()=>()=>{};export const useParams=()=>context.params;export const useLocation=()=>({pathname:'/app',search:'',hash:''});export const useSearchParams=()=>[new URLSearchParams(context.search??''),()=>{}];export const Navigate=()=>null;export function NavLink({to,children,...props}){return React.createElement('a',{href:to,...props},typeof children==='function'?children({isActive:false}):children);}export function Link({to,children,...props}){context.links?.push({to,onClick:props.onClick});return React.createElement('a',{href:to,...props},children);}`
                        : path.endsWith("i18n.tsx")
                          ? `import {context} from 'quiz-editor-context';export const useLocale=()=>({locale:context.locale,t:(fr,en)=>context.locale==='en'?en:fr});`
                          : path.endsWith("session.ts")
                            ? `export const formatTime=()=> '00:20';`
                            : path.endsWith("quiz-client.ts")
                              ? `import {context} from 'quiz-editor-context';export async function quizCommand(action,payload,actor,id){context.calls.push({action,payload,actor,id});if(context.failures-->0)throw new Error('offline');return {activityId:'a',revision:1};}export async function quizGet(){};export async function quizMediaBlob(){return new Blob();}`
                              : `import {context} from 'quiz-editor-context';export const appConfig=()=>({mode:'local'});export const lastWriteAt=()=>0;export const ORGANIZER_LISTS='lists';export const organizerStorage=()=>undefined;export async function token(){return null;};export const supabase=()=>undefined;export async function logout(){};export class ApiError extends Error {constructor(code,status){super(code);this.code=code;this.status=status;}};export async function api(path,options){context.calls.push({path,...options});if(context.handleApi){const result=await context.handleApi(path,options);if(!result.ok)throw new ApiError(result.data.error,result.status);return result.data;}if(context.failures-->0)throw new Error('offline');return {};}`,
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  const module = {
    exports: {} as {
      render: (component: string, props: object, locale?: string) => string;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      previewSnapshot: (message: object) => any;
      sessionSetupPayload: (
        setup: import("../shared/quiz.ts").QuizSessionSetup,
      ) => import("../shared/quiz.ts").QuizConfigureSessionInput;
      context: {
        calls: {
          id?: string;
          body?: string;
          headers?: Record<string, string>;
        }[];
        states?: unknown[];
        search?: string;
        libraryStates?: unknown[];
        setupStates?: unknown[];
        links?: {
          to: string;
          onClick?: (event: { preventDefault: () => void }) => void;
        }[];
        locale: string;
        params: object;
        failures: number;
        handleApi?: (
          path: string,
          options: { body: string; headers: Record<string, string> },
        ) => Promise<{ ok: boolean; status: number; data: any }>;
      };
      createEditorCommands: () => (
        action: string,
        payload: object,
      ) => Promise<unknown>;
      createQuizAccessCommands: () => (
        path: string,
        payload: object,
      ) => Promise<unknown>;
      quizImagePayload: (
        file: File,
        workspace: string,
        id?: string,
      ) => Promise<{ base64: string; id?: string }>;
    },
  };
  new Function("require", "module", "exports", output.outputFiles[0].text)(
    createRequire(import.meta.url),
    module,
    module.exports,
  );
  return module.exports;
};

test("real React editor components render long Unicode, illustrated content, timing and private correction FR/EN", async () => {
  const { render } = await compiled();
  const content = quizWithQuestion();
  const q = content.questions[0];
  q.text =
    "Comprendre les différences, confronter nos hypothèses et construire une réponse commune — 👩🏾‍🔬 日本語 " +
    "Long".repeat(40);
  q.choices[0].text = "Oui";
  q.choices[1].text = "Non";
  q.explanation = "Explication privée de la réponse";
  q.correctChoiceId = q.choices[0].id;
  q.media = [{ id: "image", version: 1, alt: "Diagramme" }];
  const questions = render("Questions", {
    content,
    workspaceId: "space",
    onChange() {},
  });
  assert.ok(questions.includes(q.text));
  assert.match(questions, /Image de la question|Question image/);
  assert.match(questions, /Alternative textuelle/);
  assert.match(questions, /type="radio"/);
  assert.match(questions, /Pourquoi cette réponse est-elle correcte/);
  assert.doesNotMatch(questions, /src="https?:/);
  const timing = render("TimingSettings", { content, onChange() {} }, "en");
  assert.match(timing, /before the final leaderboard/);
  assert.match(timing, /Moving on/);
  assert.match(timing, /In manual mode, it stays until you click/);
  const { previewSnapshot } = await compiled();
  const asked = previewSnapshot({
    type: "joumble-preview",
    content,
    index: 0,
    phase: "question",
    view: "room",
  });
  assert.equal(asked.question.text, q.text);
  assert.equal(asked.correction, null);
  assert.doesNotMatch(
    JSON.stringify(asked),
    /Explication privée de la réponse/,
  );
  const shown = previewSnapshot({
    type: "joumble-preview",
    content,
    index: 0,
    phase: "correction",
    view: "phone",
  });
  assert.equal(shown.session.phase, "reveal");
  assert.ok(shown.correction);
  assert.match(
    render(
      "PermissionFields",
      {
        value: { prepare: true, animate: false, results: false },
        onChange() {},
      },
      "en",
    ),
    /View private results/,
  );
});

test("loaded incomplete draft is saveable; creation blocked until save and launch remains blocked", async () => {
  const { render, context } = await compiled();
  const content = quizWithQuestion();
  const space = {
    id: "space",
    name: "Atelier",
    ownerId: "owner",
    permissions: { prepare: true, animate: true, results: true },
  };
  context.states = [
    content,
    [space],
    "space",
    undefined,
    undefined,
    undefined,
    true,
    0,
    undefined,
    undefined,
    true,
    false,
  ];
  const html = render("Editor", {});
  // Nothing saves on its own: the page says what is unsaved and offers the save button.
  assert.match(html, /Modifications non enregistrées/);
  assert.match(html, /title="Enregistrer \((⌘|Ctrl\+)S\)"/);
  const primary = html.match(
    /<button[^>]*class="button editor-primary"[^>]*>([^<]*)<\/button>/,
  );
  assert.ok(primary, "one primary action in the top bar");
  assert.equal(primary[1], "Préparer une partie");
  assert.doesNotMatch(primary[0], /disabled/);
  // An incomplete question says what is missing in its thumbnail.
  assert.match(html, /editor-item-issue/);
  assert.match(html, /<input[^>]*maxLength="200"/);
  assert.doesNotMatch(html, /<input[^>]*maxLength="200"[^>]*required/);
});

test("explicit retries retain screen command identity; changed content gets a fresh identity", async () => {
  const { context, createEditorCommands, createQuizAccessCommands } =
    await compiled();
  const send = createEditorCommands();
  context.failures = 1;
  await assert.rejects(
    send("save_activity", { content: { title: "A" } }),
    /offline/,
  );
  await send("save_activity", { content: { title: "A" } });
  await send("save_activity", { content: { title: "B" } });
  assert.equal(context.calls[0].id, context.calls[1].id);
  assert.notEqual(context.calls[1].id, context.calls[2].id);
  context.calls = [];
  context.failures = 2;
  const access = createQuizAccessCommands();
  await assert.rejects(access("/workspaces", { name: "A" }), /offline/);
  await access("/workspaces", { name: "A" });
  assert.equal(
    context.calls[0].headers?.["Idempotency-Key"],
    context.calls[2].headers?.["Idempotency-Key"],
  );
  assert.equal(context.calls[0].body, context.calls[2].body);
});

test("media import carries actual bytes and replacement identity; empty/SVG/oversized files rejected", async () => {
  const { quizImagePayload } = await compiled();
  const file = new File([new Uint8Array([137, 80, 78, 71])], "synthetic.png", {
    type: "image/png",
  });
  const payload = await quizImagePayload(file, "space", "image");
  assert.equal(payload.base64, "iVBORw==");
  assert.equal(payload.id, "image");
  for (const f of [
    new File([], "empty.png", { type: "image/png" }),
    new File(["<svg/>"], "unsafe.svg", { type: "image/svg+xml" }),
    new File([new Uint8Array(2 * 1024 * 1024 + 1)], "large.png", {
      type: "image/png",
    }),
  ])
    await assert.rejects(quizImagePayload(f, "space"), /invalid_media/);
});

test("access editor with real SQL receipts: A→B→A and revoke→reinvite→revoke are new intentions; lost replies retain one ID", async () => {
  const { database, HOST, OTHER } = await import("./db/database.ts");
  const { createQuizAccessMediaRoutes } =
    await import("../worker/quiz-access/routes.ts");
  const db = await database();
  try {
    for (const id of [HOST, OTHER])
      await db.query("select joumble.quiz_register_identity($1,'organizer')", [
        id,
      ]);
    const routes = createQuizAccessMediaRoutes({
      call: async (name, args, identity) =>
        db.transaction(async (tx) => {
          await tx.query(
            "select set_config('joumble.actor_id',$1,true),set_config('request.jwt.claim.sub',$1,true)",
            [identity],
          );
          await tx.exec("set local role authenticated");
          const functionName =
            name === "joumble_quiz_access"
              ? "public.joumble_quiz_access"
              : "public.joumble_quiz_media";
          return (
            await tx.query<{ value: unknown }>(
              `select ${functionName}($1,$2::jsonb) as value`,
              [args.p_action, JSON.stringify(args.p_payload)],
            )
          ).rows[0].value;
        }),
      async getSnapshot() {
        throw new Error("not_used");
      },
      async readMedia() {
        throw new Error("not_used");
      },
    });
    const { context, createQuizAccessCommands } = await compiled();
    let actor = HOST;
    let lostResponses = 0;
    context.handleApi = async (path, options) => {
      const response = await routes.request(
        "https://joumble.test" + path.replace(/^\/quiz/, ""),
        {
          method: "POST",
          headers: { ...options.headers, Authorization: "Bearer " + actor },
          body: options.body,
        },
      );
      const data = await response.json();
      if (lostResponses > 0) {
        lostResponses--;
        throw new Error("response_lost");
      }
      return { ok: response.ok, status: response.status, data };
    };
    const owner = createQuizAccessCommands(),
      member = createQuizAccessCommands();
    const space = (await owner("/workspaces", {
      name: "Synthetic permissions regression",
    })) as { id: string };
    const A = { prepare: true, animate: false, results: false },
      B = { prepare: false, animate: true, results: false };
    const invitePayload = {
      workspaceId: space.id,
      userId: OTHER,
      permissions: A,
    };
    const invite = (await owner("/access/invite", invitePayload)) as {
      id: string;
    };
    actor = OTHER;
    await member("/access/accept_invitation", { invitationId: invite.id });
    actor = HOST;
    const membership = async () =>
      (
        await db.query<{ permissions: typeof A; revoked_at: string | null }>(
          "select permissions,revoked_at from joumble.quiz_members where workspace_id=$1 and user_id=$2",
          [space.id, OTHER],
        )
      ).rows[0];
    for (const permissions of [A, B, A])
      await owner("/access/set_member", {
        workspaceId: space.id,
        userId: OTHER,
        permissions,
      });
    assert.deepEqual((await membership()).permissions, A);
    const revoke = { workspaceId: space.id, userId: OTHER };
    await owner("/access/revoke_member", revoke);
    assert.ok((await membership()).revoked_at);
    const reinvite = (await owner("/access/invite", invitePayload)) as {
      id: string;
    };
    assert.notEqual(reinvite.id, invite.id);
    actor = OTHER;
    await member("/access/accept_invitation", { invitationId: reinvite.id });
    actor = HOST;
    assert.equal((await membership()).revoked_at, null);
    await owner("/access/revoke_member", revoke);
    assert.ok((await membership()).revoked_at);
    const third = (await owner("/access/invite", invitePayload)) as {
      id: string;
    };
    actor = OTHER;
    await member("/access/accept_invitation", { invitationId: third.id });
    actor = HOST;
    const before = context.calls.length;
    lostResponses = 2;
    const update = { workspaceId: space.id, userId: OTHER, permissions: B };
    await assert.rejects(owner("/access/set_member", update), /response_lost/);
    assert.deepEqual((await membership()).permissions, B);
    await owner("/access/set_member", update);
    const ids = context.calls
      .slice(before)
      .map((c) => c.headers?.["Idempotency-Key"]);
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 1);
    await owner("/access/set_member", update);
    assert.notEqual(context.calls.at(-1)?.headers?.["Idempotency-Key"], ids[0]);
    // A definitive business rejection ends that attempt and does not poison a later gesture.
    actor = OTHER;
    const failed = createQuizAccessCommands();
    const start = context.calls.length;
    await assert.rejects(failed("/access/set_member", update), /forbidden/);
    await assert.rejects(failed("/access/set_member", update), /forbidden/);
    assert.notEqual(
      context.calls[start].headers?.["Idempotency-Key"],
      context.calls[start + 1].headers?.["Idempotency-Key"],
    );
  } finally {
    await db.close();
  }
});

test("proxy 503, timeout 408 and rate-limit 429 retain operation identity until confirmation", async () => {
  const { context, createQuizAccessCommands } = await compiled();
  for (const status of [503, 408, 429]) {
    const send = createQuizAccessCommands();
    let first = true;
    context.handleApi = async () => {
      if (first) {
        first = false;
        return { ok: false, status, data: { error: "service_unavailable" } };
      }
      return { ok: true, status: 200, data: { updated: true } };
    };
    const start = context.calls.length;
    await assert.rejects(
      send("/access/set_member", { permissions: { prepare: true } }),
      /service_unavailable/,
    );
    await send("/access/set_member", { permissions: { prepare: true } });
    assert.equal(
      context.calls[start].headers?.["Idempotency-Key"],
      context.calls[start + 1].headers?.["Idempotency-Key"],
    );
    await send("/access/set_member", { permissions: { prepare: true } });
    assert.notEqual(
      context.calls[start + 1].headers?.["Idempotency-Key"],
      context.calls[start + 2].headers?.["Idempotency-Key"],
    );
  }
});

test("a different gesture ends an uncertain intention; returning to the old payload cannot revive its receipt", async () => {
  const { context, createQuizAccessCommands } = await compiled();
  const send = createQuizAccessCommands();
  context.failures = 2;
  await assert.rejects(send("/access/set_member", { value: "A" }), /offline/);
  await send("/access/set_member", { value: "B" });
  await send("/access/set_member", { value: "A" });
  assert.notEqual(
    context.calls[0].headers?.["Idempotency-Key"],
    context.calls.at(-1)?.headers?.["Idempotency-Key"],
  );
});

test("animation-only renders real setup settings/order and safe summaries without dummy private content", async () => {
  const { render, context, sessionSetupPayload } = await compiled();
  const c = quizWithQuestion();
  const setup = {
    sessionId: "session",
    workspaceId: "workspace",
    revision: 2,
    title: "Atelier animation",
    description: "Un quiz prêt",
    settings: c.settings,
    questions: c.questions.map((q) => ({
      id: q.id,
      text: "Question publique",
      timing: { answerSeconds: 12 },
    })),
  };
  const html = render("SessionSetupForm", { initial: setup }, "en");
  assert.match(html, /Save game settings/);
  assert.match(html, /Question order and overrides/);
  assert.match(html, /Question publique/);
  assert.match(html, /Moving on/);
  // The launch choice is the only radio group: no answer key is ever offered.
  assert.match(html, /How it is played/);
  assert.doesNotMatch(
    html.replace(
      /<fieldset class="launch-choice"[^>]*>[\s\S]*?<\/fieldset>/,
      "",
    ),
    /type="radio"/,
  );
  const hostile = {
    ...setup,
    correctChoiceId: "PRIVATE-ANSWER",
    explanation: "PRIVATE-CORRECTION",
    questions: setup.questions.map((q) => ({
      ...q,
      choices: [{ text: "PRIVATE-CHOICE" }],
      explanation: "PRIVATE-QUESTION-CORRECTION",
    })),
  };
  const payload = sessionSetupPayload(hostile);
  const wire = JSON.stringify(payload);
  assert.doesNotMatch(
    wire,
    /PRIVATE-|choices|explanation|correctChoiceId|Question publique/,
  );
  assert.deepEqual(payload.questions, [
    { id: setup.questions[0].id, timing: { answerSeconds: 12 } },
  ]);
  const listing = {
    activities: [],
    sessions: [],
    activitySummaries: [
      {
        id: "ready",
        workspaceId: "workspace",
        revision: 1,
        title: "Ready quiz",
        description: "Shared",
        questionCount: 3,
        ready: true,
        archivedAt: null,
      },
    ],
  };
  context.libraryStates = [undefined, false, undefined, 0];
  const catalogue = render(
    "QuizLibrary",
    {
      archive: false,
      listing,
      setListing: () => {},
      query: "",
      view: "activities",
    },
    "en",
  );
  assert.match(catalogue, /Ready quiz/);
  assert.match(catalogue, /Configure a game/);
  assert.doesNotMatch(catalogue, /No quizzes yet|Edit|PRIVATE-/);
});

test("framing belongs to each media use and survives duplication/version replacement without mutating the source", async () => {
  const content = quizWithQuestion();
  const original = {
    id: "image",
    version: 1,
    alt: "Information utile",
    fit: "cover" as const,
  };
  content.questions[0].media = [original];
  const replacement = replaceMediaVersion(original, {
    id: "image",
    version: 2,
  });
  assert.equal(replacement.fit, "cover");
  assert.equal(replacement.alt, original.alt);
  assert.equal(original.version, 1);
  const duplicate = duplicateQuestion(content.questions[0]);
  assert.deepEqual({ ...duplicate.media[0] }, original);
  duplicate.media[0].fit = "contain";
  assert.equal(original.fit, "cover");
  const { render } = await compiled();
  const html = render("Questions", {
    content,
    workspaceId: "workspace",
    onChange() {},
  });
  assert.match(html, /Recadrage centré \(16:9\)/);
  assert.match(html, /quiz-image-cover/);
  assert.doesNotMatch(html, /style="[^"]*object-fit/);
});

test("whole questionnaire copies retain media/order/settings, remap answer IDs and keep retry payload stable", async () => {
  const content = quizWithQuestion();
  content.title = "Questionnaire original";
  content.settings.showInterimLeaderboard = false;
  content.questions[0].media = [
    { id: "image", version: 7, alt: "Plan", fit: "cover" },
  ];
  content.questions[0].choices[0].text = "Bonne réponse";
  content.questions[0].correctChoiceId = content.questions[0].choices[0].id;
  const activity = {
    id: "original",
    workspaceId: "space",
    revision: 1,
    content,
    updatedAt: "2026-10-30T10:00:00Z",
    archivedAt: null,
  };
  const before = structuredClone(activity);
  const duplicator = createQuizDuplicator();
  const payload = duplicator.prepare(activity);
  assert.equal(duplicator.prepare(activity), payload);
  assert.notEqual(payload.content.questions[0].id, content.questions[0].id);
  assert.equal(
    payload.content.questions[0].correctChoiceId,
    payload.content.questions[0].choices[0].id,
  );
  assert.deepEqual(
    payload.content.questions[0].media,
    content.questions[0].media,
  );
  assert.equal(payload.content.settings.showInterimLeaderboard, false);
  assert.deepEqual(activity, before);
  duplicator.confirm(payload);
  assert.notEqual(
    duplicator.prepare(activity).content.questions[0].id,
    payload.content.questions[0].id,
  );
  const { render } = await compiled();
  const html = render("TimingSettings", { content, onChange() {} }, "en");
  assert.match(html, /Show the live leaderboard during breaks/);
  assert.match(html, /It can still be viewed afterwards/);
  const label = html
    .split("Show the live leaderboard during breaks")[0]
    .split("<label")
    .at(-1)!;
  assert.doesNotMatch(label, /checked/);
});

test("hosting console links in both real editors hold dirty exits and preserve edits", async () => {
  const { render, context } = await compiled();
  const content = quizWithQuestion();
  content.title = "Unsaved draft";
  const setup = {
    sessionId: "session",
    workspaceId: "workspace",
    revision: 1,
    title: content.title,
    description: "",
    settings: {
      ...content.settings,
      answerSeconds: 42,
      progression: "automatic" as const,
    },
    questions: content.questions.map((q) => ({
      id: q.id,
      text: "Question",
      timing: { answerSeconds: 11 },
    })),
  };
  const space = {
    id: "workspace",
    name: "Atelier",
    ownerId: "owner",
    permissions: { prepare: true, animate: true, results: true },
  };
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  try {
    for (const mode of ["animation", "full"] as const) {
      for (const [dirty, accept] of [
        [false, false],
        [true, false],
        [true, true],
      ] as const) {
        let confirmations = 0,
          prevented = false;
        Object.defineProperty(globalThis, "window", {
          configurable: true,
          value: {
            confirm(message: string) {
              confirmations++;
              assert.match(message, /sans enregistrer|without saving/);
              return accept;
            },
          },
        });
        context.links = [];
        if (mode === "animation") {
          context.setupStates = [setup, dirty, false, false, undefined];
          render("SessionSetupForm", { initial: setup });
        } else {
          context.params = { key: "session" };
          context.search = "modifier=1";
          context.setupStates = [{ setup, prepare: true }, undefined, 0];
          context.states = [
            content,
            [space],
            "workspace",
            undefined,
            1,
            undefined,
            true,
            0,
            undefined,
            undefined,
            dirty,
            false,
          ];
          render("QuizPreparation", {});
        }
        const consoleLink = context.links.find(
          (link) => link.to === "/app/quiz/session/session",
        );
        assert.ok(
          consoleLink?.onClick,
          `${mode} console has a real exit guard`,
        );
        const snapshot = structuredClone({ content, setup });
        consoleLink.onClick({
          preventDefault() {
            prevented = true;
          },
        });
        if (mode === "full") {
          // The editor asks in its own dialog, which can save before leaving.
          assert.equal(confirmations, 0);
          assert.equal(prevented, dirty);
        } else {
          assert.equal(confirmations, dirty ? 1 : 0);
          assert.equal(prevented, dirty && !accept);
        }
        assert.deepEqual({ content, setup }, snapshot);
      }
    }
  } finally {
    if (previousWindow)
      Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("editor hierarchy follows the saved/dirty step with one primary and explicit progress", async () => {
  const { render, context } = await compiled();
  const content = quizWithQuestion();
  content.title = "Quiz de préparation avec un intitulé long 🧩";
  const q = content.questions[0];
  q.text = "Question";
  q.choices[0].text = "A";
  q.choices[1].text = "B";
  q.correctChoiceId = q.choices[0].id;
  const setup = {
    sessionId: "session",
    workspaceId: "workspace",
    revision: 1,
    title: content.title,
    description: "",
    settings: content.settings,
    questions: content.questions.map((q) => ({
      id: q.id,
      text: q.text,
      timing: q.timing,
    })),
  };
  const space = {
    id: "workspace",
    name: "Collectif",
    ownerId: "owner",
    permissions: { prepare: true, animate: true, results: true },
  };
  const primaryLabels = (html: string) =>
    [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
      .filter((match) =>
        /class="[^"]*\b(quiz-primary|editor-primary)\b/.test(match[1]),
      )
      .map((match) => match[2].replace(/<[^>]+>/g, ""));
  for (const mode of ["full", "animation"]) {
    for (const dirty of [true, false]) {
      let html: string;
      if (mode === "full") {
        context.params = { key: "session" };
        context.search = "modifier=1";
        context.setupStates = [{ setup, prepare: true }, undefined, 0];
        context.states = [
          content,
          [space],
          "workspace",
          undefined,
          1,
          undefined,
          true,
          0,
          undefined,
          undefined,
          dirty,
          false,
        ];
        html = render("QuizPreparation", {}, "en");
      } else {
        context.setupStates = [setup, dirty, false, false, undefined];
        html = render("SessionSetupForm", { initial: setup }, "en");
      }
      const primary = primaryLabels(html);
      assert.equal(primary.length, 1, `${mode}/${dirty} has one clear primary`);
      if (mode === "full") {
        // The game copy saves itself; opening the lobby stays the one primary action.
        assert.match(primary[0], /Open lobby/);
        assert.match(html, dirty ? /Unsaved changes/ : /data-state="saved"/);
        assert.match(html, /editor-bar/);
      } else {
        assert.match(primary[0], dirty ? /Save/ : /Open lobby/);
        assert.match(
          html,
          dirty ? /Unsaved|not saved|non enregistrés/ : /Saved.*loaded/,
        );
        assert.match(html, /quiz-editor-toolbar/);
      }
    }
  }
  context.params = { id: "activity" };
  context.states = [
    content,
    [space],
    "workspace",
    "activity",
    1,
    undefined,
    true,
    0,
    "save",
    undefined,
    true,
    false,
  ];
  const pending = render("Editor", {}, "en");
  assert.match(pending, /data-state="saving"/);
  assert.match(pending, /Saving…/);
  assert.match(pending, /<fieldset[^>]*disabled=""/);
  assert.match(
    pending,
    /<input[^>]*disabled=""[^>]*aria-label="Activity title"|<input[^>]*aria-label="Activity title"[^>]*disabled=""/,
  );
});

test("every editor dropdown consumes the shared native Select once and preserves long content", async () => {
  const { render, context } = await compiled();
  const content = quizWithQuestion();
  content.title = "Quiz de démonstration";
  content.settings.progression = "automatic";
  const q = content.questions[0];
  q.internalTitle =
    "Question de comparaison collective — des hypothèses longues et précises pour notre groupe 👩🏾‍🔬";
  q.text = "Texte public";
  q.media = [{ id: "image", version: 1, alt: "Comparaison", fit: "cover" }];
  q.choices[0].text = "A";
  q.choices[1].text = "B";
  q.correctChoiceId = q.choices[0].id;
  const space = {
    id: "space",
    name: "Un espace de travail au nom particulièrement long pour vérifier le contrôle",
    ownerId: "owner",
    permissions: { prepare: true, animate: true, results: true },
  };
  context.params = { id: "activity" };
  context.states = [
    content,
    [space],
    "space",
    "activity",
    1,
    undefined,
    true,
    0,
    undefined,
    undefined,
    false,
    false,
  ];
  const html = render("Editor", {});
  // Settings sheet, question column and image fields all use the shared Select.
  const selects = (html.match(/<select\b/g) ?? []).length;
  assert.ok(selects >= 4, `${selects} selects`);
  assert.equal((html.match(/class="select-control"/g) ?? []).length, selects);
  assert.equal((html.match(/select-chevron/g) ?? []).length, selects);
  assert.equal((html.match(/class="select-input"/g) ?? []).length, selects);
  assert.ok(html.includes(q.internalTitle));
  // Once saved, the quiz stays in its workspace: the choice is gone.
  assert.ok(!html.includes(space.name));
  assert.match(html, /<option value="automatic" selected=""/);
  assert.doesNotMatch(html, /data:image|style="[^"]*padding/);
});

test("new quizzes choose a format before the first question and hide media tools for text questions", async () => {
  const { render } = await compiled();
  const content = newQuiz();
  assert.equal(content.questions.length, 0);
  assert.deepEqual(quizReadiness(content), ["title", "questions"]);
  const editor = () =>
    render("Questions", { content, workspaceId: "space", onChange() {} });
  const chooser = editor();
  assert.match(chooser, /Type de question/);
  assert.match(chooser, /Texte seul/);
  assert.match(chooser, /Avec une image/);
  assert.match(chooser, /Avec des images/);
  assert.match(chooser, /Choix unique/);
  assert.match(chooser, /Choix multiples/);
  assert.doesNotMatch(chooser, /Ajouter une image|Question affichée/);
  content.title = "Formats";
  const q = newQuestion({ mediaMode: "text", selectionMode: "multiple" });
  content.questions.push(q);
  q.text = "Choisissez les nombres pairs.";
  q.choices[0].text = "2";
  q.choices[1].text = "4";
  q.correctChoiceIds = [q.choices[0].id];
  assert.deepEqual(quizReadiness(content), ["questions.0.correctChoiceIds"]);
  q.correctChoiceIds.push(q.choices[1].id);
  assert.deepEqual(quizReadiness(content), ["questions.0.incorrectChoice"]);
  assert.match(editor(), /Laissez au moins une réponse incorrecte décochée/);
  assert.match(
    render("Questions", { content, workspaceId: "space", onChange() {} }, "en"),
    /Leave at least one incorrect answer unchecked/,
  );
  q.choices.push({ ...newChoice(), text: "5" });
  q.explanation = "Ces deux nombres se divisent exactement par deux.";
  assert.deepEqual(quizReadiness(content), []);
  const html = editor();
  assert.match(html, /Pourquoi ces réponses sont-elles correctes/);
  assert.match(html, /type="checkbox" name="correct-/);
  assert.match(html, /Ces deux nombres/);
  assert.doesNotMatch(html, /Images du choix|Explication de ce choix/);
  // Correction images do not depend on the question's format.
  assert.match(html, /Images du corrigé/);
  const copy = duplicateQuestion(q);
  assert.deepEqual(
    copy.correctChoiceIds,
    copy.choices.slice(0, 2).map((c) => c.id),
  );
  assert.notDeepEqual(copy.correctChoiceIds, q.correctChoiceIds);
  assert.equal(copy.selectionMode, "multiple");
  q.mediaMode = "images";
  assert.match(editor(), /Ajouter une image/);
  // The question takes an image; its answers stay text until asked.
  assert.doesNotMatch(editor(), /Images des réponses/);
  q.choiceMedia = "images";
  assert.match(editor(), /Images des réponses/);
  q.questionMedia = "text";
  assert.doesNotMatch(editor(), /Image de la question/);
});

test("legacy explanations remain editable for correct answers only", async () => {
  const { render } = await compiled();
  const content = quizWithQuestion();
  const q = content.questions[0];
  q.correctChoiceId = q.choices[0].id;
  q.choices[0].explanation = "Previously written correction.";
  q.choices[1].explanation = "Hidden distractor note.";
  const rendered = render(
    "Questions",
    { content, workspaceId: "space", onChange() {} },
    "en",
  );
  assert.match(rendered, /Why is this answer correct/);
  assert.match(rendered, /Previously written correction/);
  assert.doesNotMatch(rendered, /Hidden distractor note/);
  assert.equal(q.choices[1].explanation, "Hidden distractor note.");
});

test("a question carrying images is declared illustrated, so the server accepts the save", () => {
  const content = newQuiz();
  const text = newQuestion({ mediaMode: "text", selectionMode: "single" });
  const flag = newQuestion({ mediaMode: "text", selectionMode: "single" });
  flag.media = [{ id: "flag", version: 1, alt: "Drapeau", fit: "contain" }];
  content.questions.push(text, flag);
  const fixed = withConsistentMedia(content);
  assert.equal(fixed.questions[0].mediaMode, "text");
  assert.equal(fixed.questions[1].mediaMode, "images");
  assert.equal(
    content.questions[1].mediaMode,
    "text",
    "the loaded content is not mutated",
  );
  assert.equal(
    withConsistentMedia(fixed),
    fixed,
    "consistent content is returned as is",
  );
});

test("true or false starts with two filled answers and a poll needs no correct answer", () => {
  const tf = newQuestion({ questionType: "truefalse" }, ["Vrai", "Faux"]);
  assert.deepEqual(
    tf.choices.map((c) => c.text),
    ["Vrai", "Faux"],
  );
  const poll = newQuestion({ questionType: "poll" });
  poll.text = "Votre préférence ?";
  poll.choices[0].text = "Thé";
  poll.choices[1].text = "Café";
  const content = { ...newQuiz(), title: "Q", questions: [poll] };
  assert.deepEqual(quizReadiness(content), []);
});
