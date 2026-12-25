import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import type { Transaction } from "@electric-sql/pglite";
export const HOST = "10000000-0000-4000-8000-000000000001";
export const OTHER = "10000000-0000-4000-8000-000000000002";
const providers = new WeakMap<PGlite, "supabase" | "neon">();
export async function database(
  path?: string,
  provider: "supabase" | "neon" = "supabase",
  includeParticipation = true,
) {
  const db = new PGlite(path);
  providers.set(db, provider);
  if (provider === "neon") {
    await db.exec(
      await readFile(
        new URL("../../database/migrations/20261029_neon.sql", import.meta.url),
        "utf8",
      ),
    );
  } else {
    await db.exec(
      `create schema if not exists auth; create table if not exists auth.users(id uuid primary key);create or replace function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';DO $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin;end if;if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin;end if;if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin;end if;end$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
    );
    await db.exec(
      `create schema if not exists realtime;create table if not exists realtime.messages(topic text,payload jsonb);alter table realtime.messages enable row level security;grant usage on schema realtime to anon,authenticated;grant select on realtime.messages to anon,authenticated;create or replace function realtime.topic() returns text language sql stable as 'select current_setting(''realtime.topic'',true)';create or replace function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as 'begin insert into realtime.messages values(topic,payload);end';`,
    );
    await db.exec(
      await readFile(
        new URL(
          "../../supabase/migrations/20261029144105_joumble_foundation.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec(
      await readFile(
        new URL(
          "../../supabase/migrations/20261029144638_joumble_realtime.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
  }
  const reviewMigration =
    provider === "neon"
      ? "../../database/migrations/20261201_review_participant.sql"
      : "../../supabase/migrations/20261201213000_joumble_review_participant.sql";
  await db.exec(
    await readFile(new URL(reviewMigration, import.meta.url), "utf8"),
  );
  if (includeParticipation) await applyParticipationMigration(db, provider);
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261203_accounts_admin.sql"
          : "../../supabase/migrations/20261203120000_joumble_accounts_admin.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261203_workspace.sql"
          : "../../supabase/migrations/20261203150000_joumble_workspace.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  // Quiz migrations are additive; persistent local fixtures are never reset.
  if (provider !== "neon") {
    const directory = new URL("../../database/migrations/", import.meta.url);
    for (const file of (await readdir(directory))
      .filter((f) => /^20261030_quiz_.*\.sql$/.test(f))
      .sort())
      await db.exec(await readFile(new URL(file, directory), "utf8"));
  }
  // Redefines quiz_is_organizer, so it comes after the quiz migrations.
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261203_workspace_account_retention.sql"
          : "../../supabase/migrations/20261203180000_joumble_account_retention.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261204_challenge_proof.sql"
          : "../../supabase/migrations/20261204100000_joumble_challenge_proof.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261205_challenge_image.sql"
          : "../../supabase/migrations/20261205100000_joumble_challenge_image.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261206_notifications.sql"
          : "../../supabase/migrations/20261206100000_joumble_notifications.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        provider === "neon"
          ? "../../database/migrations/20261207_organizer_templates.sql"
          : "../../supabase/migrations/20261207100000_joumble_organizer_templates.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await registerUsers(db, [HOST, OTHER], "organizer");
  await db.query(
    "insert into joumble.organizers(user_id) values($1),($2) on conflict do nothing",
    [HOST, OTHER],
  );
  return db;
}
export async function applyParticipationMigration(
  db: PGlite,
  provider: "neon" | "supabase",
) {
  const participationMigration =
    provider === "neon"
      ? "../../database/migrations/20261202_participation_recovery.sql"
      : "../../supabase/migrations/20261202013000_joumble_participation_recovery.sql";
  await db.exec(
    await readFile(new URL(participationMigration, import.meta.url), "utf8"),
  );
  const avatarMigration =
    provider === "neon"
      ? "../../database/migrations/20261203_participant_avatar.sql"
      : "../../supabase/migrations/20261203090000_joumble_participant_avatar.sql";
  await db.exec(
    await readFile(new URL(avatarMigration, import.meta.url), "utf8"),
  );
}
export async function asUser<T>(
  db: PGlite,
  user: string | null,
  fn: (tx: Transaction) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    const neon = providers.get(db) === "neon";
    await tx.query(
      `select set_config('${neon ? "joumble.actor_id" : "request.jwt.claim.sub"}',$1,true)`,
      [user || ""],
    );
    await tx.exec(
      `set local role ${neon ? (user ? "joumble_actor" : "joumble_guest") : user ? "authenticated" : "anon"}`,
    );
    return fn(tx);
  });
}
export async function rpc(
  db: PGlite,
  user: string | null,
  name: string,
  args: Record<string, unknown> = {},
) {
  const signatures: Record<string, string[]> = {
    joumble_command: ["p_action", "p_payload", "p_request_id"],
    joumble_snapshot: ["p_key"],
    joumble_projection: ["p_key"],
    joumble_profile: [],
    joumble_list: [],
    joumble_claim_invitation: ["p_digest", "p_request_id"],
    joumble_account_request: ["p_payload"],
    joumble_admin: ["p_action", "p_payload"],
    joumble_workspace: ["p_action", "p_payload"],
    joumble_notifications: ["p_action", "p_payload"],
    joumble_templates: ["p_action", "p_payload"],
    joumble_submit_proof: ["p_payload", "p_request_id"],
    joumble_proof: ["p_submission"],
    joumble_save_task_image: ["p_payload"],
    joumble_task_image: ["p_image"],
  };
  const keys = signatures[name];
  if (!keys) throw new Error("invalid_action");
  return asUser(db, user, async (tx) => {
    const result = await tx.query<{ value: unknown }>(
      `select public.${name}(${keys.map((_, i) => "$" + (i + 1)).join(",")}) as value`,
      keys.map((k) => args[k]),
    );
    return result.rows[0].value;
  });
}
export async function command(
  db: PGlite,
  user: string,
  action: string,
  payload: Record<string, unknown>,
  requestId = crypto.randomUUID(),
) {
  return rpc(db, user, "joumble_command", {
    p_action: action,
    p_payload: payload,
    p_request_id: requestId,
  }) as Promise<Record<string, string>>;
}
export function config(capacity = 100, speedBonus = true) {
  return {
    mode: "reviewed-tasks",
    version: 1,
    durationMinutes: 30,
    capacity,
    speedBonus,
    tasks: [
      {
        id: crypto.randomUUID(),
        title: "Observer le terrain",
        description: "Identifier un besoin.",
        points: 10,
      },
    ],
  };
}

export async function registerUsers(
  db: PGlite,
  ids: string[],
  kind: "participant" | "organizer" = "participant",
) {
  for (const id of ids) {
    if (providers.get(db) === "neon")
      await db.query("select joumble.register_identity($1,$2)", [id, kind]);
    else
      await db.query(
        "insert into auth.users(id) values($1) on conflict do nothing",
        [id],
      );
  }
}
