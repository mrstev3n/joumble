/** Synthetic local fixture using the real API, coordinator, store and SQL. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createApi } from "../worker/api.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import { scopedPostgresQuizStore } from "../worker/quiz/scoped-store.ts";
import {
  postgresQuizStore,
  type QuizActor,
  type QuizGame,
} from "../worker/quiz/store.ts";
import {
  QuizReadCoordinator,
  type QuizChange,
} from "../worker/quiz/read-coordinator.ts";
import { ImmutableQuizMediaCache } from "../worker/quiz/media-cache.ts";
import type { QuizMediaBytes } from "../worker/quiz-access/routes.ts";
import {
  defaultQuizSettings,
  type QuizContent,
  type QuizSnapshot,
  type QuizCommandResult,
} from "../shared/quiz.ts";
import { database, HOST, OTHER } from "../tests/db/database.ts";
import { instrumentSqlBytes } from "./quiz-sql-byte-meter.ts";

export const BUDGET_START = Date.parse("2026-11-01T10:00:00Z");
const origin = "http://127.0.0.1:19891";
export const syntheticId = (index: number, prefix = "20000000") =>
  `${prefix}-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Real PNG fixture with a valid ancillary chunk, exactly the requested size. */
export async function budgetPng(index: number, size = 100_000) {
  const base = await readFile(
    new URL("../tests/fixtures/quiz-media/red.png", import.meta.url),
  );
  const padding = size - base.length - 12;
  assert.ok(padding >= 4);
  const chunk = Buffer.alloc(padding + 12, 65 + (index % 26));
  chunk.writeUInt32BE(padding, 0);
  chunk.write("tEXt", 4, "ascii");
  chunk.write("qa\0", 8, "ascii");
  chunk.writeUInt32BE(
    crc32(chunk.subarray(4, chunk.length - 4)),
    chunk.length - 4,
  );
  return Buffer.concat([
    base.subarray(0, base.length - 12),
    chunk,
    base.subarray(base.length - 12),
  ]);
}

