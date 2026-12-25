import type { QuizPhase, QuizSnapshot } from "../../shared/quiz.ts";
import { QuizService, quizSnapshot } from "./service.ts";
import type {
  LoadedQuizGame,
  QuizActor,
  QuizGame,
  ScopedQuizStore,
} from "./store.ts";

export interface QuizChange {
  kind: "phase" | "answer" | "summary" | "personal";
  sessionId: string;
  revision: number;
  phaseRevision: number;
  phase: QuizPhase;
  /** A verified actor ID, never a public client-supplied identity. */
  actorId?: string;
}
export type QuizReadChange = QuizChange;
export interface QuizCoordinatorOptions {
  ttlMs?: number;
  now?: () => number;
  onChange?: (change: QuizChange) => void;
  checkpoint?: (sessionId: string, epoch: number) => number | null;
  deadlineTickCommitted?: (
    sessionId: string,
    now: number,
    epoch: number,
  ) => void;
}

/** One instance per game. Neon transactions remain the only durable authority.
 * The queue covers reads, commits, cache publication and scheduler transitions.
 * It never holds a Cloudflare blockConcurrencyWhile gate across remote I/O. */
export class QuizReadCoordinator {
  readonly store: ScopedQuizStore;
  readonly service: QuizService;
  private queue: Promise<void> = Promise.resolve();
  private current: LoadedQuizGame | undefined;
  private sampledAt = 0;
  private checkedAt = -Infinity;
  private generation = 0;
  private notifier?: (change: QuizChange) => void;
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly checkpoint?: QuizCoordinatorOptions["checkpoint"];
  private readonly deadlineTickCommitted?: QuizCoordinatorOptions["deadlineTickCommitted"];

  constructor(
    store: ScopedQuizStore,
    service: QuizService,
    options: QuizCoordinatorOptions = {},
  ) {
    this.store = store;
    this.service = service;
    this.ttlMs = Math.max(0, Math.min(1000, options.ttlMs ?? 1000));
    this.now = options.now ?? (() => performance.now());
    this.notifier = options.onChange;
    this.checkpoint = options.checkpoint;
    this.deadlineTickCommitted = options.deadlineTickCommitted;
  }

  setNotifier(notifier?: (change: QuizChange) => void) {
    this.notifier = notifier;
  }

  /** Also fences an in-flight cache fill; safe to call after an uncertain commit. */
  invalidate() {
    this.generation++;
    this.current = undefined;
    this.checkedAt = -Infinity;
    this.store.clearCache();
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work);
    this.queue = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  private matches(key: string, loaded = this.current) {
    return Boolean(
      loaded &&
      (loaded.game.id === key || loaded.game.code === key.toUpperCase()),
    );
  }

  private serverNow() {
    if (!this.current) throw new Error("service_unavailable");
    return this.current.serverNow + Math.max(0, this.now() - this.sampledAt);
  }

  private publish(loaded: LoadedQuizGame, checkedAt = this.now()) {
    this.current = structuredClone(loaded);
    this.sampledAt = this.now();
    this.checkedAt = checkedAt;
    return this.current;
  }

  private committed(key: string) {
    // The store only exposes this copy once its enclosing SQL transaction commits.
    const loaded = this.store.cachedGame(key);
    if (!loaded) {
      this.current = undefined;
      this.checkedAt = -Infinity;
      return undefined;
    }
    this.generation++;
    return this.publish(loaded);
  }

  private emit(kind: QuizChange["kind"], game: QuizGame, actorId?: string) {
    // Notifications are hints. A failing transport cannot revoke an already durable ack.
    try {
      this.notifier?.({
        kind,
        sessionId: game.id,
        revision: game.revision,
        phaseRevision: game.phaseRevision,
        phase: game.phase,
        ...(actorId ? { actorId } : {}),
      });
    } catch {
      // Reconnect recovery checks Neon; no client may accept this as persistence proof.
    }
  }

