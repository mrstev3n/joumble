import { test } from "node:test";
import assert from "node:assert/strict";
import type { Snapshot } from "../shared/contracts.ts";
import {
  canSubmit,
  createActionGate,
  createSessionLookup,
  reopenParticipation,
} from "../src/features/participant-flow/state.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function snapshot(code = "AB12CD34"): Snapshot {
  return {
    session: {
      id: code,
      code,
      title: code,
      description: "",
      state: "running",
      mode: "reviewed-tasks",
      version: 1,
      durationMinutes: 10,
      capacity: 100,
      speedBonus: false,
      startedAt: null,
      endsAt: "2026-10-29T12:00:00Z",
      revision: 1,
      tasks: [],
      archivedAt: null,
    },
    leaderboard: [],
    participant: { id: "p", name: "Player", score: 0, submissions: [] },
  };
}

test("session lookup: inverted replies keep the current code and preview together", async () => {
  const a = deferred<Snapshot>(),
    b = deferred<Snapshot>();
  const requested: string[] = [];
  const lookup = createSessionLookup((code) => {
    requested.push(code);
    return code === "A" ? a.promise : b.promise;
  });
  const first = lookup.search(" A ");
  assert.deepEqual(lookup.getSnapshot(), { code: "A", status: "loading" });
  lookup.reset("B");
  const second = lookup.search("B");
  b.resolve(snapshot("B"));
  await second;
  a.resolve(snapshot("A"));
  await first;
  assert.deepEqual(requested, ["A", "B"]);
  assert.equal(lookup.getSnapshot().code, "B");
  assert.equal(lookup.getSnapshot().preview?.session.code, "B");
  assert.equal(lookup.getSnapshot().status, "ready");
});

test("session lookup: edit or route teardown invalidates pending success and error", async () => {
  for (const rejected of [false, true]) {
    const pending = deferred<Snapshot>();
    const lookup = createSessionLookup(() => pending.promise, "A");
    const first = lookup.search("A");
    lookup.reset("B");
    if (rejected) pending.reject(new Error("offline"));
    else pending.resolve(snapshot("A"));
    await first;
    assert.deepEqual(lookup.getSnapshot(), { code: "B", status: "idle" });
    const obsolete = lookup.search("B");
    lookup.invalidate();
    const atTeardown = lookup.getSnapshot();
    await obsolete;
    assert.equal(lookup.getSnapshot(), atTeardown);
  }
});

test("session lookup: current failure clears old preview and allows retry", async () => {
  let attempts = 0;
  const error = new Error("offline");
  const lookup = createSessionLookup(async () => {
    if (++attempts === 2) throw error;
    return snapshot();
  });
  const changes: string[] = [];
  const stop = lookup.subscribe(() =>
    changes.push(lookup.getSnapshot().status),
  );
  await lookup.search("AB12CD34");
  await lookup.search("AB12CD34");
  assert.equal(lookup.getSnapshot().status, "error");
  assert.equal(lookup.getSnapshot().preview, undefined);
  assert.equal(lookup.getSnapshot().error, error);
  await lookup.search("AB12CD34");
  assert.equal(lookup.getSnapshot().status, "ready");
  assert.equal(lookup.getSnapshot().error, undefined);
  assert.deepEqual(changes, [
    "loading",
    "ready",
    "loading",
    "error",
    "loading",
    "ready",
  ]);
  stop();
  await lookup.search(" ");
  assert.equal(attempts, 3);
  assert.deepEqual(lookup.getSnapshot(), { code: "", status: "idle" });
});

test("participant actions: rapid duplicate leave and competing submit run once, retry after failure works", async () => {
  const gate = createActionGate();
  const pending = deferred<void>();
  const commands: string[] = [];
  const first = gate.run(async () => {
    commands.push("leave");
    await pending.promise;
  });
  await gate.run(async () => {
    commands.push("leave");
  });
  await gate.run(async () => {
    commands.push("submit");
  });
  assert.deepEqual(commands, ["leave"]);
  pending.reject(new Error("offline"));
  await assert.rejects(first, /offline/);
  await gate.run(async () => {
    commands.push("leave-retry");
  });
  assert.deepEqual(commands, ["leave", "leave-retry"]);
});

