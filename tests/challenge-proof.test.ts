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

// A one-pixel JPEG is enough: the database checks size and type, not the picture.
const PIXEL = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: photo and text proofs are required, kept for the owner, then erased`, async () => {
    const db = await database(undefined, provider);
    try {
      const [mina, noe] = [crypto.randomUUID(), crypto.randomUUID()];
      await registerUsers(db, [mina, noe]);
      const rules = config();
      const [onsite] = rules.tasks;
      const photo = {
        ...onsite,
        id: crypto.randomUUID(),
        title: "Photo",
        proof: "photo",
      };
      const text = {
        ...onsite,
        id: crypto.randomUUID(),
        title: "Texte",
        proof: "text",
      };
      rules.tasks = [onsite, photo, text];
      await assert.rejects(
        command(db, HOST, "save_activity", {
          title: "Lien",
          config: { ...rules, tasks: [{ ...onsite, proof: "link" }] },
        }),
        /invalid_task/,
      );
      const { activityId } = await command(db, HOST, "save_activity", {
        title: "Preuves",
        config: rules,
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId,
      });
      const act = (action: string, body = {}, actor = HOST) =>
        command(db, actor, action, { sessionId, ...body });
      const prove = (
        body: object,
        actor: string,
        requestId = crypto.randomUUID(),
      ) =>
        rpc(db, actor, "joumble_submit_proof", {
          p_payload: { sessionId, ...body },
          p_request_id: requestId,
        }) as Promise<{ submissionId: string }>;
      await act("open");
      const staff = () =>
        rpc(db, HOST, "joumble_snapshot", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const { code } = (await staff()).session;
      assert.deepEqual(
        (await staff()).session.tasks.map((t) => t.proof),
        ["onsite", "photo", "text"],
      );
      await act("join", { code, name: "Mina" }, mina);
      await act("join", { code, name: "Noé" }, noe);
      await act("start");

      await act("submit", { taskId: onsite.id }, mina);
      await assert.rejects(
        act("submit", { taskId: photo.id }, mina),
        /invalid_proof/,
      );
      await assert.rejects(
        prove({ taskId: onsite.id, proofKind: "text", proofText: "x" }, noe),
        /invalid_proof/,
      );
      await assert.rejects(
        prove({ taskId: photo.id, proofKind: "text", proofText: "x" }, mina),
        /invalid_proof/,
      );
      await assert.rejects(
        prove({ taskId: text.id, proofKind: "text", proofText: "   " }, mina),
        /invalid_proof/,
      );
      const requestId = crypto.randomUUID();
      const sent = await prove(
        {
          taskId: photo.id,
          proofKind: "photo",
          proofMime: "image/jpeg",
          proofPhoto: PIXEL,
        },
        mina,
        requestId,
      );
      const again = await prove(
        {
          taskId: photo.id,
          proofKind: "photo",
          proofMime: "image/jpeg",
          proofPhoto: PIXEL,
        },
        mina,
        requestId,
      );
      assert.equal(
        again.submissionId,
        sent.submissionId,
        "a retry is idempotent",
      );
      const written = await prove(
        { taskId: text.id, proofKind: "text", proofText: "  Le pont rouge  " },
        mina,
      );

      assert.deepEqual(
        await rpc(db, HOST, "joumble_proof", {
          p_submission: written.submissionId,
        }),
        { kind: "text", text: "Le pont rouge", mime: null, photo: null },
      );
      assert.deepEqual(
        await rpc(db, HOST, "joumble_proof", {
          p_submission: sent.submissionId,
        }),
        { kind: "photo", text: null, mime: "image/jpeg", photo: PIXEL },
      );
      for (const actor of [OTHER, mina])
        await assert.rejects(
          rpc(db, actor, "joumble_proof", { p_submission: sent.submissionId }),
          /forbidden/,
        );

      await db.query(
        "update joumble.sessions set ends_at=clock_timestamp()-interval '31 days' where id=$1",
        [sessionId],
      );
      assert.equal(
        await rpc(db, HOST, "joumble_proof", {
          p_submission: sent.submissionId,
        }),
        null,
      );
      const left = await db.query<{ n: number }>(
        "select count(*)::int as n from joumble.submission_proofs",
      );
      assert.equal(left.rows[0].n, 0);
    } finally {
      await db.close();
    }
  });
}
