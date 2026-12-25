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

interface Item {
  key: string;
  kind: string;
  request?: boolean;
  title: string;
  count?: number;
  read: boolean;
}

test("notifications migration: the Supabase file is the Neon file behind the identity adapter", async () => {
  const neon = await readFile(
    new URL(
      "../database/migrations/20261206_notifications.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const supabase = await readFile(
    new URL(
      "../supabase/migrations/20261206100000_joumble_notifications.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.equal(
    neon
      .replaceAll("joumble.actor_id()", "auth.uid()")
      .replace(/\bjoumble_guest\b/g, "anon")
      .replace(/\bjoumble_actor\b/g, "authenticated")
      .replace(/\bjoumble_runtime\b/g, "service_role")
      .replace(
        "20261205_challenge_image.sql",
        "20261205100000_joumble_challenge_image.sql",
      ),
    supabase,
  );
});

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: notifications follow requests and games, and remember what was read`, async () => {
    const db = await database(undefined, provider);
    try {
      const list = async (user: string) =>
        (
          (await rpc(db, user, "joumble_notifications", {
            p_action: "list",
            p_payload: {},
          })) as { items: Item[] }
        ).items;
      const mark = (user: string, action: string, payload: unknown = {}) =>
        rpc(db, user, "joumble_notifications", {
          p_action: action,
          p_payload: payload,
        });
      assert.deepEqual(await list(HOST), []);

      // An account request reaches the administrator only.
      await db.query(
        "update joumble.organizers set role='admin' where user_id=$1",
        [HOST],
      );
      const applicant = crypto.randomUUID();
      await registerUsers(db, [applicant], "organizer");
      await rpc(db, applicant, "joumble_account_request", {
        p_payload: { name: "Ada", organisation: "Atelier" },
      });
      let items = await list(HOST);
      assert.equal(items.length, 1);
      assert.equal(items[0].kind, "account");
      assert.equal(items[0].request, true);
      assert.equal(items[0].read, false);
      assert.deepEqual(await list(OTHER), []);

      // Proofs arriving while the game runs, then the review once time is over.
      const [mina, noe] = [crypto.randomUUID(), crypto.randomUUID()];
      await registerUsers(db, [mina, noe]);
      const rules = config();
      const { activityId } = await command(db, HOST, "save_activity", {
        title: "Rallye",
        config: rules,
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId,
      });
      const act = (action: string, body = {}, actor = HOST) =>
        command(db, actor, action, { sessionId, ...body });
      await act("open");
      const { code } = (
        (await rpc(db, HOST, "joumble_snapshot", {
          p_key: sessionId,
        })) as { session: { code: string } }
      ).session;
      await act("join", { code, name: "Mina" }, mina);
      await act("join", { code, name: "Noé" }, noe);
      await act("start");
      assert.equal((await list(HOST)).length, 1);
      await act("submit", { taskId: rules.tasks[0].id }, mina);
      items = await list(HOST);
      const proofs = items.find((i) => i.kind === "proofs")!;
      assert.equal(proofs.title, "Rallye");
      assert.equal(proofs.count, 1);
      assert.equal(proofs.read, false);
      assert.deepEqual(await list(OTHER), []);

      await mark(HOST, "read", { keys: [proofs.key] });
      assert.equal(
        (await list(HOST)).find((i) => i.kind === "proofs")!.read,
        true,
      );
      // Another proof is a new event: it shows unread again.
      await act("submit", { taskId: rules.tasks[0].id }, noe);
      const again = (await list(HOST)).find((i) => i.kind === "proofs")!;
      assert.notEqual(again.key, proofs.key);
      assert.equal(again.count, 2);
      assert.equal(again.read, false);

      await db.query(
        "update joumble.sessions set ends_at=clock_timestamp()-interval '1 minute' where id=$1",
        [sessionId],
      );
      items = await list(HOST);
      assert.equal(items.filter((i) => i.kind === "proofs").length, 0);
      const review = items.find((i) => i.kind === "review")!;
      assert.equal(review.count, 2);
      assert.equal(review.read, false);

      await mark(HOST, "read_all");
      assert.ok((await list(HOST)).every((i) => i.read));

      // A finished game shows its results for two weeks.
      await db.query(
        "update joumble.sessions set state='finished' where id=$1",
        [sessionId],
      );
      items = await list(HOST);
      assert.equal(items.find((i) => i.kind === "finished")?.read, false);
      await db.query(
        "update joumble.sessions set ends_at=clock_timestamp()-interval '15 days' where id=$1",
        [sessionId],
      );
      assert.equal(
        (await list(HOST)).some((i) => i.kind === "finished"),
        false,
      );

      await assert.rejects(mark(HOST, "read", { keys: [] }), /invalid_payload/);
      await assert.rejects(
        mark(HOST, "read", { keys: ["x".repeat(201)] }),
        /invalid_payload/,
      );
      await assert.rejects(mark(HOST, "delete"), /invalid_action/);
      // On Neon a participant is refused; on Supabase every account is an identity and sees nothing.
      if (provider === "neon") await assert.rejects(list(mina), /forbidden/);
      else assert.deepEqual(await list(mina), []);
    } finally {
      await db.close();
    }
  });
}