export async function createBudgetFixture(
  options: {
    players?: number;
    questions?: number;
    legacy?: boolean;
    media?: boolean;
    manual?: boolean;
    partitioned?: boolean;
  } = {},
) {
  const db = await database(undefined, "neon");
  await db.exec(
    await readFile(
      new URL(
        "../database/migrations/20261101_quiz_scoped.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  let now = BUDGET_START;
  const clock = () => now;
  const meter = instrumentSqlBytes(db);
  const host: QuizActor = { id: HOST, kind: "organizer" };
  const other: QuizActor = { id: OTHER, kind: "organizer" };
  const players: QuizActor[] = Array.from(
    { length: options.players ?? 100 },
    (_, index) => ({ id: syntheticId(index), kind: "participant" }),
  );
  const identities = new Map(
    [host, other, ...players].map((actor) => [actor.id, actor]),
  );
  const scopedStore = scopedPostgresQuizStore(db, { clock });
  const legacy = postgresQuizStore(db);
  const store = options.legacy
    ? {
        transaction: <T>(fn: Parameters<typeof legacy.transaction<T>>[0]) =>
          legacy.transaction((tx) => fn({ ...tx, now })),
      }
    : scopedStore;
  const service = new QuizService(store, quizAccessHooks);
  const events: QuizChange[] = [];
  const coordinator = new QuizReadCoordinator(scopedStore, service, {
    now: clock,
    onChange: (event) => events.push(event),
  });
  const apiService = options.legacy
    ? service
    : new Proxy(service, {
        get(target, property) {
          if (["snapshot", "command", "presence"].includes(String(property)))
            return (coordinator as unknown as Record<string, unknown>)[
              String(property)
            ] instanceof Function
              ? (coordinator as any)[property].bind(coordinator)
              : undefined;
          const value = Reflect.get(target, property);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
  let mediaLoads = 0;
  const mediaCache = new ImmutableQuizMediaCache<QuizMediaBytes>(
    async ({ id, version }) => {
      mediaLoads++;
      return (
        await db.query<{ value: QuizMediaBytes }>(
          "select joumble.quiz_read_media($1::uuid,$2::integer) as value",
          [id, version],
        )
      ).rows[0].value;
    },
  );
  const api = createApi({
    config: { configured: true, mode: "local" },
    allowedOrigin: origin,
    verify: async (token) => identities.has(token),
    call: async () => {
      throw new Error("invalid_action");
    },
    quiz: {
      service: apiService,
      resolve: async (token) => identities.get(token) ?? null,
    },
    quizAccessMedia: {
      call: async (name, args, token) => {
        const actor = token ? identities.get(token) : undefined;
        if (!actor) throw new Error("unauthenticated");
        return db.transaction(async (tx) => {
          await tx.query(
            "select joumble.quiz_register_identity($1::uuid,$2::text)",
            [actor.id, actor.kind],
          );
          await tx.query("select set_config('joumble.actor_id',$1,true)", [
            actor.id,
          ]);
          await tx.exec("set local role joumble_actor");
          return (
            await tx.query<{ value: unknown }>(
              `select public.${name}($1::text,$2::jsonb) as value`,
              [args.p_action, JSON.stringify(args.p_payload)],
            )
          ).rows[0].value;
        });
      },
      getSnapshot: (key, token, projection) =>
        apiService.snapshot(
          key,
          token ? (identities.get(token) ?? null) : null,
          projection,
        ),
      readMedia: (ref) => mediaCache.get(ref),
    },
  });
  const http: Record<
    string,
    {
      requests: number;
      responseBytes: number;
      statuses: Record<number, number>;
    }
  > = {};
  const request = async <T = any>(
    path: string,
    actor: QuizActor | null = host,
    body?: object,
    category = "control",
    requestId: string = crypto.randomUUID(),
  ) => {
    const response = await meter.run(category, async () =>
      api.fetch(
        new Request(origin + "/api/v1/quiz" + path, {
          method: body ? "POST" : "GET",
          headers: {
            ...(actor ? { Authorization: "Bearer " + actor.id } : {}),
            ...(body
              ? {
                  "Content-Type": "application/json",
                  Origin: origin,
                  "Idempotency-Key": requestId,
                }
              : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        }),
      ),
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    const entry = (http[category] ??= {
      requests: 0,
      responseBytes: 0,
      statuses: {},
    });
    entry.requests++;
    entry.responseBytes += bytes.byteLength;
    entry.statuses[response.status] =
      (entry.statuses[response.status] ?? 0) + 1;
    const json = response.headers
      .get("Content-Type")
      ?.includes("application/json");
    return {
      status: response.status,
      body: (json
        ? JSON.parse(new TextDecoder().decode(bytes))
        : { byteLength: bytes.byteLength }) as T,
    };
  };
  const must = async <T>(promise: ReturnType<typeof request<T>>) => {
    const result = await promise;
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  const command = (
    action: string,
    payload: Record<string, unknown>,
    actor = host,
    category = "control",
    requestId: string = crypto.randomUUID(),
  ) =>
    must<QuizCommandResult>(
      request("/commands/" + action, actor, payload, category, requestId),
    );
  const workspace = await must<{ id: string }>(
    request("/workspaces", host, { name: "Local budget fixture" }, "setup"),
  );
  const media: { id: string; version: number; alt: string }[] = [];
  const questionCount = options.questions ?? 20;
  if (options.media !== false) {
    for (let index = 0; index < questionCount; index++) {
      const bytes = await budgetPng(index);
      const result = await must<{ id: string; version: number }>(
        request(
          "/media/import",
          host,
          {
            workspaceId: workspace.id,
            id: syntheticId(index, "30000000"),
            name: `fixture-${index + 1}.png`,
            mime: "image/png",
            base64: bytes.toString("base64"),
          },
          "setup-media",
        ),
      );
      media.push({
        id: result.id,
        version: result.version,
        alt: "Illustration de test locale",
      });
    }
  }
  const content: QuizContent = {
    mode: "synchronized-quiz",
    version: 1,
    title: "Budget local — 100 personnes",
    description: "Fixture synthétique, aucune donnée distante.",
    settings: {
      ...defaultQuizSettings,
      countdownSeconds: 5,
      answerSeconds: 120,
      revealSeconds: 45,
      intermissionSeconds: 15,
      finalSeconds: 10,
      capacity: options.players ?? 100,
      progression: options.manual ? "manual" : "automatic",
    },
    questions: Array.from({ length: questionCount }, (_, index) => ({
      id: "q" + index,
      internalTitle: "INTERNAL_PRIVATE_" + index,
      text: `Question ${index + 1} — l’équipe observe une situation et choisit une réponse.`,
      media: media[index] ? [media[index]] : [],
      choices: ["a", "b", "c", "d"].map((id) => ({
        id,
        text: `Choix ${id.toUpperCase()} — proposition à examiner`,
        media: [],
        explanation: "PRIVATE_CHOICE_CORRECTION_" + id,
        explanationMedia: [],
      })),
      correctChoiceId: "a",
      explanation: "PRIVATE_CORRECTION — après fermeture seulement.",
      explanationMedia: [],
      timing: {},
    })),
  };
  const activity = await command(
    "save_activity",
    { workspaceId: workspace.id, content },
    host,
    "setup",
  );
  const created = await command(
    "create_session",
    { activityId: activity.activityId },
    host,
    "setup",
  );
  const sessionId = created.sessionId!;
  const snapshot = (actor: QuizActor | null = host, category = "snapshot") =>
    must<QuizSnapshot>(
      request(
        actor ? "/sessions/" + sessionId : "/projection/" + sessionId,
        actor,
        undefined,
        category,
      ),
    );
  const control = async (
    action: string,
    extra: Record<string, unknown> = {},
    category = "control",
  ) => {
    const current = options.legacy
      ? await snapshot(host, category)
      : (scopedStore.cachedGame(sessionId) ?? (await snapshot(host, category)));
    const game = current && "game" in current ? current.game : undefined;
    const view = game
      ? {
          sessionId,
          phaseRevision: game.phaseRevision,
          driverEpoch: game.driverEpoch,
          questionId: ["question", "reveal", "intermission"].includes(
            game.phase,
          )
            ? (game.content.questions[game.roundIndex]?.id ?? null)
            : null,
        }
      : {
          sessionId,
          phaseRevision: (current as QuizSnapshot).session.phaseRevision,
          driverEpoch: (current as QuizSnapshot).session.driverEpoch,
          questionId: (current as QuizSnapshot).session.currentQuestionId,
        };
    return command(action, { ...view, ...extra }, host, category);
  };
  await control("open", {}, "setup");
  const projectionLease = (await control("claim_projection", {}, "setup"))
    .projectionToken!;
  await must(
    request(
      "/presence/" + sessionId,
      null,
      { lease: projectionLease },
      "setup",
    ),
  );
  const code = (await snapshot(null, "setup")).session.code;
  const joined = await Promise.all(
    players.map((actor, index) =>
      command(
        "join",
        { code, name: `Joueur ${String(index + 1).padStart(3, "0")}` },
        actor,
        "admission",
      ),
    ),
  );
  if (options.partitioned) {
    const readPartitioned = await readFile(
      new URL(
        "../database/migrations/20261102_quiz_partitioned.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await meter.run("partitioned-migration-installation", () =>
      db.exec(readPartitioned),
    );
    const audit = await readFile(
      new URL("../tests/fixtures/quiz-budget-write-audit.sql", import.meta.url),
      "utf8",
    );
    await meter.run("partitioned-write-audit-installation", () =>
      db.exec(audit),
    );
    coordinator.invalidate();
    await snapshot(host, "partitioned-cold-start");
  }
  const archiveDigest = async () =>
    (
      await db.query<{ revision: string; sha256: string }>(
        "select revision::text as revision,encode(sha256(convert_to(state::text,'UTF8')),'hex') as sha256 from joumble.quiz_engine_state where id=1",
      )
    ).rows[0];
  const archiveBefore = options.partitioned
    ? await meter.run("partitioned-archive-proof", archiveDigest)
    : undefined;
  events.length = 0;
  const cachedGame = (): QuizGame => {
    const cached = scopedStore.cachedGame(sessionId);
    if (!cached) throw new Error("fixture_cache_missing");
    return cached.game;
  };
  return {
    db,
    meter,
    service,
    scopedStore,
    coordinator,
    api,
    host,
    other,
    players,
    media,
    workspaceId: workspace.id,
    sessionId,
    projectionLease,
    code,
    joined,
    content,
    http,
    partitioned: Boolean(options.partitioned),
    archiveBefore,
    archiveDigest,
    async writeAudit() {
      if (!options.partitioned) return undefined;
      return (
        await db.query<{
          table_name: string;
          operation: string;
          writes: number;
          row_image_bytes: number;
        }>(
          "select table_name,operation,count(*)::integer as writes,sum(row_image_bytes)::bigint::text as row_image_bytes from joumble.budget_write_audit group by table_name,operation order by table_name,operation",
        )
      ).rows.map((row) => ({
        ...row,
        row_image_bytes: Number(row.row_image_bytes),
      }));
    },
    events,
    request,
    must,
    command,
    control,
    snapshot,
    cachedGame,
    registerSyntheticActor(actor: QuizActor) {
      identities.set(actor.id, actor);
    },
    clock,
    setTime(seconds: number) {
      now = BUDGET_START + seconds * 1000;
    },
    mediaLoads: () => mediaLoads,
    mediaCacheStats: () => mediaCache.stats(),
    async close() {
      meter.detach();
      await db.close();
    },
  };
}
