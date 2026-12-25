import { test } from "node:test";
import assert from "node:assert/strict";
import {
  command,
  config,
  database,
  HOST,
  registerUsers,
  rpc,
} from "./db/database.ts";
import type { Snapshot } from "../shared/contracts.ts";
import { avatarEmojis, isAvatar, randomAvatar } from "../shared/avatar.ts";

test("shared avatars accept the twelve animals and reject anything else", () => {
  assert.equal(avatarEmojis.length, 12);
  for (let i = 0; i < 50; i++) assert.ok(isAvatar(randomAvatar()));
  assert.equal(isAvatar({ emoji: "dragon", color: "sun" }), false);
  assert.equal(isAvatar({ emoji: "fox" }), false);
});

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: a challenge participant keeps the avatar chosen at entry everywhere`, async () => {
    const db = await database(undefined, provider);
    try {
      const [mina, noe, bad] = Array.from({ length: 3 }, () =>
        crypto.randomUUID(),
      );
      await registerUsers(db, [mina, noe, bad]);
      const { activityId } = await command(db, HOST, "save_activity", {
        title: "Avatars",
        config: config(2),
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId,
      });
      await command(db, HOST, "open", { sessionId });
      const projection = () =>
        rpc(db, null, "joumble_projection", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const { code } = (await projection()).session;
      const fox = { emoji: "fox", color: "coral" };
      const { participantId } = await command(db, mina, "join", {
        code,
        name: "Mina",
        avatar: { ...fox, unused: "discarded" },
      });
      await command(db, noe, "join", { code, name: "Noé" });
      await assert.rejects(
        command(db, bad, "join", {
          code,
          name: "Zoé",
          avatar: { emoji: "dragon", color: "sun" },
        }),
        /invalid_avatar/,
      );
      // A second join from the same browser does not replace the first choice.
      await command(db, mina, "join", {
        code,
        name: "Mina",
        avatar: { emoji: "owl", color: "sky" },
      });

      const board = (await projection()).leaderboard;
      assert.deepEqual(board.find((x) => x.id === participantId)?.avatar, fox);
      assert.equal(board.find((x) => x.name === "Noé")?.avatar, undefined);

      const own = (await rpc(db, mina, "joumble_snapshot", {
        p_key: sessionId,
      })) as Snapshot;
      assert.deepEqual(own.participant?.avatar, fox);

      await command(db, HOST, "start", { sessionId });
      const task = own.session.tasks[0];
      await command(db, mina, "submit", {
        sessionId,
        participantId,
        taskId: task.id,
      });
      const staff = (await rpc(db, HOST, "joumble_snapshot", {
        p_key: sessionId,
      })) as Snapshot;
      assert.deepEqual(
        staff.participants?.find((x) => x.id === participantId)?.avatar,
        fox,
      );
      assert.deepEqual(staff.reviews?.[0]?.avatar, fox);
    } finally {
      await db.close();
    }
  });
}
