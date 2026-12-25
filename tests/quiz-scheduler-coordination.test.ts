import { test } from "node:test";
import assert from "node:assert/strict";
import { runtimeLoader, runtimeSnapshot } from "./quiz-runtime-fixture.ts";

function fixture(optimized = true) {
  const id = "10000000-0000-4000-8000-000000000001";
  let row:
    | { session_id: string; generation: number; last_tick_at: number | null }
    | undefined;
  let alarm: number | null = null;
  let coordinatorTicks = 0;
  let legacyTicks = 0;
  let directSchedule:
    ((id: string, action: string, epoch: number) => Promise<void>) | undefined;
  let tickResult = {
    now: Date.now(),
    continue: true,
    nextAt: Date.now() + 1000,
    stale: false,
  };
  const ctx = {
    blockConcurrencyWhile: async (fn: () => Promise<void>) => fn(),
    storage: {
      sql: {
        exec: (query: string, ...params: any[]) => {
          if (query.startsWith("insert into schedule") && !row)
            row = {
              session_id: params[0],
              generation: Number(params[1] ?? 0),
              last_tick_at: null,
            };
          if (query.includes("set last_tick_at=null,generation=")) {
            row!.last_tick_at = null;
            row!.generation = Number(params[0]);
          }
          if (
            query.includes("set last_tick_at=?") &&
            row &&
            row.generation === params[1]
          )
            row.last_tick_at = Number(params[0]);
          return {
            toArray: () => (row ? [{ ...row }] : []),
            one: () => ({ ...row }),
          };
        },
      },
      getAlarm: async () => alarm,
      setAlarm: async (at: number) => {
        alarm = at;
      },
    },
  };
  // runtimeLoader's ES5 fixture target invokes its base with .call().
  function Base(this: any, value: typeof ctx, env: any) {
    this.ctx = value;
    this.env = env;
  }
  const snapshot = runtimeSnapshot();
  snapshot.session.id = id;
  const commands: unknown[][] = [];
  class Coordinator {
    constructor(_store: unknown, _service: unknown, _options: unknown) {}
    snapshot() {
      return Promise.resolve(snapshot);
    }
    command(...args: unknown[]) {
      commands.push(args);
      return Promise.resolve({ sessionId: id });
    }
    presence() {
      return Promise.resolve({ ok: true });
    }
    tick() {
      coordinatorTicks++;
      return Promise.resolve(tickResult);
    }
  }
  class Service {
    constructor(_store: unknown, hooks: any) {
      directSchedule = hooks.schedule;
    }
    tickSession() {
      legacyTicks++;
      return Promise.resolve(tickResult);
    }
  }
  const load = runtimeLoader({
    "cloudflare:workers": { DurableObject: Base },
    "/quiz/service.ts": { QuizService: Service },
    "/quiz/neon-store.ts": { neonQuizStore: () => ({}) },
    "/quiz-access/hooks.ts": { quizAccessHooks: {} },
    "/quiz/read-coordinator.ts": { QuizReadCoordinator: Coordinator },
    "/quiz/live.ts": {
      QuizLiveHub: class {
        notify() {}
        upgrade() {
          return Promise.resolve(new Response("upgrade delegated"));
        }
        message() {}
        close() {}
      },
    },
  });
  const { QuizScheduler } = load("worker/quiz/scheduler.ts");
  const object = new QuizScheduler(ctx, {
    QUIZ_RUNTIME_ENABLED: "true",
    ...(optimized ? { QUIZ_READ_OPTIMIZED_ENABLED: "true" } : {}),
    NEON_DATABASE_URL: "postgres://synthetic",
  });
  return {
    id,
    object,
    commands,
    row: () => row,
    alarm: () => alarm,
    counts: () => ({ coordinatorTicks, legacyTicks }),
    schedule: (...args: Parameters<NonNullable<typeof directSchedule>>) =>
      directSchedule!(...args),
    result: (patch: Partial<typeof tickResult>) => {
      tickResult = { ...tickResult, ...patch };
    },
  };
}

test("optimized RPC binds one game and routes through its persistent coordinator", async () => {
  const f = fixture();
  const actor = { id: crypto.randomUUID(), kind: "organizer" };
  await f.object.snapshot(f.id, actor);
  assert.equal(f.row()?.session_id, f.id);
  assert.equal(f.alarm(), null);
  assert.throws(
    () => f.object.snapshot("10000000-0000-4000-8000-000000000002", actor),
    /conflict_revision/,
  );
  await assert.rejects(
    f.object.command(
      f.id,
      actor,
      "answer",
      { sessionId: "other" },
      crypto.randomUUID(),
    ),
    /invalid_payload/,
  );
  await f.object.command(
    f.id,
    actor,
    "answer",
    { sessionId: f.id },
    crypto.randomUUID(),
  );
  assert.equal(f.commands.length, 1);
  await f.schedule(f.id, "start", 3);
  assert.equal(f.row()?.generation, 3);
  assert.ok(f.alarm() !== null);
});

test("optimized alarm preserves generation fences and stops rescheduling terminal/stale work", async () => {
  const f = fixture();
  await f.object.ensure(f.id, 4);
  await f.object.ensure(f.id, 2);
  assert.equal(f.row()?.generation, 4);
  await f.object.alarm();
  assert.deepEqual(f.counts(), { coordinatorTicks: 1, legacyTicks: 0 });
  const checkpoint = f.row()?.last_tick_at;
  const alarm = f.alarm();
  f.result({ stale: true, now: Date.now() + 10000 });
  await f.object.alarm();
  assert.equal(f.row()?.last_tick_at, checkpoint);
  assert.equal(f.alarm(), alarm);
  f.result({ stale: false, continue: false });
  await f.object.alarm();
  assert.equal(f.alarm(), alarm);
});

test("missing opt-in flag keeps the legacy scheduler and refuses optimized RPC", async () => {
  const f = fixture(false);
  assert.throws(
    () => f.object.snapshot(f.id, null, true),
    /service_unavailable/,
  );
  await f.object.ensure(f.id, 0);
  await f.object.alarm();
  assert.deepEqual(f.counts(), { coordinatorTicks: 0, legacyTicks: 1 });
  assert.equal(
    (await f.object.fetch(new Request("https://example.test"))).status,
    503,
  );
});
