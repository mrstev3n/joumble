import { test } from "node:test";
import assert from "node:assert/strict";
import {
  QuizReadCoordinator,
  type QuizReadChange,
  type QuizCoordinatorOptions,
} from "../worker/quiz/read-coordinator.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { defaultQuizSettings, type QuizContent } from "../shared/quiz.ts";
import {
  emptyQuizState,
  type LoadedQuizGame,
  type QuizActor,
  type ScopedQuizStore,
} from "../worker/quiz/store.ts";

async function fixture(
  options: Pick<
    QuizCoordinatorOptions,
    "checkpoint" | "deadlineTickCommitted"
  > = {},
) {
  let state = emptyQuizState();
  let cache: LoadedQuizGame | undefined;
  let revision = 0;
  let now = Date.parse("2026-11-01T12:00:00Z");
  let allowed = true;
  let headCalls = 0;
  let loads = 0;
  let authorizationChecks = 0;
  let failBeforeCommit = false;
  let failAfterCommit = false;
  let headGate: Promise<void> | undefined;
  let commitGate: Promise<void> | undefined;
  const owner: QuizActor = { id: crypto.randomUUID(), kind: "organizer" };
  const player: QuizActor = { id: crypto.randomUUID(), kind: "participant" };
  const other: QuizActor = { id: crypto.randomUUID(), kind: "participant" };
  const store: ScopedQuizStore = {
    transaction: async (fn, options) => {
      const next = structuredClone(state);
      const before = JSON.stringify(next);
      const result = await fn({ state: next, now });
      await commitGate;
      if (failBeforeCommit) throw new Error("service_unavailable");
      if (before !== JSON.stringify(next)) revision++;
      state = next;
      if (failAfterCommit) throw new Error("commit_uncertain");
      const key =
        options?.scope.kind === "game" ? options.scope.key : undefined;
      const game = state.games.find(
        (game) => game.id === key || game.code === key,
      );
      if (game)
        cache = {
          game: structuredClone(game),
          storageRevision: revision,
          serverNow: now,
        };
      return result;
    },
    head: async () => {
      headCalls++;
      await headGate;
      return { storageRevision: revision, serverNow: now };
    },
    loadGame: async (key) => {
      loads++;
      const game = state.games.find(
        (game) => game.id === key || game.code === key,
      );
      if (!game) throw new Error("not_found");
      cache = {
        game: structuredClone(game),
        storageRevision: revision,
        serverNow: now,
      };
      return structuredClone(cache);
    },
    cachedGame: (key) =>
      cache && (cache.game.id === key || cache.game.code === key)
        ? structuredClone(cache)
        : undefined,
    clearCache: () => {
      cache = undefined;
    },
  };
  const service = new QuizService(store, {
    authorize: async (_tx, actor) => {
      authorizationChecks++;
      if (actor.id !== owner.id || !allowed) throw new Error("forbidden");
    },
    validateMedia: async () => {},
  });
  const content: QuizContent = {
    mode: "synchronized-quiz",
    version: 1,
    title: "Coordinated fixture",
    description: "",
    settings: {
      ...defaultQuizSettings,
      countdownSeconds: 0,
      answerSeconds: 120,
    },
    questions: [
      {
        id: "q1",
        internalTitle: "Private",
        text: "2+2 ?",
        media: [],
        choices: [
          {
            id: "a",
            text: "4",
            media: [],
            explanation: "Private A",
            explanationMedia: [],
          },
          {
            id: "b",
            text: "5",
            media: [],
            explanation: "Private B",
            explanationMedia: [],
          },
        ],
        correctChoiceId: "a",
        explanation: "Private correction",
        explanationMedia: [],
        timing: {},
      },
    ],
  };
  const command = (
    actor: QuizActor,
    action: string,
    payload: Record<string, unknown>,
  ) => service.command(actor, action, payload, crypto.randomUUID());
  const a = await command(owner, "save_activity", {
    workspaceId: crypto.randomUUID(),
    content,
  });
  const created = await command(owner, "create_session", {
    activityId: a.activityId,
  });
  const id = created.sessionId!;
  const expected = () => {
    const game = state.games[0];
    return {
      sessionId: id,
      phaseRevision: game.phaseRevision,
      driverEpoch: game.driverEpoch,
      questionId: game.phase === "question" ? "q1" : null,
    };
  };
  await command(owner, "open", expected());
  const paired = await command(owner, "claim_projection", expected());
  await service.presence(id, paired.projectionToken!);
  for (const actor of [player, other])
    await command(actor, "join", {
      code: state.games[0].code,
      name: actor === player ? "Player" : "Other",
    });
  await command(owner, "start", expected());
  await service.tick();
  store.clearCache();
  headCalls = loads = authorizationChecks = 0;
  const events: QuizReadChange[] = [];
  const coordinator = new QuizReadCoordinator(store, service, {
    now: () => now,
    onChange: (change) => events.push(change),
    ...options,
  });
  return {
    id,
    owner,
    player,
    other,
    store,
    service,
    coordinator,
    events,
    expected,
    counts: () => ({ headCalls, loads, authorizationChecks }),
    state: () => state,
    advance: (ms: number) => {
      now += ms;
    },
    denyOwner: () => {
      allowed = false;
    },
    beforeCommitFailure: (on: boolean) => {
      failBeforeCommit = on;
    },
    afterCommitFailure: (on: boolean) => {
      failAfterCommit = on;
    },
    holdHead: (gate: Promise<void> | undefined) => {
      headGate = gate;
    },
    holdCommit: (gate: Promise<void> | undefined) => {
      commitGate = gate;
    },
    externalExclude: () => {
      state.games[0].players[0].excluded = true;
      state.games[0].revision++;
      revision++;
    },
    answer: (
      actor = player,
      choiceId = "a",
      answerRevision = 0,
      requestId = crypto.randomUUID(),
    ) =>
      coordinator.command(
        actor,
        "answer",
        {
          ...expected(),
          choiceId,
          expectedAnswerRevision: answerRevision,
        },
        requestId,
      ),
  };
}

