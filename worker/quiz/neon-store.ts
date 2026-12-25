/** Prepared, inactive cloud adapter. Never shares a WebSocket between requests.
 * No binding, scheduler, migration or provider is provisioned by this module. */
import { Client, neon } from "@neondatabase/serverless";
import {
  postgresQuizStore,
  type QuizQuery,
  type QuizStore,
  type ScopedQuizStore,
} from "./store.ts";
import { scopedPostgresQuizStore, type QuizDatabase } from "./scoped-store.ts";
export function neonQuizStore(
  connectionString: string,
  options: { scoped: true },
): ScopedQuizStore;
export function neonQuizStore(
  connectionString: string,
  options?: { scoped?: false },
): QuizStore;
export function neonQuizStore(
  connectionString: string,
  options: { scoped?: boolean } = {},
): QuizStore {
  const db: QuizDatabase = {
    query: async <T>(text: string, params?: unknown[]) => ({
      rows: (await neon(connectionString).query(text, params)) as T[],
    }),
    transaction: async (fn) => {
      const client = new Client({
        connectionString,
        connectionTimeoutMillis: 5000,
        query_timeout: 5000,
        statement_timeout: 5000,
      });
      try {
        await client.connect();
        await client.query("begin");
        const sql: QuizQuery = {
          query: async <T>(text: string, params?: unknown[]) => ({
            rows: (await client.query(text, params)).rows as T[],
          }),
        };
        try {
          const result = await fn(sql);
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback").catch(() => {});
          throw error;
        }
      } finally {
        await client.end();
      }
    },
  };
  return options.scoped ? scopedPostgresQuizStore(db) : postgresQuizStore(db);
}
