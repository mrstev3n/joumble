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
import type {
  ParticipationRecovery,
  ParticipationMergePreview,
} from "../shared/participation.ts";

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: a finished challenge recalculates scores and audits merge and undo`, async () => {
    const db = await database(undefined, provider);
    try {
      const [keeper, removed, peer] = Array.from({ length: 3 }, () =>
        crypto.randomUUID(),
      );
      await registerUsers(db, [keeper, removed, peer]);
      const rules = config(3);
      const { activityId } = await command(db, HOST, "save_activity", {
        title: "Défis terminés",
        config: rules,
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId,
      });
      const act = (
        action: string,
        body = {},
        actor = HOST,
        requestId = crypto.randomUUID(),
      ) => command(db, actor, action, { sessionId, ...body }, requestId);
      const ranking = () =>
        rpc(db, null, "joumble_projection", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const staff = () =>
        rpc(db, HOST, "joumble_snapshot", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const preview = async (body: object) =>
        (
          (await act("preview_participant_merge", body)) as unknown as {
            mergePreview: ParticipationMergePreview;
          }
        ).mergePreview;
      await act("open");
      const { code } = (await ranking()).session;
      const { participantId: keepId } = await act(
        "join",
        { code, name: "Mina" },
        keeper,
      );
      const { participantId: removeId } = await act(
        "join",
        { code, name: "Mina B" },
        removed,
      );
      await act("join", { code, name: "Noé" }, peer);
      await act("start");
      for (const participant of [removed, keeper, peer]) {
        const { submissionId } = await act(
          "submit",
          { taskId: rules.tasks[0].id },
          participant,
        );
        await act("evaluate", { submissionId, status: "accepted", points: 10 });
      }
      await act("stop");
      const pair = { keepId, removeId };
      const provisional = await preview(pair);
      await act("finalize");
      const before = await ranking();
      assert.equal(before.session.state, "finished");
      assert.deepEqual(
        before.leaderboard.map(({ name, score }) => [name, score]),
        [
          ["Mina B", 13],
          ["Mina", 12],
          ["Noé", 11],
        ],
      );
      await assert.rejects(
        act("merge_participants", { ...pair, token: provisional.token }),
        /conflict_participant/,
      );
      await assert.rejects(
        act("preview_participant_merge", pair, OTHER),
        /forbidden/,
      );
      await assert.rejects(
        act("request_participation", { name: "Mina" }, peer),
        /closed/,
      );
      await assert.rejects(
        act(
          "recover_participation",
          { name: "Mina", returnCode: "INVALID" },
          peer,
        ),
        /closed/,
      );
      await assert.rejects(
        act("submit", { taskId: rules.tasks[0].id }, keeper),
        /closed/,
      );
      const merge = { ...pair, token: (await preview(pair)).token };
      const mergeRequest = crypto.randomUUID();
      const first = await act("merge_participants", merge, HOST, mergeRequest);
      assert.deepEqual(
        await act("merge_participants", merge, HOST, mergeRequest),
        first,
      );
      const merged = await ranking();
      assert.deepEqual(
        merged.leaderboard.map(({ name, score }) => [name, score]),
        [
          ["Mina", 13],
          ["Noé", 12],
        ],
      );
      assert.equal(merged.session.revision, before.session.revision + 1);
      const mergeId = (await staff()).latestMergeId;
      const undoRequest = crypto.randomUUID();
      const undone = await act(
        "undo_participant_merge",
        { mergeId },
        HOST,
        undoRequest,
      );
      assert.deepEqual(
        await act("undo_participant_merge", { mergeId }, HOST, undoRequest),
        undone,
      );
      assert.deepEqual((await ranking()).leaderboard, before.leaderboard);
      const {
        rows: [audit],
      } = await db.query(
        "select actor, undone_by, ranking_before, ranking_before_undo from joumble.participation_merges where id=$1",
        [mergeId],
      );
      assert.deepEqual(audit, {
        actor: HOST,
        undone_by: HOST,
        ranking_before: before.leaderboard,
        ranking_before_undo: merged.leaderboard,
      });
      assert.ok(!JSON.stringify(await staff()).includes("ranking_before"));
      await act("archive_session");
      await assert.rejects(preview(pair), /not_found/);
    } finally {
      await db.close();
    }
  });
  test(`${provider}: challenge participation recovery and reversible merge preserve scored work`, async () => {
    const db = await database(undefined, provider);
    try {
      const [alpha, beta, gamma, delta] = Array.from({ length: 4 }, () =>
        crypto.randomUUID(),
      );
      await registerUsers(db, [alpha, beta, gamma, delta]);
      const challenge = config();
      const activity = await command(db, HOST, "save_activity", {
        title: "Reprise",
        config: challenge,
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId: activity.activityId,
      });
      await command(db, HOST, "open", { sessionId });
      const projection = () =>
        rpc(db, null, "joumble_projection", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const view = (actor: string) =>
        rpc(db, actor, "joumble_snapshot", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const {
        session: { code },
      } = await projection();
      const doCommand = (
        actor: string,
        action: string,
        payload: Record<string, unknown> = {},
        requestId = crypto.randomUUID(),
      ) =>
        command(
          db,
          actor,
          action,
          { sessionId, ...payload },
          requestId,
        ) as Promise<{
          participantId?: string;
          recovery?: ParticipationRecovery;
          mergePreview?: ParticipationMergePreview;
        }>;
      const oldJoin = { code, name: "Léa M." };
      const oldJoinId = crypto.randomUUID();
      const [seat, collision] = await Promise.all([
        doCommand(alpha, "join", oldJoin, oldJoinId),
        doCommand(beta, "join", { code, name: " LEA m. " }),
      ]);
      const first = seat.participantId;
      assert.ok(first);
      assert.equal(collision.recovery?.state, "name_taken");
      assert.equal((await projection()).leaderboard.length, 1);
      const secret = (await view(alpha)).participant?.returnCode!;
      assert.match(secret, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/);
      assert.ok(!JSON.stringify(await view(HOST)).includes(secret));
      assert.ok(!JSON.stringify(await projection()).includes(secret));
      const recovery = (actor: string, returnCode: string) =>
        doCommand(actor, "recover_participation", {
          name: "Léa M.",
          returnCode,
        });
      assert.equal(
        (await recovery(beta, "INVALID")).recovery?.state,
        "invalid_code",
      );
      await command(db, HOST, "start", { sessionId });
      const { submissionId } = await command(db, alpha, "submit", {
        sessionId,
        taskId: challenge.tasks[0].id,
      });
      await command(db, HOST, "evaluate", {
        sessionId,
        submissionId,
        status: "accepted",
        points: 7,
      });
      assert.equal((await recovery(beta, secret)).participantId, first);
      await assert.rejects(view(alpha), /forbidden/);
      assert.equal((await view(beta)).participant?.score, 7);
      const next = (await view(beta)).participant?.returnCode!;
      assert.notEqual(next, secret);
      await assert.rejects(
        doCommand(alpha, "submit", { taskId: challenge.tasks[0].id }),
        /forbidden/,
      );
      for (let i = 0; i < 5; i++)
        assert.equal(
          (await recovery(gamma, secret)).recovery?.state,
          "invalid_code",
        );
      assert.equal(
        (await recovery(gamma, next)).recovery?.state,
        "rate_limited",
      );
      const request = () =>
        doCommand(gamma, "request_participation", { name: "Léa M." });
      const declined = (await request()).recovery!;
      await assert.rejects(
        doCommand(OTHER, "resolve_participation_request", {
          requestId: declined.requestId,
          approve: true,
        }),
        /forbidden/,
      );
      await assert.rejects(
        doCommand(HOST, "resolve_participation_request", {
          requestId: declined.requestId,
          approve: true,
        }),
        /conflict_participant_active/,
      );
      await doCommand(HOST, "resolve_participation_request", {
        requestId: declined.requestId,
        approve: false,
      });
      assert.equal(
        (
          await doCommand(gamma, "request_participation", {
            requestId: declined.requestId,
          })
        ).recovery?.state,
        "refused",
      );
      const cancelled = (await request()).recovery!;
      assert.equal(
        (
          await doCommand(gamma, "cancel_participation_request", {
            requestId: cancelled.requestId,
          })
        ).recovery?.state,
        "cancelled",
      );
      const accepted = (await request()).recovery!;
      await doCommand(HOST, "resolve_participation_request", {
        requestId: accepted.requestId,
        approve: true,
        confirmActive: true,
      });
      assert.equal((await view(gamma)).participant?.id, first);
      await assert.rejects(view(beta), /forbidden/);
      const second = (await doCommand(delta, "join", { code, name: "Léa B." }))
        .participantId!;
      const { submissionId: winning } = await command(db, delta, "submit", {
        sessionId,
        taskId: challenge.tasks[0].id,
      });
      await command(db, HOST, "evaluate", {
        sessionId,
        submissionId: winning,
        status: "accepted",
        points: 10,
      });
      const { mergePreview } = await doCommand(
        HOST,
        "preview_participant_merge",
        { keepId: first, removeId: second },
      );
      assert.equal(mergePreview?.retained[0].points, 10);
      await doCommand(HOST, "merge_participants", {
        keepId: first,
        removeId: second,
        token: mergePreview?.token,
      });
      const merged = await view(HOST);
      assert.equal(merged.leaderboard.length, 1);
      assert.equal(merged.leaderboard[0]?.score, 13);
      assert.equal((await view(gamma)).participant?.submissions.length, 1);
      await assert.rejects(view(delta), /forbidden/);
      await doCommand(HOST, "undo_participant_merge", {
        mergeId: merged.latestMergeId,
      });
      assert.deepEqual(
        (await projection()).leaderboard.map((p) => [p.id, p.score]),
        [
          [second, 13],
          [first, 7],
        ],
      );
      const legacyCode = "A1B20C3D4E";
      await db.query(
        "update joumble.participants set return_code=$1 where id=$2",
        [legacyCode, first],
      );
      assert.equal((await view(gamma)).participant?.returnCode, legacyCode);
      assert.equal(
        (await recovery(beta, legacyCode.toLowerCase())).participantId,
        first,
      );
      const borrowed = await doCommand(alpha, "join", { code, name: "Mina" });
      assert.ok(borrowed.participantId);
      assert.notEqual(borrowed.participantId, first);
      assert.equal((await view(alpha)).participant?.score, 0);
      await assert.rejects(
        doCommand(alpha, "join", oldJoin, oldJoinId),
        /forbidden/,
      );
      for (const action of ["submit", "leave"])
        await assert.rejects(
          doCommand(alpha, action, {
            participantId: first,
            taskId: challenge.tasks[0].id,
          }),
          /forbidden/,
        );
      assert.ok(
        (
          await command(db, alpha, "submit", {
            sessionId,
            participantId: borrowed.participantId,
            taskId: challenge.tasks[0].id,
          })
        ).submissionId,
      );
      assert.equal((await view(beta)).participant?.score, 7);
    } finally {
      await db.close();
    }
  });

  test(`${provider}: a participant who left stays refused until the same identity joins again`, async () => {
    const db = await database(undefined, provider);
    try {
      const player = crypto.randomUUID();
      await registerUsers(db, [player]);
      const challenge = config();
      const activity = await command(db, HOST, "save_activity", {
        title: "Retour",
        config: challenge,
      });
      const { sessionId } = await command(db, HOST, "create_session", {
        activityId: activity.activityId,
      });
      await command(db, HOST, "open", { sessionId });
      await command(db, HOST, "start", { sessionId });
      const {
        session: { code },
      } = (await rpc(db, null, "joumble_projection", {
        p_key: sessionId,
      })) as Snapshot;
      const view = () =>
        rpc(db, player, "joumble_snapshot", {
          p_key: sessionId,
        }) as Promise<Snapshot>;
      const seat = await command(db, player, "join", { code, name: "Noa" });
      assert.ok(seat.participantId);
      await command(db, player, "leave", {
        sessionId,
        participantId: seat.participantId,
      });
      // The personal read still returns the seat: the entry must not trust it alone.
      assert.equal((await view()).participant?.id, seat.participantId);
      await assert.rejects(
        command(db, player, "participant_presence", { sessionId }),
        /forbidden/,
      );
      await assert.rejects(
        command(db, player, "submit", {
          sessionId,
          participantId: seat.participantId,
          taskId: challenge.tasks[0].id,
        }),
        /forbidden/,
      );
      const back = await command(db, player, "join", { code, name: "Noa" });
      assert.equal(back.participantId, seat.participantId);
      await command(db, player, "participant_presence", { sessionId });
      assert.ok(
        (
          await command(db, player, "submit", {
            sessionId,
            participantId: seat.participantId,
            taskId: challenge.tasks[0].id,
          })
        ).submissionId,
      );
    } finally {
      await db.close();
    }
  });
}

test("reviewed challenges migration retains legacy duplicate rows and permits repair", async () => {
  const db = await database(undefined, "neon", false);
  try {
    const users = [crypto.randomUUID(), crypto.randomUUID()];
    await registerUsers(db, users);
    const settings = config(2, false);
    const a = await command(db, HOST, "save_activity", {
      title: "Avant migration",
      config: settings,
    });
    const { sessionId } = await command(db, HOST, "create_session", {
      activityId: a.activityId,
    });
    await command(db, HOST, "open", { sessionId });
    const view = () =>
      rpc(db, null, "joumble_projection", {
        p_key: sessionId,
      }) as Promise<Snapshot>;
    const {
      session: { code },
    } = await view();
    const keep = await command(db, users[0], "join", { code, name: "Léa" });
    const remove = await command(db, users[1], "join", { code, name: " LEA " });
    assert.equal((await view()).leaderboard.length, 2);
    const { applyParticipationMigration } = await import("./db/database.ts");
    await applyParticipationMigration(db, "neon");
    assert.equal((await view()).leaderboard.length, 2);
    const pair = {
      sessionId,
      keepId: keep.participantId,
      removeId: remove.participantId,
    };
    const { mergePreview } = (await command(
      db,
      HOST,
      "preview_participant_merge",
      pair,
    )) as unknown as { mergePreview: ParticipationMergePreview };
    await command(db, HOST, "merge_participants", {
      ...pair,
      token: mergePreview.token,
    });
    assert.deepEqual(
      (await view()).leaderboard.map((p) => p.id),
      [keep.participantId],
    );
    const extra = crypto.randomUUID();
    await registerUsers(db, [extra]);
    assert.ok(
      (await command(db, extra, "join", { code, name: "Mina" })).participantId,
    );
    const staff = (await rpc(db, HOST, "joumble_snapshot", {
      p_key: sessionId,
    })) as Snapshot;
    await assert.rejects(
      command(db, HOST, "undo_participant_merge", {
        sessionId,
        mergeId: staff.latestMergeId,
      }),
      /conflict_participant/,
    );
    await command(db, HOST, "start", { sessionId });
    await command(db, HOST, "stop", { sessionId });
    await command(db, HOST, "finalize", { sessionId });
    await command(db, HOST, "undo_participant_merge", {
      sessionId,
      mergeId: staff.latestMergeId,
    });
    const restored = await view();
    assert.equal(restored.session.state, "finished");
    assert.equal(restored.session.capacity, 2);
    assert.equal(restored.leaderboard.length, 3);
    assert.ok(
      restored.leaderboard.some(({ id }) => id === remove.participantId),
    );
  } finally {
    await db.close();
  }
});