test("100 concurrent participant reads share one head and one scoped fill, with isolated personal answers", async () => {
  const f = await fixture();
  const views = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      f.coordinator.snapshot(f.id, i % 2 ? f.player : f.other),
    ),
  );
  assert.deepEqual(f.counts(), {
    headCalls: 1,
    loads: 1,
    authorizationChecks: 0,
  });
  assert.equal(views[0].participant?.name, "Other");
  assert.equal(views[1].participant?.name, "Player");
  assert.equal(views[0].correction, null);
  assert.equal(JSON.stringify(views).includes("Private correction"), false);
  views[0].session.title = "client mutation";
  assert.equal(
    (await f.coordinator.snapshot(f.id, f.other)).session.title,
    "Coordinated fixture",
  );
  f.advance(1000);
  await Promise.all(
    Array.from({ length: 100 }, () => f.coordinator.snapshot(f.id, f.player)),
  );
  assert.equal(f.counts().headCalls, 2);
  assert.equal(f.counts().loads, 1);
});

test("a committed answer advances the hot cache without another full load and notifies only its actor plus staff", async () => {
  const f = await fixture();
  await f.coordinator.snapshot(f.id, f.player);
  await f.answer();
  const personal = await f.coordinator.snapshot(f.id, f.player);
  const other = await f.coordinator.snapshot(f.id, f.other);
  assert.equal(personal.participant?.answer?.choiceId, "a");
  assert.equal(other.participant?.answer, null);
  assert.equal(f.counts().loads, 1);
  assert.deepEqual(
    f.events.map((event) => [event.kind, event.actorId]),
    [
      ["answer", f.player.id],
      ["summary", undefined],
    ],
  );
});