  private async game(key: string) {
    const generation = this.generation;
    const cached = this.matches(key) ? this.current : undefined;
    const expiredDeadline = Boolean(
      cached &&
      !cached.game.paused &&
      cached.game.deadline !== null &&
      this.serverNow() >= cached.game.deadline,
    );
    if (
      !cached ||
      this.now() - this.checkedAt >= this.ttlMs ||
      expiredDeadline
    ) {
      const head = await this.store.head();
      const loaded =
        cached && cached.storageRevision === head.storageRevision
          ? { ...cached, ...head }
          : await this.store.loadGame(key);
      if (generation !== this.generation)
        throw new Error("service_unavailable");
      this.publish(loaded);
    }
    let current = this.current!;
    if (!this.matches(key, current)) throw new Error("not_found");
    if (
      !current.game.paused &&
      current.game.deadline !== null &&
      this.serverNow() >= current.game.deadline &&
      !["draft", "lobby", "finished"].includes(current.game.phase)
    ) {
      // Never fabricate a transition from the cache's clock. The real service applies
      // the deadline under the current Neon lock and the persisted scheduler fence.
      const before = current.game.phaseRevision;
      const epoch = current.game.schedulerEpoch ?? 0;
      const tick = await this.service.tickSession(
        current.game.id,
        this.checkpoint?.(current.game.id, epoch) ?? null,
        epoch,
      );
      if (tick.stale) throw new Error("service_unavailable");
      this.deadlineTickCommitted?.(current.game.id, tick.now, epoch);
      current = this.committed(current.game.id)!;
      if (!current) throw new Error("service_unavailable");
      if (before !== current.game.phaseRevision)
        this.emit("phase", current.game);
    }
    return current.game;
  }

  snapshot(key: string, actor: QuizActor | null, projection = false) {
    return this.serial(async (): Promise<QuizSnapshot> => {
      try {
        const game = await this.game(key);
        if (projection) {
          if (game.phase === "draft") throw new Error("not_found");
          return quizSnapshot(game, this.serverNow(), "projection");
        }
        if (!actor) throw new Error("unauthenticated");
        const player = game.players.find(
          (player) => player.actorId === actor.id,
        );
        if (player?.excluded) throw new Error("forbidden");
        if (player)
          return quizSnapshot(game, this.serverNow(), "participant", actor);
        if (actor.kind !== "organizer") throw new Error("forbidden");
        // Organizer rights are intentionally checked freshly in SQL for every request.
        // The service/store reuses only the game, never cached permission decisions.
        const snapshot = await this.service.snapshot(game.id, actor);
        this.committed(game.id);
        return snapshot;
      } catch (error) {
        if (
          !(error instanceof Error) ||
          !["forbidden", "unauthenticated", "not_found"].includes(error.message)
        )
          this.invalidate();
        throw error;
      }
    });
  }

  command(
    actor: QuizActor,
    action: string,
    payload: Record<string, unknown>,
    requestId: string,
  ) {
    return this.serial(async () => {
      try {
        const result = await this.service.command(
          actor,
          action,
          payload,
          requestId,
        );
        const key = result.sessionId;
        const loaded = key ? this.committed(key) : undefined;
        if (
          loaded &&
          ![
            "heartbeat",
            "participant_presence",
            "preview_participant_merge",
          ].includes(action) &&
          result.recovery?.state !== "name_taken"
        ) {
          if (action === "answer") {
            this.emit("answer", loaded.game, actor.id);
            this.emit("summary", loaded.game);
          } else if (action === "joker") {
            this.emit("personal", loaded.game, actor.id);
            // The room screen and the console count the jokers played.
            this.emit("summary", loaded.game);
          } else if (action.startsWith("self_")) {
            // Rythme libre: one phone moves; only it and the staff refresh.
            this.emit("personal", loaded.game, actor.id);
            this.emit("summary", loaded.game);
          } else if (action === "join") this.emit("summary", loaded.game);
          else if (action === "exclude") {
            const affected = loaded.game.players.find(
              (player) => player.id === payload.participantId,
            );
            this.emit("personal", loaded.game, affected?.actorId);
            this.emit("summary", loaded.game);
          } else this.emit("phase", loaded.game);
        }
        return result;
      } catch (error) {
        this.invalidate();
        throw error;
      }
    });
  }

  presence(key: string, lease: unknown) {
    return this.serial(async () => {
      try {
        const result = await this.service.presence(key, lease);
        this.committed(key);
        return result;
      } catch (error) {
        this.invalidate();
        throw error;
      }
    });
  }

  tick(sessionId: string, lastTickAt: number | null, epoch: number) {
    return this.serial(async () => {
      const before = this.store.cachedGame(sessionId)?.game;
      try {
        const result = await this.service.tickSession(
          sessionId,
          lastTickAt,
          epoch,
        );
        const loaded = this.committed(sessionId);
        if (
          loaded &&
          !result.stale &&
          (!before || before.phaseRevision !== loaded.game.phaseRevision)
        )
          this.emit("phase", loaded.game);
        return result;
      } catch (error) {
        this.invalidate();
        throw error;
      }
    });
  }
}
