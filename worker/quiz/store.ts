import type {
  QuizParticipationMerge,
  QuizParticipationRequest,
} from "./participation.ts";
import type {
  QuizActivity,
  QuizAvatarValue,
  QuizContent,
  QuizPhase,
  QuizAnswer,
  QuizJokerKind,
} from "../../shared/quiz.ts";
export interface QuizActor {
  id: string;
  kind: "organizer" | "participant";
}
export interface QuizPlayer {
  id: string;
  actorId: string;
  name: string;
  avatar?: QuizAvatarValue;
  excluded: boolean;
  answers: Record<string, QuizAnswer>;
  /** The joker played on each question, by question id. */
  jokers?: Record<string, { kind: QuizJokerKind; at: number }>;
  returnCode?: string;
  lastSeenAt?: number;
  previousActors?: string[];
  recoveryAttempts?: { since: number; count: number };
  mergedInto?: string;
  /** Rythme libre: this participant's own run, absent until they start. */
  selfRun?: QuizSelfRun;
  /** Launch: times the participant left the page during an assessment question. */
  pageLeaves?: number;
}
/** Rythme libre progress, kept in the player body: no migration needed. */
export interface QuizSelfRun {
  /** Question in progress; equals the question count once done. */
  index: number;
  startedAt: number;
  questionStartedAt: number;
  questionDeadline: number | null;
  finishedAt: number | null;
}
export interface QuizGame {
  id: string;
  workspaceId: string;
  activityId: string;
  code: string;
  content: QuizContent;
  contentRevision: number;
  revision: number;
  phaseRevision: number;
  /** Internal cloud alarm fence; legacy aggregates read as epoch 0. */
  schedulerEpoch?: number;
  phase: QuizPhase;
  roundIndex: number;
  deadline: number | null;
  paused: boolean;
  pauseReason: string | null;
  remainingMs: number | null;
  driverId: string | null;
  driverEpoch: number;
  driverSeenAt: number | null;
  projectionSeenAt: number | null;
  projectionLease: string | null;
  phaseStartedAt: number;
  questionElapsedMs: number;
  questionSegmentAt: number;
  hold: boolean;
  interrupted: boolean;
  admissionOpen: boolean;
  revealed: string[];
  cancelled: string[];
  players: QuizPlayer[];
  /** The player the organizer put on stage, and whether they accepted. */
  stage?: { participantId: string; accepted: boolean } | null;
  participationRequests?: QuizParticipationRequest[];
  /** Word cloud moderation: normalized words the organizer hid, by question. */
  cloudHidden?: Record<string, string[]>;
  participationMerges?: QuizParticipationMerge[];
  participationTransfers?: {
    participantId: string;
    from: string;
    to: string;
    at: number;
    recordedBy: string;
  }[];
  archivedAt: string | null;
}
export interface QuizState {
  activities: QuizActivity[];
  games: QuizGame[];
  receipts: Record<string, { fingerprint: string; result: unknown }>;
  /** Transport metadata for an already filtered/scoped catalogue, never persisted. */
  cataloguePage?: { nextCursor?: string };
}
export interface QuizQuery {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}
export interface QuizTransaction {
  state: QuizState;
  now: number;
  sql?: QuizQuery;
  codeExists?(code: string): Promise<boolean>;
}
export type QuizScope =
  | { kind: "game"; key: string }
  | { kind: "activity"; key?: string }
  | { kind: "createSession"; activityId: string }
  | { kind: "catalogue"; actorId: string; limit: number; offset?: number }
  | { kind: "global" };
export interface QuizTransactionOptions {
  scope: QuizScope;
  receipt?: { actorId: string; requestId: string };
}
export interface QuizStorageHead {
  storageRevision: number;
  serverNow: number;
}
export interface LoadedQuizGame extends QuizStorageHead {
  game: QuizGame;
}
export interface QuizStore {
  transaction<T>(
    fn: (tx: QuizTransaction) => Promise<T>,
    options?: QuizTransactionOptions,
  ): Promise<T>;
}
export interface ScopedQuizStore extends QuizStore {
  head(): Promise<QuizStorageHead>;
  loadGame(key: string): Promise<LoadedQuizGame>;
  cachedGame(key: string): LoadedQuizGame | undefined;
  clearCache(): void;
}
export function quizCommandOptions(
  actor: QuizActor,
  action: string,
  p: Record<string, unknown>,
  requestId: string,
): QuizTransactionOptions {
  const scope: QuizScope = p.sessionId
    ? { kind: "game", key: String(p.sessionId) }
    : action === "join"
      ? { kind: "game", key: String(p.code ?? "") }
      : action === "create_session"
        ? { kind: "createSession", activityId: String(p.activityId ?? "") }
        : ["save_activity", "archive_activity", "restore_activity"].includes(
              action,
            )
          ? {
              kind: "activity",
              key:
                p.id || p.activityId ? String(p.id ?? p.activityId) : undefined,
            }
          : { kind: "global" };
  return {
    scope,
    ...([
      "heartbeat",
      "participant_presence",
      "preview_participant_merge",
    ].includes(action)
      ? {}
      : { receipt: { actorId: actor.id, requestId } }),
  };
}
export const emptyQuizState = (): QuizState => ({
  activities: [],
  games: [],
  receipts: {},
});
/** One locked row makes all quiz mutations, admissions and receipts atomic locally.
 * Deliberately conservative for v1; not a claimed 100-player throughput result. */
export function postgresQuizStore(
  db: QuizQuery & {
    transaction<T>(fn: (tx: QuizQuery) => Promise<T>): Promise<T>;
  },
): QuizStore {
  return {
    transaction: (fn) =>
      db.transaction(async (sql) => {
        const row = (
          await sql.query<{ state: QuizState }>(
            "select joumble.quiz_engine_load() as state",
          )
        ).rows[0];
        const now = Number(
          (
            await sql.query<{ now: string }>(
              "select (extract(epoch from clock_timestamp())*1000)::text as now",
            )
          ).rows[0].now,
        );
        const state = row.state;
        const before = JSON.stringify(state);
        const result = await fn({ state, now, sql });
        const after = JSON.stringify(state);
        if (before !== after)
          await sql.query("select joumble.quiz_engine_save($1::jsonb)", [
            after,
          ]);
        return result;
      }),
  };
}
