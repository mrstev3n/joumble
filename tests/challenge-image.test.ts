import { test } from "node:test";
import assert from "node:assert/strict";
import {
  command,
  config,
  database,
  HOST,
  OTHER,
  registerUsers,
  rpc,
} from "./db/database.ts";
import type { Snapshot } from "../shared/contracts.ts";

// The database checks the type's signature and the size, not the picture itself.
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9,
]).toString("base64");
const NOT_JPEG = Buffer.from("not a picture at all").toString("base64");

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: a challenge picture belongs to its owner and reaches the game's players only`, async () => {
    const db = await database(undefined, provider);
    try {
      const [mina, stranger] = [crypto.randomUUID(), crypto.randomUUID()];
      await registerUsers(db, [mina, stranger]);
      const save = (actor: string, data = JPEG, mime = "image/jpeg") =>
        rpc(db, actor, "joumble_save_task_image", {
          p_payload: { mime, data },
        }) as Promise<{ id: string }>;
      const read = (actor: string, id: string) =>
        rpc(db, actor, "joumble_task_image", { p_image: id }) as Promise<{
          mime: string;
          data: string;
        }>;

      await assert.rejects(save(mina), /forbidden/);
      await assert.rejects(save(HOST, NOT_JPEG), /invalid_image/);
      await assert.rejects(save(HOST, JPEG, "image/png"), /invalid_image/);
      const { id } = await save(HOST);
      const { id: others } = await save(OTHER);
      assert.deepEqual(await read(HOST, id), {
        mime: "image/jpeg",
        data: JPEG,
      });
      await assert.rejects(read(OTHER, id), /not_found/);

      const rules = config();
      const [first] = rules.tasks;
      const pictured = {
        ...first,
        image: { id, alt: "Le hall d'entrée" },
      };
      await assert.rejects(
        command(db, HOST, "save_activity", {
          title: "Volée",
          config: { ...rules, tasks: [{ ...first, image: { id: others } }] },
        }),
        /invalid_task/,
      );
      await assert.rejects(
        command(db, HOST, "save_activity", {
          title: "Trop long",
          config: {
            ...rules,
            tasks: [{ ...first, image: { id, alt: "x".repeat(201) } }],
          },
        }),
        /invalid_task/,
      );
      const { activityId } = await command(db, HOST, "save_activity", {
        title: "Images",
        config: { ...rules, tasks: [pictured] },
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId,
      });
      await command(db, HOST, "open", { sessionId });
      const snapshot = (await rpc(db, HOST, "joumble_snapshot", {
        p_key: sessionId,
      })) as Snapshot;
      assert.deepEqual(snapshot.session.tasks[0].image, {
        id,
        alt: "Le hall d'entrée",
      });

      // Before joining, a participant cannot read it; after, they can.
      await assert.rejects(read(mina, id), /not_found/);
      await command(db, mina, "join", {
        sessionId,
        code: snapshot.session.code,
        name: "Mina",
      });
      assert.equal((await read(mina, id)).data, JPEG);
      await assert.rejects(read(stranger, id), /not_found/);

      // Unused pictures go after a day; pictures in use stay.
      await db.exec(
        "update joumble.task_images set created_at=created_at-interval '2 days'",
      );
      await db.exec("select joumble.purge_task_images()");
      const left = await db.query<{ id: string }>(
        "select id from joumble.task_images order by id",
      );
      assert.deepEqual(
        left.rows.map((r) => r.id),
        [id],
      );
    } finally {
      await db.close();
    }
  });
}