test("a read queued behind a mutation sees the commit and no speculative answer is acknowledged", async () => {
  const f = await fixture();
  await f.coordinator.snapshot(f.id, f.player);
  let release: (() => void) | undefined;
  f.holdCommit(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  let acknowledged = false;
  const answer = f.answer().then(() => {
    acknowledged = true;
  });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(acknowledged, false);
  assert.deepEqual(f.store.cachedGame(f.id)?.game.players[0].answers, {});
  const read = f.coordinator.snapshot(f.id, f.player);
  release!();
  await answer;
  assert.equal((await read).participant?.answer?.choiceId, "a");
  assert.equal(f.counts().loads, 1);
});

test("an excluded actor cannot read a warm cache and organizer revocation is checked on every request", async () => {
  const f = await fixture();
  const s = await f.coordinator.snapshot(f.id, f.owner);
  await f.coordinator.command(
    f.owner,
    "exclude",
    { ...f.expected(), participantId: s.control!.participants![0].id },
    crypto.randomUUID(),
  );
  await assert.rejects(f.coordinator.snapshot(f.id, f.player), /forbidden/);
  assert.equal(
    (await f.coordinator.snapshot(f.id, f.other)).participant?.name,
    "Other",
  );
  f.denyOwner();
  await assert.rejects(f.coordinator.snapshot(f.id, f.owner), /forbidden/);
});

test("expired TTL detects an out-of-band version and deadline reads apply a real fenced transition", async () => {
  const f = await fixture();
  await f.coordinator.snapshot(f.id, f.player);
  f.externalExclude();
  f.advance(1000);
  await assert.rejects(f.coordinator.snapshot(f.id, f.player), /forbidden/);
  assert.equal(f.counts().loads, 2);
  f.advance(120000);
  const next = await f.coordinator.snapshot(f.id, f.other);
  // Missing presence pauses using the real engine; no cached deadline may reveal a correction.
  assert.equal(next.session.paused, true);
  assert.equal(next.correction, null);
  assert.equal(f.events.at(-1)?.kind, "phase");
});

test("a deadline read retains the scheduler-delay fence and checkpoints only its committed tick", async () => {
  const start = Date.parse("2026-11-01T12:00:00Z");
  const checkpoints: number[] = [];
  const f = await fixture({
    checkpoint: () => start,
    deadlineTickCommitted: (_id, now) => {
      checkpoints.push(now);
    },
  });
  await f.coordinator.snapshot(f.id, f.player);
  f.advance(120000);
  const paused = await f.coordinator.snapshot(f.id, f.player);
  assert.equal(paused.session.pauseReason, "scheduler_delayed");
  assert.equal(paused.session.paused, true);
  assert.equal(paused.correction, null);
  assert.deepEqual(checkpoints, [start + 120000]);
});

test("failed commit cannot publish a changed answer and a lost ack replays the durable receipt", async () => {
  const f = await fixture();
  await f.coordinator.snapshot(f.id, f.player);
  f.beforeCommitFailure(true);
  await assert.rejects(f.answer(), /service_unavailable/);
  assert.equal(f.store.cachedGame(f.id), undefined);
  f.beforeCommitFailure(false);
  assert.equal(
    (await f.coordinator.snapshot(f.id, f.player)).participant?.answer,
    null,
  );
  const id = crypto.randomUUID();
  f.afterCommitFailure(true);
  await assert.rejects(f.answer(f.player, "a", 0, id), /commit_uncertain/);
  f.afterCommitFailure(false);
  const replay = await f.answer(f.player, "a", 0, id);
  assert.equal(replay.answer?.revision, 1);
  assert.equal(
    (await f.coordinator.snapshot(f.id, f.player)).participant?.answer
      ?.revision,
    1,
  );
});

test("external invalidation fences an in-flight fill and a new coordinator recovers from durable state", async () => {
  const f = await fixture();
  let release: (() => void) | undefined;
  f.holdHead(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  const pending = f.coordinator.snapshot(f.id, f.player);
  await new Promise<void>((resolve) => setImmediate(resolve));
  f.coordinator.invalidate();
  release!();
  await assert.rejects(pending, /service_unavailable/);
  assert.equal(f.store.cachedGame(f.id), undefined);
  f.holdHead(undefined);
  await f.answer();
  f.store.clearCache();
  const restored = new QuizReadCoordinator(f.store, f.service);
  assert.equal(
    (await restored.snapshot(f.id, f.player)).participant?.answer?.choiceId,
    "a",
  );
});
