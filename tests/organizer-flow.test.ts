import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { createOperationScope } from "../src/features/organizer-flow/operation.ts";
import {
  participantReviews,
  reviewIdentity,
} from "../src/features/organizer-flow/review.ts";
import type { Pending } from "../shared/contracts.ts";
import type { Snapshot } from "../shared/contracts.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const unexpectedError = (error: unknown) => {
  throw error;
};

test("route A's late load cannot replace B or a new activity", async () => {
  for (const destination of ["B", "new"]) {
    const a = createOperationScope();
    const b = createOperationScope();
    const responseA = deferred<string>();
    const responseB = deferred<string>();
    let form = "";
    const errors: unknown[] = [];
    const callbacks = {
      success: (value: string) => {
        form = value;
      },
      error: (error: unknown) => errors.push(error),
    };
    const oldLoad = a.run(() => responseA.promise, callbacks);
    a.dispose();
    const newLoad = b.run(() => responseB.promise, callbacks);
    responseB.resolve(destination);
    assert.equal(await newLoad, true);
    responseA.resolve("A");
    assert.equal(await oldLoad, false);
    assert.equal(form, destination);
    assert.deepEqual(errors, []);
  }
});

test("a late load failure cannot replace the current route's error state", async () => {
  const scope = createOperationScope();
  const response = deferred<void>();
  const events: string[] = [];
  const load = scope.run(() => response.promise, {
    error: () => events.push("error"),
    settled: () => events.push("settled"),
  });
  scope.dispose();
  response.reject(new Error("offline"));
  assert.equal(await load, false);
  assert.deepEqual(events, []);
});

test("same-tick save or session command is sent only once", async () => {
  const scope = createOperationScope();
  const response = deferred<void>();
  let commands = 0;
  let settled = 0;
  const send = () => {
    commands++;
    return response.promise;
  };
  const callbacks = {
    error: unexpectedError,
    settled: () => {
      settled++;
    },
  };
  const first = scope.run(send, callbacks);
  assert.equal(await scope.run(send, callbacks), false);
  assert.equal(commands, 1);
  response.resolve();
  assert.equal(await first, true);
  assert.equal(settled, 1);
});

test("save completion after navigation cannot redirect or clear the new screen", async () => {
  const scope = createOperationScope();
  const response = deferred<void>();
  const events: string[] = [];
  const save = scope.run(() => response.promise, {
    success: () => events.push("navigate"),
    error: () => events.push("error"),
    settled: () => events.push("clear busy"),
  });
  scope.dispose();
  response.resolve();
  assert.equal(await save, false);
  assert.deepEqual(events, []);
  assert.equal(
    await scope.run(async () => assert.fail("old screen ran"), {
      error: unexpectedError,
    }),
    false,
  );
});

test("failed operation releases the lock and permits an explicit retry", async () => {
  const scope = createOperationScope();
  const failure = new Error("invalid_state");
  const errors: unknown[] = [];
  let settled = 0;
  const callbacks = {
    error: (error: unknown) => errors.push(error),
    settled: () => {
      settled++;
    },
  };
  assert.equal(
    await scope.run(async () => {
      throw failure;
    }, callbacks),
    false,
  );
  assert.deepEqual(errors, [failure]);
  assert.equal(await scope.run(async () => "refreshed", callbacks), true);
  assert.equal(settled, 2);
});

test("the command stays locked until server reconciliation completes", async () => {
  const scope = createOperationScope();
  const refresh = deferred<void>();
  const callbacks = { error: unexpectedError };
  let reconciled = false;
  const action = scope.run(async () => {
    await Promise.resolve();
    await refresh.promise;
    reconciled = true;
  }, callbacks);
  await Promise.resolve();
  assert.equal(
    await scope.run(async () => assert.fail("duplicate action"), callbacks),
    false,
  );
  refresh.resolve();
  assert.equal(await action, true);
  assert.equal(reconciled, true);
});

const review: Pending = {
  id: "submission-1",
  taskId: "task-1",
  participantName: "Sam",
  taskTitle: "Prototype",
  maxPoints: 10,
  status: "accepted",
  basePoints: 5,
  receivedAt: "2026-10-29T12:00:00Z",
  attempt: 1,
  feedback: "First review",
};

test("a changed server evaluation resets stale correction fields, including feedback-only updates", () => {
  for (const patch of [
    { feedback: "Updated remotely" },
    { basePoints: 7 },
    { status: "refused" as const },
    { maxPoints: 12 },
    { id: "submission-2" },
  ])
    assert.notEqual(
      reviewIdentity(review),
      reviewIdentity({ ...review, ...patch }),
    );
});