test("returning participant: a departure is re-admitted before the game screen opens", async () => {
  const refused = Object.assign(new Error("forbidden"), { code: "forbidden" });
  const calls: string[] = [];
  const probe = (outcome?: unknown) => async () => {
    calls.push("presence");
    if (outcome) throw outcome;
  };
  const rejoin = (outcome?: unknown) => async () => {
    calls.push("join");
    if (outcome) throw outcome;
  };
  // Still admitted: nothing else is sent.
  await reopenParticipation(probe(), rejoin());
  assert.deepEqual(calls, ["presence"]);
  // Left earlier: the same identity joins again, then the game screen may open.
  calls.length = 0;
  await reopenParticipation(probe(refused), rejoin());
  assert.deepEqual(calls, ["presence", "join"]);
  // Re-admission refused (full, admissions closed): the caller keeps the entry form.
  calls.length = 0;
  const full = Object.assign(new Error("full"), { code: "full" });
  await assert.rejects(
    reopenParticipation(probe(refused), rejoin(full)),
    /full/,
  );
  assert.deepEqual(calls, ["presence", "join"]);
  // Finished game or network failure: the game screen keeps handling those.
  for (const other of [
    Object.assign(new Error("closed"), { code: "closed" }),
    new Error("offline"),
  ]) {
    calls.length = 0;
    await reopenParticipation(probe(other), rejoin());
    assert.deepEqual(calls, ["presence"]);
  }
});

test("participant submission: zero countdown, absent participation and closed states block action", () => {
  const data = snapshot();
  assert.equal(canSubmit(data, 1), true);
  assert.equal(canSubmit(data, 0), false);
  assert.equal(canSubmit(data, -1), false);
  assert.equal(canSubmit(data, null), false);
  assert.equal(canSubmit(undefined, 10), false);
  assert.equal(canSubmit({ ...data, participant: undefined }, 10), false);
  for (const state of ["draft", "lobby", "review", "finished"] as const)
    assert.equal(
      canSubmit({ ...data, session: { ...data.session, state } }, 10),
      false,
    );
});

