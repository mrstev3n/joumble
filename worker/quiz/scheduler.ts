/** Opt-in only: this export is reachable through cloud-entry.ts, never the default entry. */
import { DurableObject } from "cloudflare:workers";
import type { NeonEnv } from "../neon.ts";
import { QuizService } from "./service.ts";
import { neonQuizStore } from "./neon-store.ts";
import { quizAccessHooks } from "../quiz-access/hooks.ts";
import { QuizReadCoordinator } from "./read-coordinator.ts";
import { QuizLiveHub } from "./live.ts";
import { ImmutableQuizMediaCache } from "./media-cache.ts";
import { neon } from "@neondatabase/serverless";
import type { QuizActor } from "./store.ts";
import type { QuizMediaBytes } from "../quiz-access/routes.ts";
export class QuizScheduler extends DurableObject<NeonEnv> {
  private reads?: QuizReadCoordinator;
  private readonly live: QuizLiveHub;
  private readonly media: ImmutableQuizMediaCache<QuizMediaBytes>;
  constructor(ctx: DurableObjectState, env: NeonEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(
        "create table if not exists schedule(id integer primary key check(id=1),session_id text not null,last_tick_at real,generation integer not null default 0)",
      );
    });
    this.live = new QuizLiveHub(ctx, async (context) =>
      this.coordinator(context.sessionId).snapshot(
        context.sessionId,
        context.actor,
        context.projection,
      ),
    );
    this.media = new ImmutableQuizMediaCache(async (ref) => {
      if (!this.env.NEON_DATABASE_URL) throw new Error("service_unavailable");
      const rows = await neon(this.env.NEON_DATABASE_URL).query(
        "select joumble.quiz_read_media($1::uuid,$2::integer) as value",
        [ref.id, ref.version],
      );
      return rows[0].value as QuizMediaBytes;
    });
  }
  private bind(sessionId: string) {
    if (
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        sessionId,
      )
    )
      throw new Error("not_found");
    const row = this.ctx.storage.sql
      .exec<{ session_id: string }>(
        "select session_id from schedule where id=1",
      )
      .toArray()[0];
    if (row && row.session_id !== sessionId)
      throw new Error("conflict_revision");
    if (!row)
      this.ctx.storage.sql.exec(
        "insert into schedule(id,session_id,generation) values(1,?,0)",
        sessionId,
      );
  }
  private coordinator(sessionId: string) {
    if (
      this.env.QUIZ_READ_OPTIMIZED_ENABLED !== "true" ||
      this.env.QUIZ_RUNTIME_ENABLED !== "true" ||
      !this.env.NEON_DATABASE_URL
    )
      throw new Error("service_unavailable");
    this.bind(sessionId);
    if (!this.reads) {
      const store = neonQuizStore(this.env.NEON_DATABASE_URL, { scoped: true });
      const service = new QuizService(store, {
        ...quizAccessHooks,
        // Direct internal call: an awaited RPC to our own queued DO would deadlock.
        schedule: async (id, _action, epoch) => this.ensure(id, epoch),
      });
      this.reads = new QuizReadCoordinator(store, service, {
        onChange: (change) => this.live.notify(change),
        checkpoint: (id, epoch) => {
          const row = this.ctx.storage.sql
            .exec<{
              session_id: string;
              generation: number;
              last_tick_at: number | null;
            }>(
              "select session_id,last_tick_at,generation from schedule where id=1",
            )
            .toArray()[0];
          return row?.session_id === id && row.generation === epoch
            ? row.last_tick_at
            : null;
        },
        deadlineTickCommitted: (_id, now, epoch) => {
          this.ctx.storage.sql.exec(
            "update schedule set last_tick_at=? where id=1 and generation=?",
            now,
            epoch,
          );
        },
      });
    }
    return this.reads;
  }
  snapshot(sessionId: string, actor: QuizActor | null, projection = false) {
    return this.coordinator(sessionId).snapshot(sessionId, actor, projection);
  }
  async command(
    sessionId: string,
    actor: QuizActor,
    action: string,
    payload: Record<string, unknown>,
    requestId: string,
  ) {
    const coordinator = this.coordinator(sessionId);
    // UUID and join-code aliases must not be able to route this DO to another game.
    if (action !== "join" && payload.sessionId !== sessionId)
      throw new Error("invalid_payload");
    if (action === "join") {
      const current = await coordinator.snapshot(sessionId, null, true);
      if (
        typeof payload.code !== "string" ||
        payload.code.toUpperCase() !== current.session.code
      )
        throw new Error("invalid_payload");
    }
    return coordinator.command(actor, action, payload, requestId);
  }
  presence(sessionId: string, lease: unknown) {
    return this.coordinator(sessionId).presence(sessionId, lease);
  }
  /** Trusted RPC only. The HTTP media route must authorize actor/phase before this. */
  readMedia(sessionId: string, ref: { id: string; version: number }) {
    this.coordinator(sessionId);
    return this.media.get(ref);
  }
  fetch(request: Request) {
    if (this.env.QUIZ_READ_OPTIMIZED_ENABLED !== "true")
      return new Response("Unavailable", { status: 503 });
    return this.live.upgrade(request);
  }
  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    this.live.message(socket, message);
  }
  webSocketClose(socket: WebSocket, code: number) {
    this.live.close(socket, code);
  }
  async ensure(sessionId: string, epoch: number) {
    if (this.env.QUIZ_RUNTIME_ENABLED !== "true" || !this.env.NEON_DATABASE_URL)
      throw new Error("service_unavailable");
    if (!/^[a-f0-9-]{36}$/i.test(sessionId)) throw new Error("not_found");
    if (!Number.isSafeInteger(epoch) || epoch < 0)
      throw new Error("invalid_payload");
    const current = this.ctx.storage.sql
      .exec<{ session_id: string; generation: number }>(
        "select session_id,generation from schedule where id=1",
      )
      .toArray()[0];
    if (current && current.session_id !== sessionId)
      throw new Error("conflict_revision");
    // Generation is the engine's transactionally committed fence, not a local counter.
    // Ignore delayed ensure RPCs, and do not reset checkpoints on idempotent retries.
    if (current && current.generation > epoch) return;
    this.ctx.storage.sql.exec(
      "insert into schedule(id,session_id,generation) values(1,?,?) on conflict(id) do nothing",
      sessionId,
      epoch,
    );
    if (current && current.generation < epoch)
      this.ctx.storage.sql.exec(
        "update schedule set last_tick_at=null,generation=? where id=1",
        epoch,
      );
    const alarm = await this.ctx.storage.getAlarm();
    if (alarm === null || alarm > Date.now() + 1000)
      await this.ctx.storage.setAlarm(Date.now() + 50);
  }
  async alarm() {
    if (this.env.QUIZ_RUNTIME_ENABLED !== "true" || !this.env.NEON_DATABASE_URL)
      throw new Error("service_unavailable");
    const row = this.ctx.storage.sql
      .exec<{
        session_id: string;
        last_tick_at: number | null;
        generation: number;
      }>("select session_id,last_tick_at,generation from schedule where id=1")
      .toArray()[0];
    if (!row) return;
    const result =
      this.env.QUIZ_READ_OPTIMIZED_ENABLED === "true"
        ? await this.coordinator(row.session_id).tick(
            row.session_id,
            row.last_tick_at,
            row.generation,
          )
        : await new QuizService(
            neonQuizStore(this.env.NEON_DATABASE_URL),
            quizAccessHooks,
          ).tickSession(row.session_id, row.last_tick_at, row.generation);
    if (result.stale) return;
    // The engine has already fenced DB mutations. Also fence this SQLite checkpoint.
    this.ctx.storage.sql.exec(
      "update schedule set last_tick_at=? where id=1 and generation=?",
      result.now,
      row.generation,
    );
    const latest = this.ctx.storage.sql
      .exec<{ generation: number }>(
        "select generation from schedule where id=1",
      )
      .one();
    if (latest.generation !== row.generation) return;
    if (result.continue) await this.ctx.storage.setAlarm(result.nextAt);
  }
}
