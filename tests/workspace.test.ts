import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  command,
  config,
  database,
  HOST,
  OTHER,
  registerUsers,
  rpc,
} from "./db/database.ts";

test("workspace migration: the Supabase file is the Neon file behind the identity adapter", async () => {
  const neon = await readFile(
    new URL("../database/migrations/20261203_workspace.sql", import.meta.url),
    "utf8",
  );
  const supabase = await readFile(
    new URL(
      "../supabase/migrations/20261203150000_joumble_workspace.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.equal(
    neon
      .replaceAll("joumble.identities(id)", "auth.users(id)")
      .replaceAll("joumble.actor_id()", "auth.uid()")
      .replace(/\bjoumble_guest\b/g, "anon")
      .replace(/\bjoumble_actor\b/g, "authenticated")
      .replace(/\bjoumble_runtime\b/g, "service_role")
      .replace(
        "Apply after 20261203_participant_avatar.sql and 20261203_accounts_admin.sql.",
        "Apply after 20261203090000_joumble_participant_avatar.sql and 20261203120000_joumble_accounts_admin.sql.",
      ),
    supabase,
  );
});

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: drafts, settings, journal and permanent deletion of an archived challenge`, async () => {
    const db = await database(undefined, provider);
    try {
      const ws = (user: string, action: string, payload: unknown = {}) =>
        rpc(db, user, "joumble_workspace", {
          p_action: action,
          p_payload: payload,
        }) as Promise<Record<string, unknown>>;
      // Drafts belong to their author only.
      const saved = await ws(HOST, "save_draft", {
        kind: "challenge",
        title: "",
        payload: { title: "", tasks: [] },
      });
      const draftId = saved.draftId as string;
      await ws(HOST, "save_draft", {
        id: draftId,
        kind: "challenge",
        title: "Rallye",
        payload: { title: "Rallye", tasks: [] },
      });
      await assert.rejects(
        ws(OTHER, "save_draft", {
          id: draftId,
          kind: "challenge",
          title: "Pris",
          payload: {},
        }),
        /forbidden/,
      );
      await assert.rejects(
        ws(HOST, "save_draft", { kind: "poll", payload: {} }),
        /invalid_payload/,
      );
      let overview = await ws(HOST, "overview");
      assert.equal((overview.drafts as unknown[]).length, 1);
      assert.equal(
        (overview.drafts as Array<{ title: string }>)[0].title,
        "Rallye",
      );
      assert.equal(((await ws(OTHER, "overview")).drafts as []).length, 0);
      await ws(OTHER, "delete_draft", { id: draftId });
      assert.equal(((await ws(HOST, "overview")).drafts as []).length, 1);
      await ws(HOST, "delete_draft", { id: draftId });
      assert.equal(((await ws(HOST, "overview")).drafts as []).length, 0);

      await assert.rejects(
        ws(HOST, "save_settings", {
          notifyEmail: "pas une adresse",
          notifyRequests: true,
        }),
        /invalid_email/,
      );
      await ws(HOST, "save_settings", {
        notifyEmail: " Alertes@Example.org ",
        notifyRequests: false,
      });
      overview = await ws(HOST, "overview");
      assert.deepEqual(
        {
          ...(overview.settings as object),
          accountEmail: undefined,
        },
        {
          notifyEmail: "alertes@example.org",
          notifyRequests: false,
          accountEmail: undefined,
        },
      );

      // A played game goes with its archived activity, and only then.
      const { activityId } = await command(db, HOST, "save_activity", {
        title: "Rallye du matin",
        description: "",
        config: config(),
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId,
      });
      const listing = (await rpc(db, HOST, "joumble_list")) as {
        activities: Array<{ createdAt: string }>;
        sessions: Array<{ activityId: string; createdAt: string }>;
      };
      assert.ok(listing.activities[0].createdAt);
      assert.equal(listing.sessions[0].activityId, activityId);
      const journal = (await ws(HOST, "overview")).journal as Array<{
        event: string;
        kind: string;
      }>;
      assert.ok(
        journal.some((e) => e.kind === "challenge" && e.event === "created"),
      );
      assert.ok(journal.some((e) => e.kind === "challenge-game"));
      await assert.rejects(
        ws(HOST, "delete_activity", { activityId }),
        /invalid_state/,
      );
      await command(db, HOST, "archive_activity", { activityId });
      await assert.rejects(
        ws(OTHER, "delete_activity", { activityId }),
        /not_found/,
      );
      const deleted = await ws(HOST, "delete_activity", { activityId });
      assert.equal(deleted.games, 1);
      const count = await db.query<{ a: number; s: number }>(
        "select (select count(*)::int from joumble.activities) a,(select count(*)::int from joumble.sessions where id=$1) s",
        [sessionId],
      );
      assert.deepEqual(count.rows[0], { a: 0, s: 0 });
    } finally {
      await db.close();
    }
  });

  test(`${provider}: the administrator adds an account by address and deletes an account`, async () => {
    const db = await database(undefined, provider);
    try {
      await db.query(
        "update joumble.organizers set role='admin' where user_id=$1",
        [HOST],
      );
      const admin = (user: string, action: string, payload: unknown = {}) =>
        rpc(db, user, "joumble_admin", {
          p_action: action,
          p_payload: payload,
        }) as Promise<Record<string, unknown>>;
      const note = (id: string, email: string) =>
        db.query("select joumble.note_organizer_contact($1,$2)", [id, email]);
      await note(HOST, "host@example.org");
      await assert.rejects(
        admin(OTHER, "invite", { email: "a@b.org", name: "A" }),
        /forbidden/,
      );
      await assert.rejects(
        admin(HOST, "invite", { email: "nope", name: "A" }),
        /invalid_email/,
      );
      await assert.rejects(
        admin(HOST, "invite", { email: "host@example.org", name: "Moi" }),
        /conflict_account/,
      );
      const invited = await admin(HOST, "invite", {
        email: " Grace@Example.org ",
        name: "Grace Hopper",
        organisation: "Marine",
      });
      assert.equal(invited.opened, false);
      let overview = await admin(HOST, "overview");
      assert.equal((overview.invites as unknown[]).length, 1);

      // Signing in with that verified address opens the organizer space at once.
      const grace = crypto.randomUUID();
      await registerUsers(db, [grace], "organizer");
      await note(grace, "grace@example.org");
      const profile = (await rpc(db, grace, "joumble_profile")) as {
        organizer: boolean;
        request: { status: string; name: string };
      };
      assert.equal(profile.organizer, true);
      assert.equal(profile.request.name, "Grace Hopper");
      overview = await admin(HOST, "overview");
      assert.equal((overview.invites as unknown[]).length, 0);
      const row = (overview.accounts as Array<Record<string, unknown>>).find(
        (a) => a.id === grace,
      )!;
      assert.equal(row.email, "grace@example.org");
      assert.equal(row.activities, 0);

      // An account that already asked is opened directly by the invitation.
      const linus = crypto.randomUUID();
      await registerUsers(db, [linus], "organizer");
      await note(linus, "linus@example.org");
      await rpc(db, linus, "joumble_account_request", {
        p_payload: { name: "Linus" },
      });
      assert.equal(
        (
          await admin(HOST, "invite", {
            email: "linus@example.org",
            name: "Linus T.",
          })
        ).opened,
        true,
      );
      assert.equal(
        ((await rpc(db, linus, "joumble_profile")) as { organizer: boolean })
          .organizer,
        true,
      );

      // Deleting closes the account and keeps everything for the retention period.
      await command(db, grace, "save_activity", {
        title: "Atelier",
        description: "",
        config: config(),
      });
      await db.query(
        "insert into joumble.quiz_identities(id,kind) values($1,'organizer'),($2,'organizer') on conflict do nothing",
        [grace, HOST],
      );
      const space = (
        await db.query<{ id: string }>(
          "insert into joumble.quiz_workspaces(owner_id,name) values($1,'Quiz de Grace') returning id",
          [grace],
        )
      ).rows[0].id;
      await db.query(
        `insert into joumble.quiz_members(workspace_id,user_id,permissions) values($1,$2,'{"prepare":true}'::jsonb)`,
        [space, HOST],
      );
      await assert.rejects(
        admin(HOST, "delete_account", { userId: HOST }),
        /forbidden/,
      );
      const removed = (await admin(HOST, "delete_account", {
        userId: grace,
      })) as {
        account: { active: boolean; deletedAt: string; eraseAt: string };
      };
      assert.equal(removed.account.active, false);
      assert.equal(
        Date.parse(removed.account.eraseAt) -
          Date.parse(removed.account.deletedAt),
        30 * 24 * 3600 * 1000,
      );
      let after = (await rpc(db, grace, "joumble_profile")) as {
        organizer: boolean;
        deleted: boolean;
        suspended: boolean;
        request: unknown;
      };
      assert.deepEqual(
        [after.organizer, after.deleted, after.suspended],
        [false, true, true],
      );
      await assert.rejects(
        admin(HOST, "suspend", { userId: grace }),
        /invalid_state/,
      );
      const listed = (
        (await admin(HOST, "overview")).accounts as Array<
          Record<string, unknown>
        >
      ).find((a) => a.id === grace)!;
      assert.equal(listed.activities, 1);
      assert.ok(listed.deletedAt);

      // Restoring brings the account back with its content.
      await admin(HOST, "restore", { userId: grace });
      after = (await rpc(db, grace, "joumble_profile")) as typeof after;
      assert.deepEqual([after.organizer, after.deleted], [true, false]);

      // Past the retention period, the next sign-in of anyone erases it.
      await admin(HOST, "delete_account", { userId: grace });
      await db.query(
        "update joumble.organizers set deleted_at=deleted_at-interval '29 days' where user_id=$1",
        [grace],
      );
      await rpc(db, HOST, "joumble_profile");
      assert.ok(
        (
          (await admin(HOST, "overview")).accounts as Array<{ id: string }>
        ).some((a) => a.id === grace),
      );
      await db.query(
        "update joumble.organizers set deleted_at=deleted_at-interval '2 days' where user_id=$1",
        [grace],
      );
      await rpc(db, HOST, "joumble_profile");
      after = (await rpc(db, grace, "joumble_profile")) as typeof after;
      assert.equal(after.organizer, false);
      assert.equal(after.request, null);
      const left = await db.query<{ n: number }>(
        `select (select count(*) from joumble.activities where owner_id=$1)
          +(select count(*) from joumble.quiz_workspaces where owner_id=$1)
          +(select count(*) from joumble.quiz_members where workspace_id=$2)
          +(select count(*) from joumble.organizer_contacts where user_id=$1) as n`,
        [grace, space],
      );
      assert.equal(Number(left.rows[0].n), 0);
      await admin(HOST, "invite", { email: "x@example.org", name: "X" });
      await admin(HOST, "cancel_invite", { email: "x@example.org" });
      assert.equal(
        ((await admin(HOST, "overview")).invites as unknown[]).length,
        0,
      );
    } finally {
      await db.close();
    }
  });
}