// Render the actual feature trees, replacing only service/session boundaries.
// This proves content/privacy/closed-state structure; browser reflow is checked separately.
async function renderFeature(
  feature: "Participant" | "Projection" | "Join",
  data: Snapshot | undefined,
  {
    locale = "fr",
    seconds = 120,
    error,
    errorCode,
  }: {
    locale?: "fr" | "en";
    seconds?: number | null;
    error?: Error;
    errorCode?: string;
  } = {},
) {
  const { readFileSync } = await import("node:fs");
  const { createRequire } = await import("node:module");
  const path = await import("node:path");
  const { default: ts } = await import("typescript");
  const { default: React } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { StaticRouter } = await import("react-router");
  const require = createRequire(import.meta.url);
  class FixtureApiError extends Error {
    code: string;
    constructor(code: string) {
      super(code);
      this.code = code;
    }
  }
  const serviceError = errorCode ? new FixtureApiError(errorCode) : error;
  const cache = new Map<string, { exports: any }>();
  const load = (file: string): any => {
    if (file.endsWith(".css")) return {};
    if (file.endsWith("/lib/client.ts"))
      return {
        appConfig: () => ({ mode: "local" }),
        ApiError: FixtureApiError,
      };
    if (file.endsWith("/lib/session.ts"))
      return {
        useSession: () => ({
          data,
          seconds,
          error: serviceError,
          connected: true,
          refresh: async () => {},
        }),
        formatTime: (s: number | null) =>
          s === null
            ? "—"
            : `${Math.floor(s / 60)
                .toString()
                .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`,
      };
    if (cache.has(file)) return cache.get(file)!.exports;
    const module = { exports: {} };
    cache.set(file, module);
    const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: file,
    }).outputText;
    new Function("require", "module", "exports", compiled)(
      (specifier: string) =>
        specifier.startsWith(".")
          ? load(path.resolve(path.dirname(file), specifier))
          : require(specifier),
      module,
      module.exports,
    );
    return module.exports;
  };
  const module = load(
    path.resolve(
      `src/features/${feature === "Join" ? "Participant" : feature}.tsx`,
    ),
  );
  const Component = feature === "Join" ? module.Join : module.default;
  const { LocaleProvider } = load(path.resolve("src/lib/i18n.tsx"));
  const previousStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  const previousLocation = Object.getOwnPropertyDescriptor(
    globalThis,
    "location",
  );
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => locale },
  });
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { origin: "http://127.0.0.1", host: "127.0.0.1" },
  });
  try {
    return renderToStaticMarkup(
      React.createElement(
        StaticRouter,
        { location: "/" },
        React.createElement(LocaleProvider, {}, React.createElement(Component)),
      ),
    );
  } finally {
    if (previousStorage)
      Object.defineProperty(globalThis, "localStorage", previousStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
    if (previousLocation)
      Object.defineProperty(globalThis, "location", previousLocation);
    else Reflect.deleteProperty(globalThis, "location");
  }
}
function reviewedSnapshot(): Snapshot {
  const data = snapshot();
  data.session.title =
    "Atelier de fabrication collective — un titre de session volontairement long";
  data.session.tasks = ["complete", "partial", "pending", "refused"].map(
    (id) => ({
      id,
      title: id,
      description: "Travail hors de Joumble",
      points: 10,
    }),
  );
  data.participant!.score = 17;
  data.participant!.submissions = [
    {
      id: "s1",
      taskId: "complete",
      status: "accepted",
      basePoints: 10,
      attempt: 1,
      receivedAt: "2026-10-30T10:00:00Z",
      feedback: "PRIVATE_COMPLETE",
    },
    {
      id: "s2",
      taskId: "partial",
      status: "accepted",
      basePoints: 7,
      attempt: 1,
      receivedAt: "2026-10-30T10:00:01Z",
      feedback: "PRIVATE_PARTIAL",
    },
    {
      id: "s3",
      taskId: "pending",
      status: "pending",
      basePoints: null,
      attempt: 1,
      receivedAt: "2026-10-30T10:00:02Z",
      feedback: "",
    },
    {
      id: "s4",
      taskId: "refused",
      status: "refused",
      basePoints: null,
      attempt: 1,
      receivedAt: "2026-10-30T10:00:03Z",
      feedback: "PRIVATE_REFUSAL",
    },
  ];
  data.leaderboard = [
    { id: "p", name: "Player", score: 17, rank: 1 },
    { id: "other", name: "Other", score: 17, rank: 1 },
  ];
  return data;
}
for (const locale of ["fr", "en"] as const) {
  test(`participant rendered ${locale}: partial/full/pending/refusal, exact points and resubmission`, async () => {
    const html = await renderFeature("Participant", reviewedSnapshot(), {
      locale,
    });
    assert.match(html, /10 \/ 10/);
    assert.match(html, /7 \/ 10/);
    assert.match(
      html,
      locale === "fr" ? /Partiellement validé/ : /Partially accepted/,
    );
    assert.match(
      html,
      locale === "fr" ? /En attente de validation/ : /Pending review/,
    );
    assert.match(
      html,
      locale === "fr"
        ? /Demander une nouvelle validation/
        : /Request another review/,
    );
    assert.match(html, /PRIVATE_COMPLETE/);
    assert.match(html, /PRIVATE_PARTIAL/);
    assert.match(html, /PRIVATE_REFUSAL/);
    assert.equal(
      (
        html.match(
          /<button[^>]*aria-label="(?:Demander une|Request another)[^"]*"/g,
        ) || []
      ).length,
      1,
    );
    // Leaving is confirmed in place; the return conditions show at that moment.
    assert.match(html, locale === "fr" ? /Quitter la partie/ : /Leave game/);
  });
  test(`participant rendered ${locale}: closed states prevent requests and final scores expose tied ranks`, async () => {
    for (const state of ["running", "review", "finished"] as const) {
      const data = reviewedSnapshot();
      data.session.state = state;
      const html = await renderFeature("Participant", data, {
        locale,
        seconds: 0,
      });
      const requests = [...html.matchAll(/<button([^>]*)>/g)].filter((match) =>
        /aria-label="(?:Demander une nouvelle validation|Request another review)/.test(
          match[1],
        ),
      );
      if (state === "running") {
        assert.equal(requests.length, 1);
        assert.match(requests[0][1], /disabled=""/);
      } else assert.equal(requests.length, 0);
      if (state === "finished") {
        assert.match(
          html,
          locale === "fr" ? /Résultats définitifs/ : /Final results/,
        );
        assert.equal([...html.matchAll(/class="rank">1<\/strong>/g)].length, 2);
        assert.match(
          html,
          locale === "fr"
            ? /À score égal, même rang/
            : /Equal scores share the same rank/,
        );
      }
    }
  });
  test(`projection rendered ${locale}: privacy, visible QR, exact public ranks and closed admissions`, async () => {
    const data = reviewedSnapshot();
    const html = await renderFeature("Projection", data, { locale });
    assert.doesNotMatch(
      html,
      /PRIVATE_COMPLETE|PRIVATE_PARTIAL|PRIVATE_REFUSAL|Travail hors de Joumble|task-top/,
    );
    assert.equal([...html.matchAll(/data-rank="1"/g)].length, 2);
    assert.match(html, /AB12CD34/);
    assert.match(html, /<svg[^>]+role="img"|<title>/);
    // The sound switch is the only control: the room starts silent.
    assert.doesNotMatch(
      html.replace(
        /<button type="button" class="quiz-sound"[\s\S]*?<\/button>/,
        "",
      ),
      /<button|<select/,
    );
    data.session.state = "review";
    const review = await renderFeature("Projection", data, {
      locale,
      seconds: 0,
    });
    assert.match(html, /croom-qr/);
    assert.doesNotMatch(review, /croom-qr|croom-code/);
    assert.match(
      review,
      locale === "fr"
        ? /scores restent provisoires/
        : /Scores stay provisional/,
    );
  });
}
test("participant content: zero remains zero; valid high score and synthetic Unicode stay native", async () => {
  const data = reviewedSnapshot();
  data.participant!.name = "Zoë — مريم — 東京 👩🏽‍🔬 — L’atelier du collectif";
  data.participant!.score = 0;
  data.leaderboard = [
    { id: "p", name: data.participant!.name, score: 0, rank: 1 },
  ];
  data.participant!.submissions[0].basePoints = 0;
  data.participant!.submissions[1].basePoints = 0;
  data.participant!.submissions[1].feedback =
    "Retour synthétique très long — ".repeat(15) + "END_FEEDBACK";
  data.session.tasks[1].title = "TitreSansEspace".repeat(13);
  assert.ok(data.session.tasks[1].title.length <= 200);
  assert.ok(data.participant!.submissions[1].feedback.length <= 500);
  const zero = await renderFeature("Participant", data);
  assert.match(zero, /class="play-score-value">0<small>/);
  assert.match(zero, /0 \/ 10/);
  assert.match(zero, /END_FEEDBACK/);
  assert.match(zero, /東京/);
  data.session.speedBonus = true;
  data.session.tasks = [
    { id: "high", title: "Grand défi", description: "", points: 1000 },
    { id: "small", title: "Petit défi", description: "", points: 3 },
  ];
  data.participant!.score = 1009;
  data.leaderboard = [
    { id: "p", name: data.participant!.name, score: 1009, rank: 1 },
  ];
  data.participant!.submissions = [1000, 3].map((points, index) => ({
    id: `h${index}`,
    taskId: index ? "small" : "high",
    status: "accepted",
    basePoints: points,
    attempt: 1,
    receivedAt: "2026-10-30T10:00:00Z",
    feedback: "",
  }));
  const high = await renderFeature("Participant", data);
  assert.match(high, /class="play-score-value">1009<small>/);
  assert.match(high, /1000 \/ 1000/);
  assert.match(
    high,
    /Dont bonus de rapidité<!-- --> : \+<!-- -->6 pts|Dont bonus de rapidité : \+6 pts/,
  );
});
test("participant loading/error/missing identity expose a recovery path without claiming score recovery", async () => {
  const loading = await renderFeature("Participant", undefined);
  assert.match(loading, /role="status">Chargement/);
  const failed = await renderFeature("Participant", undefined, {
    error: new Error("offline"),
  });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /Réessayer/);
  assert.doesNotMatch(failed, /même pseudo ne suffit pas/);
  const missing = await renderFeature("Participant", {
    ...reviewedSnapshot(),
    participant: undefined,
  });
  assert.match(missing, /href="\/join\/AB12CD34"/);
  assert.match(missing, /même pseudo ne suffit pas/);
  for (const errorCode of ["unauthenticated", "forbidden"]) {
    const denied = await renderFeature("Participant", undefined, { errorCode });
    assert.match(denied, /role="alert"/);
    assert.match(denied, /href="\/join"/);
    assert.doesNotMatch(denied, /Reconnectez-vous|sign in again/);
  }
});
test("Join rendered: no account gate, code form and explicit search action", async () => {
  for (const locale of ["fr", "en"] as const) {
    const html = await renderFeature("Join", undefined, { locale });
    assert.match(html, /autoComplete="off"/i);
    assert.match(html, /maxLength="40"/i);
    assert.doesNotMatch(html, /type="password"|type="email"/);
  }
});