test("unchanged evaluation survives unrelated server refreshes", () => {
  assert.equal(reviewIdentity(review), reviewIdentity({ ...review }));
});

test("participant progress follows identities and latest attempts and handles old snapshots", () => {
  const first = { ...review, participantId: "person-a", attempt: 1 };
  const retry = { ...first, id: "retry", attempt: 2 };
  const namesake = { ...first, participantId: "person-b", id: "other" };
  const progress = participantReviews([retry, namesake, first]);
  assert.equal(progress?.get("person-a")?.get(review.taskId)?.id, "retry");
  assert.equal(progress?.get("person-b")?.get(review.taskId)?.id, "other");
  assert.equal(participantReviews([namesake, review]), undefined);
});

test("actual screens render isolated routes, loading, recoverable errors and server-owned finalization in FR/EN", async () => {
  // Render the real components with React's server renderer. Services are mocked;
  // async lifecycle behavior is exercised above with controlled promises.
  const result = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { renderToStaticMarkup } from 'react-dom/server';
        import Editor from './src/features/ActivityEditor.tsx';
        import Control from './src/features/SessionControl.tsx';
        import { Login, OrganizerGate } from './src/features/Organizer.tsx';
        import { context } from 'organizer-test-context';
        export function access(locale = 'fr', state = 'loading') {
          context.locale = locale; context.organizerStates = [state, undefined];
          return renderToStaticMarkup(React.createElement(OrganizerGate, null, 'Allowed workspace'));
        }
        export function login(locale = 'fr') {
          context.locale = locale; context.organizerStates = undefined;
          return renderToStaticMarkup(React.createElement(Login));
        }
        export function editor(id, locale = 'fr') {
          context.params = { id }; context.locale = locale;
          // The form's key decides when it starts over.
          return { key: Editor().props.children.key, html: renderToStaticMarkup(React.createElement(Editor)) };
        }
        export function session(data, error, locale = 'fr') {
          context.params = { key: data?.session.id || 'session' }; context.locale = locale;
          context.session = { data, error, connected: true, seconds: 60, refresh: async () => {} };
          return { key: Control().key, html: renderToStaticMarkup(React.createElement(Control)) };
        }
      `,
      resolveDir: process.cwd(),
    },
    loader: { ".css": "empty" },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    define: {
      "location.origin": '"https://joumble.test"',
      "location.hash": '""',
    },
    plugins: [
      {
        name: "organizer-test-services",
        setup(builder) {
          builder.onResolve({ filter: /^react$/ }, (args) =>
            args.importer.endsWith("/features/Organizer.tsx")
              ? { path: "organizer-hooks", namespace: "organizer-test" }
              : undefined,
          );
          builder.onResolve(
            {
              filter:
                /organizer-test-context|^react-router$|\/lib\/(client\.ts|session\.ts|i18n\.tsx|preload\.ts)$/,
            },
            (args) => ({ path: args.path, namespace: "organizer-test" }),
          );
          builder.onLoad(
            { filter: /.*/, namespace: "organizer-test" },
            ({ path }) => ({
              contents:
                path === "organizer-test-context"
                  ? `export const context = {};`
                  : path === "organizer-hooks"
                    ? `import { context } from 'organizer-test-context'; export const useEffect = () => {}; export const useState = (initial) => [context.organizerStates?.length ? context.organizerStates.shift() : typeof initial === 'function' ? initial() : initial, () => {}];`
                    : path === "react-router"
                      ? `import React from 'react'; import { context } from 'organizer-test-context'; export const useParams = () => context.params; export const useLocation = () => ({pathname: '/app', search: ''}); export const useSearchParams = () => [new URLSearchParams()]; export const Navigate = () => null; export const useNavigate = () => () => {}; export function Link({to, children, ...props}) { return React.createElement('a', {href: to, ...props}, children); }`
                      : path.endsWith("i18n.tsx")
                        ? `import { context } from 'organizer-test-context'; export const useLocale = () => ({ locale: context.locale, setLocale() {}, t: (fr, en) => context.locale === 'en' ? en : fr });`
                        : path.endsWith("preload.ts")
                          ? `export function preloadOrganizer() {}`
                          : path.endsWith("session.ts")
                            ? `import { context } from 'organizer-test-context'; export const useSession = () => context.session; export const formatTime = () => '01:00';`
                            : `export const appConfig = () => ({mode: 'neon', configured: true}); export const lastWriteAt = () => 0; export const ORGANIZER_LISTS = 'lists'; export const organizerStorage = () => undefined; export class ApiError extends Error {} export async function api() {} export async function command() {} export async function logout() {} export function grantOrganizer() {} export function organizerGranted() { return false; } export function rememberSignIn() {} export async function localIdentity() {} export function supabase() {} export async function claimInvitation() {} export async function token() { return null; }`,
              resolveDir: process.cwd(),
            }),
          );
        },
      },
    ],
  });
  type Rendered = { key: string; html: string };
  const compiled = {
    exports: {} as {
      login: (locale?: string) => string;
      access: (locale?: string, state?: string) => string;
      editor: (id?: string, locale?: string) => Rendered;
      session: (data?: Snapshot, error?: unknown, locale?: string) => Rendered;
    },
  };
  new Function("require", "module", "exports", result.outputFiles[0].text)(
    createRequire(import.meta.url),
    compiled,
    compiled.exports,
  );
  const { editor, session, login, access } = compiled.exports;
  assert.match(access(), /Opening your workspace|Ouverture de votre espace/);
  assert.match(access("en", "denied"), /Ask for your organizer space/);
  assert.match(access("en", "denied"), /Send my request/);
  // Organizer access no longer asks for an invitation code.
  assert.doesNotMatch(access("en", "denied"), /Invitation code/);
  assert.match(access("en", "allowed"), /Allowed workspace/);
  // Sign-in asks for the address first; the password comes on the next step.
  assert.match(login(), /autoComplete="username"/i);
  assert.doesNotMatch(login(), /autoComplete="current-password"/i);
  assert.match(login("en"), /Ask for an account/);
  assert.notEqual(editor("A").key, editor("B").key);
  assert.notEqual(editor("A").key, editor().key);
  assert.match(editor("B").html, /Chargement de l’activité/);
  assert.doesNotMatch(editor("B").html, /challenge-phone/);
  assert.match(editor("B", "en").html, /Loading activity/);
  assert.match(editor().html, /challenge-phone/);
  assert.match(editor().html, /Préparer une partie/);
  assert.match(editor().html, /Ajouter un défi/);
  assert.match(session().html, /Chargement de la partie/);
  assert.match(
    session(undefined, new Error("offline"), "en").html,
    /Try again/,
  );
  const snapshot: Snapshot = {
    session: {
      id: "session-A",
      code: "ABC123",
      title: "Workshop",
      description: "",
      state: "review",
      mode: "reviewed-tasks",
      version: 1,
      durationMinutes: 30,
      capacity: 100,
      speedBonus: false,
      startedAt: null,
      endsAt: null,
      revision: 1,
      tasks: [],
      archivedAt: null,
    },
    leaderboard: [],
    reviews: [],
  };
  const publish = (html: string) =>
    html
      .match(/<button\b[^>]*>[\s\S]*?<\/button>/g)
      ?.find((button) => button.includes("Publier les résultats")) || "";
  assert.match(publish(session(snapshot).html), /Publier les résultats/);
  assert.doesNotMatch(publish(session(snapshot).html), /disabled/);
  assert.match(
    session(snapshot).html,
    /classement définitif et ferme les corrections/,
  );
  assert.match(session(snapshot, undefined, "en").html, /cannot be undone/);
  assert.match(
    session({ ...snapshot, reviews: undefined }).html,
    /demandes sont indisponibles/,
  );
  const longReview = {
    ...review,
    status: "pending" as const,
    participantName: "Camille du collectif des ateliers partagés",
    taskTitle: "Un défi long ".repeat(16).slice(0, 200),
    feedback: "Un retour privé détaillé. ".repeat(25).slice(0, 500),
    maxPoints: 10000,
    basePoints: 0,
  };
  const reviewMarkup = session({ ...snapshot, reviews: [longReview] }).html;
  assert.match(reviewMarkup, /value="0"/);
  assert.match(reviewMarkup, /max="10000"/);
  assert.match(reviewMarkup, /Retour privé/);
  assert.match(reviewMarkup, /<textarea[^>]*maxLength="500"/i);
  assert.match(reviewMarkup, /Camille du collectif/);
  assert.match(
    publish(session({ ...snapshot, reviews: undefined }).html),
    /disabled/,
  );
  assert.match(
    publish(
      session({ ...snapshot, reviews: [{ ...review, status: "pending" }] })
        .html,
    ),
    /disabled/,
  );
  assert.match(
    publish(session(snapshot, new Error("offline")).html),
    /disabled/,
  );
  const finished = {
    ...snapshot,
    session: { ...snapshot.session, state: "finished" as const },
  };
  assert.doesNotMatch(session(finished).html, /<form|Publier les résultats/);
  assert.match(session(finished, undefined, "en").html, /Reviews are closed/);
  assert.notEqual(
    session(snapshot).key,
    session({ ...snapshot, session: { ...snapshot.session, id: "session-B" } })
      .key,
  );
});
