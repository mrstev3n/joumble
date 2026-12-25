/** Synthetic localhost identities only. Never imported by a deployed Worker. */
import type { QuizActor, QuizQuery } from "../worker/quiz/store.ts";
async function digest(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export class LocalIdentities {
  readonly db: QuizQuery;
  constructor(db: QuizQuery) {
    this.db = db;
  }
  async initialize() {
    await this.db
      .query(`create table if not exists joumble.local_identity_leases(
 token_digest text primary key check(length(token_digest)=64),actor_id uuid not null,
 actor_kind text not null check(actor_kind in ('organizer','participant')),expires_at timestamptz not null
 )`);
    await this.db.query(
      "alter table joumble.local_identity_leases enable row level security",
    );
    await this.db.query(
      "revoke all on joumble.local_identity_leases from public",
    );
  }
  async issue(actor: QuizActor) {
    const token = crypto.randomUUID() + crypto.randomUUID();
    await this.db.query(
      "insert into joumble.local_identity_leases(token_digest,actor_id,actor_kind,expires_at) values($1,$2,$3,clock_timestamp()+interval '7 days')",
      [await digest(token), actor.id, actor.kind],
    );
    return token;
  }
  async resolve(token: string): Promise<QuizActor | null> {
    if (!/^[a-f0-9-]{72}$/i.test(token)) return null;
    const row = (
      await this.db.query<{ id: string; kind: QuizActor["kind"] }>(
        "select actor_id as id,actor_kind as kind from joumble.local_identity_leases where token_digest=$1 and expires_at>clock_timestamp()",
        [await digest(token)],
      )
    ).rows[0];
    return row ?? null;
  }
}