test("lobby and projection content: honest empty state, one participant, podium and multiple pages", async () => {
  const data = snapshot();
  data.session.state = "lobby";
  data.session.endsAt = null;
  const lobby = await renderFeature("Participant", data, { seconds: null });
  assert.match(lobby, /wait-screen/);
  assert.match(lobby, /Comment ça se passe/);
  assert.doesNotMatch(lobby, /Demander une validation/);
  const empty = await renderFeature("Projection", data, { seconds: null });
  assert.match(empty, /En attente des participants/);
  assert.match(empty, /<strong>0<\/strong> participants/);
  data.leaderboard = [{ id: "one", name: "Une personne", score: 0, rank: 1 }];
  const one = await renderFeature("Projection", data, { seconds: null });
  assert.match(one, /1 participant/);
  assert.match(one, /Une personne/);
  assert.doesNotMatch(one, /croom-podium/);
  data.leaderboard = Array.from({ length: 9 }, (_, index) => ({
    id: `p${index}`,
    name: `Personne ${index}`,
    score: 0,
    rank: 1,
  }));
  const pages = await renderFeature("Projection", data, { seconds: null });
  for (const entry of data.leaderboard)
    assert.match(pages, new RegExp(entry.name));
  assert.doesNotMatch(
    pages.replace(
      /<button type="button" class="quiz-sound"[\s\S]*?<\/button>/,
      "",
    ),
    /croom-podium|<button/,
  );
});

