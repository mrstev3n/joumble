import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { database, HOST, OTHER, registerUsers, rpc } from "./db/database.ts";

interface Saved {
  id: string;
  kind: string;
  title: string;
  summary: string;
  theme: string;
  motif: string;
  cover: unknown;
  preview: string[];
  itemCount: number;
  visual: boolean;
  payload?: Record<string, unknown>;
}

test("templates migration: the Supabase file is the Neon file behind the identity adapter", async () => {
  const neon = await readFile(
    new URL(
      "../database/migrations/20261207_organizer_templates.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const supabase = await readFile(
    new URL(
      "../supabase/migrations/20261207100000_joumble_organizer_templates.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.equal(
    neon
      .replaceAll("joumble.actor_id()", "auth.uid()")
      .replaceAll("joumble.identities(id)", "auth.users(id)")
      .replace(/\bjoumble_guest\b/g, "anon")
      .replace(/\bjoumble_actor\b/g, "authenticated")
      .replace(/\bjoumble_runtime\b/g, "service_role")
      .replace(
        "20261206_notifications.sql",
        "20261206100000_joumble_notifications.sql",
      ),
    supabase,
  );
});

const quiz = {
  kind: "quiz",
  title: "  Capitales  ",
  summary: "Six capitales du monde.",
  theme: "monde",
  motif: "globe",
  cover: null,
  preview: ["Capitale du Bénin ?", "Capitale du Japon ?"],
  itemCount: 6,
  visual: true,
  payload: { workspaceId: "w", content: { title: "Capitales" } },
};

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: an organizer saves, reads, replaces and deletes their own templates`, async () => {
    const db = await database(undefined, provider);
    try {
      const call = (user: string, action: string, payload: unknown = {}) =>
        rpc(db, user, "joumble_templates", {
          p_action: action,
          p_payload: payload,
        });
      const list = async (user: string) =>
        ((await call(user, "list")) as { templates: Saved[] }).templates;
      assert.deepEqual(await list(HOST), []);

      const saved = (await call(HOST, "save", quiz)) as Saved;
      assert.equal(saved.title, "Capitales");
      assert.equal(saved.itemCount, 6);
      assert.equal(saved.visual, true);
      assert.equal(saved.payload, undefined);
      assert.deepEqual(await list(OTHER), []);
      const listed = await list(HOST);
      assert.equal(listed.length, 1);
      assert.equal(listed[0].payload, undefined);
      assert.deepEqual(listed[0].preview, quiz.preview);

      const read = (await call(HOST, "get", { id: saved.id })) as Saved;
      assert.deepEqual(read.payload, quiz.payload);
      await assert.rejects(call(OTHER, "get", { id: saved.id }), /not_found/);
      await assert.rejects(
        call(OTHER, "save", { ...quiz, id: saved.id }),
        /not_found/,
      );

      const cover = {
        workspaceId: crypto.randomUUID(),
        id: "media_1",
        version: 2,
      };
      const replaced = (await call(HOST, "save", {
        ...quiz,
        id: saved.id,
        title: "Capitales d’Afrique",
        cover,
      })) as Saved;
      assert.equal(replaced.id, saved.id);
      assert.equal(replaced.title, "Capitales d’Afrique");
      assert.deepEqual(replaced.cover, cover);
      assert.equal((await list(HOST)).length, 1);

      for (const wrong of [
        { ...quiz, title: " " },
        { ...quiz, kind: "poll" },
        { ...quiz, theme: "sport" },
        { ...quiz, motif: "Globe!" },
        { ...quiz, preview: ["a", "b", "c"] },
        { ...quiz, preview: [1] },
        { ...quiz, itemCount: 501 },
        { ...quiz, visual: "yes" },
        { ...quiz, payload: [] },
        { ...quiz, cover: { ...cover, extra: true } },
        { ...quiz, cover: { ...cover, workspaceId: "w" } },
        { ...quiz, payload: { text: "x".repeat(200001) } },
      ])
        await assert.rejects(call(HOST, "save", wrong), /invalid_payload/);
      await assert.rejects(call(HOST, "get", { id: "1" }), /invalid_payload/);
      await assert.rejects(call(HOST, "rename"), /invalid_action/);

      await call(HOST, "delete", { id: saved.id });
      assert.deepEqual(await list(HOST), []);
      await assert.rejects(call(HOST, "delete", { id: saved.id }), /not_found/);

      const mina = crypto.randomUUID();
      await registerUsers(db, [mina]);
      if (provider === "neon") await assert.rejects(list(mina), /forbidden/);
      else assert.deepEqual(await list(mina), []);
    } finally {
      await db.close();
    }
  });
}
