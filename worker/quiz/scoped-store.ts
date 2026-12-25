import {
  emptyQuizState,
  type LoadedQuizGame,
  type QuizGame,
  type QuizQuery,
  type QuizState,
  type QuizStorageHead,
  type QuizTransactionOptions,
  type ScopedQuizStore,
} from "./store.ts";

export type QuizDatabase = QuizQuery & {
  transaction<T>(fn: (tx: QuizQuery) => Promise<T>): Promise<T>;
};
/** Test clock is deliberately unavailable through the cloud environment/config. */
export interface ScopedStoreOptions {
  clock?: () => number;
}
type RawHead = { revision: string; now: string };
function parseHead(value: RawHead, clock?: () => number): QuizStorageHead {
  const storageRevision = Number(value.revision);
  const serverNow = clock?.() ?? Number(value.now);
  if (!Number.isSafeInteger(storageRevision) || !Number.isFinite(serverNow))
    throw new Error("invalid_storage_head");
  return { storageRevision, serverNow };
}
const entityBody = (state: QuizState) =>
  JSON.stringify({ activities: state.activities, games: state.games });
const matches = (game: QuizGame, key: string) =>
  game.id === key || game.code === key.toUpperCase();

/** Scoped, persist-first store. One instance is owned by one session DO.
 * No global fallback exists. Cache entries contain one game and no receipts. */
export function scopedPostgresQuizStore(
  db: QuizDatabase,
  options: ScopedStoreOptions = {},
): ScopedQuizStore {
  let cached: LoadedQuizGame | undefined;
  const store: ScopedQuizStore = {
    clearCache() {
      cached = undefined;
    },
    cachedGame(key) {
      return cached && matches(cached.game, key)
        ? structuredClone(cached)
        : undefined;
    },
    async head() {
      try {
        const row = await db.query<{ value: RawHead }>(
          "select joumble.quiz_scoped_head(false) as value",
        );
        return parseHead(row.rows[0].value, options.clock);
      } catch (error) {
        cached = undefined;
        throw error;
      }
    },
    async loadGame(key) {
      await store.transaction(
        async (tx) => {
          if (!tx.state.games[0]) throw new Error("not_found");
        },
        { scope: { kind: "game", key } },
      );
      const loaded = store.cachedGame(key);
      if (!loaded) throw new Error("not_found");
      return loaded;
    },
    async transaction(fn, txOptions?: QuizTransactionOptions) {
      if (!txOptions || txOptions.scope.kind === "global")
        throw new Error("scoped_storage_required");
      let committed: LoadedQuizGame | undefined;
      let invalidate = false;
      try {
        const result = await db.transaction(async (sql) => {
          const scope = txOptions.scope;
          let head = parseHead(
            (
              await sql.query<{ value: RawHead }>(
                "select joumble.quiz_scoped_head(true) as value",
              )
            ).rows[0].value,
            options.clock,
          );
          let state: QuizState;
          if (
            scope.kind === "game" &&
            cached?.storageRevision === head.storageRevision &&
            matches(cached.game, scope.key)
          ) {
            state = {
              ...emptyQuizState(),
              games: [structuredClone(cached.game)],
            };
          } else {
            state = (
              await sql.query<{ state: QuizState }>(
                "select joumble.quiz_scoped_load($1::jsonb) as state",
                [JSON.stringify(scope)],
              )
            ).rows[0].state;
          }
          const receiptKey = txOptions.receipt
            ? txOptions.receipt.actorId + ":" + txOptions.receipt.requestId
            : undefined;
          if (txOptions.receipt && receiptKey) {
            const receipt = (
              await sql.query<{ value: QuizState["receipts"][string] | null }>(
                "select joumble.quiz_scoped_receipt($1::uuid,$2::text) as value",
                [txOptions.receipt.actorId, txOptions.receipt.requestId],
              )
            ).rows[0].value;
            if (receipt) state.receipts[receiptKey] = receipt;
          }
          const before = entityBody(state);
          const beforeReceipt = receiptKey
            ? JSON.stringify(state.receipts[receiptKey])
            : undefined;
          const value = await fn({
            state,
            now: head.serverNow,
            sql,
            codeExists: async (code) =>
              (
                await sql.query<{ value: boolean }>(
                  "select joumble.quiz_scoped_code_exists($1::text) as value",
                  [code],
                )
              ).rows[0].value,
          });
          if (Object.keys(state.receipts).some((key) => key !== receiptKey))
            throw new Error("invalid_scope");
          const receipt = receiptKey ? state.receipts[receiptKey] : undefined;
          const changedReceipt =
            receipt && JSON.stringify(receipt) !== beforeReceipt;
          if (entityBody(state) !== before || changedReceipt) {
            head = parseHead(
              (
                await sql.query<{ value: RawHead }>(
                  "select joumble.quiz_scoped_commit($1::jsonb,$2::jsonb,$3::bigint,$4::uuid,$5::text,$6::jsonb) as value",
                  [
                    JSON.stringify(scope),
                    JSON.stringify({
                      activities: state.activities,
                      games: state.games,
                    }),
                    head.storageRevision,
                    txOptions.receipt?.actorId ?? null,
                    txOptions.receipt?.requestId ?? null,
                    changedReceipt ? JSON.stringify(receipt) : null,
                  ],
                )
              ).rows[0].value,
              options.clock,
            );
          }
          if (
            (scope.kind === "game" || scope.kind === "createSession") &&
            state.games.length === 1
          ) {
            committed = { game: structuredClone(state.games[0]), ...head };
          } else if (cached?.storageRevision !== head.storageRevision) {
            invalidate = true;
          }
          return value;
        });
        // This point is reached only after the adapter's actual COMMIT succeeds.
        if (
          committed &&
          (!cached || committed.storageRevision >= cached.storageRevision)
        )
          cached = committed;
        else if (invalidate) cached = undefined;
        return result;
      } catch (error) {
        // Includes a rejected/uncertain COMMIT: never publish a speculative answer.
        cached = undefined;
        throw error;
      }
    },
  };
  return store;
}