test("projection podium: native tied ranks, exact scores and remaining players are preserved", async () => {
  const data = snapshot();
  data.participant = undefined;
  data.session.tasks = [
    { id: "one", title: "Défi fictif", description: "", points: 100 },
  ];
  data.leaderboard = [
    { id: "a", name: "Première synthétique", score: 22, rank: 1 },
    { id: "b", name: "Deuxième synthétique", score: 22, rank: 1 },
    { id: "c", name: "Troisième synthétique", score: 0, rank: 3 },
    { id: "d", name: "Quatrième synthétique", score: 0, rank: 3 },
  ];
  const html = await renderFeature("Projection", data);
  assert.match(html, /aria-label="Podium provisoire"/);
  const podium = html.slice(
    html.indexOf("croom-podium"),
    html.indexOf("croom-side"),
  );
  assert.equal([...podium.matchAll(/data-rank="1"/g)].length, 2);
  assert.equal([...podium.matchAll(/data-rank="3"/g)].length, 1);
  assert.doesNotMatch(podium, /data-rank="2"/);
  assert.equal([...podium.matchAll(/data-score="22"/g)].length, 2);
  assert.match(html, /croom-rank-num">3<\/span>/);
  for (const score of data.leaderboard)
    assert.equal(html.split(score.name).length - 1, 1);
});
