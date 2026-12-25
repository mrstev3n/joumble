import { test } from "node:test";
import assert from "node:assert/strict";
import {
  database,
  command,
  config,
  HOST,
  OTHER,
  rpc,
  asUser,
  registerUsers,
} from "./db/database.ts";
import type { Snapshot } from "../shared/contracts.ts";

for (const provider of ["supabase", "neon"] as const) {
  test(`${provider} PostgreSQL: full review flow, ownership, resubmission, ordering and immutable final result`, async () => {
    const db = await database(undefined, provider);
    try {
      const cfg = config();
      const a = await command(db, HOST, "save_activity", {
        title: "Atelier design",
        config: cfg,
      });
      const s = await command(db, HOST, "create_session", {
        activityId: a.activityId,
      });
      // Editing a reusable activity must not rewrite a session's copied rules.
      await command(db, HOST, "save_activity", {
        id: a.activityId,
        title: "Next workshop",
        config: { ...cfg, speedBonus: false },
      });
      const copied = (
        await db.query<{ rules_snapshot: unknown }>(
          "select rules_snapshot from joumble.sessions where id=$1",
          [s.sessionId],
        )
      ).rows[0];
      assert.deepEqual(copied.rules_snapshot, cfg);
      await assert.rejects(
        command(db, OTHER, "open", { sessionId: s.sessionId }),
        /forbidden/,
      );
      await assert.rejects(
        rpc(db, null, "joumble_projection", { p_key: s.sessionId }),
        /not_found/,
      );
      await command(db, HOST, "open", { sessionId: s.sessionId });
      const view = (await rpc(db, null, "joumble_projection", {
        p_key: s.sessionId,
      })) as Snapshot;
      assert.equal(view.session.mode, "reviewed-tasks");
      assert.equal(view.session.version, 1);
      assert.equal(view.session.speedBonus, true);
      const users = Array.from({ length: 4 }, () => crypto.randomUUID());
      await registerUsers(db, users);
      for (let i = 0; i < users.length; i++)
        await command(db, users[i], "join", {
          code: view.session.code,
          name: "Participant " + i,
        });
      await command(db, HOST, "start", { sessionId: s.sessionId });
      await assert.rejects(
        command(db, users[0], "evaluate", { sessionId: s.sessionId }),
        /forbidden/,
      );
      const submit = async (i: number) =>
        command(db, users[i], "submit", {
          sessionId: s.sessionId,
          taskId: cfg.tasks[0].id,
        });
      const u0 = await submit(0),
        u1 = await submit(1),
        u2 = await submit(2),
        u3 = await submit(3);
      const evaluate = (id: string, points: number, status = "accepted") =>
        command(db, HOST, "evaluate", {
          sessionId: s.sessionId,
          submissionId: id,
          points,
          status,
        });
      await Promise.all([
        evaluate(u3.submissionId, 10),
        evaluate(u3.submissionId, 10),
      ]);
      await evaluate(u2.submissionId, 10);
      await evaluate(u1.submissionId, 7);
      await evaluate(u0.submissionId, 0, "refused");
      const retryId = crypto.randomUUID();
      const retried = await command(
        db,
        users[0],
        "submit",
        { sessionId: s.sessionId, taskId: cfg.tasks[0].id },
        retryId,
      );
      assert.deepEqual(
        retried,
        await command(
          db,
          users[0],
          "submit",
          { sessionId: s.sessionId, taskId: cfg.tasks[0].id },
          retryId,
        ),
      );
      await assert.rejects(
        command(db, users[0], "submit", {
          sessionId: s.sessionId,
          taskId: cfg.tasks[0].id,
        }),
        /conflict_submission/,
      );
      await command(db, HOST, "stop", { sessionId: s.sessionId });
      await assert.rejects(
        command(db, HOST, "finalize", { sessionId: s.sessionId }),
        /pending_reviews/,
      );
      await evaluate(retried.submissionId, 10);
      const full = (await rpc(db, HOST, "joumble_snapshot", {
        p_key: s.sessionId,
      })) as Snapshot;
      assert.deepEqual(
        full.leaderboard.map((x) => x.score),
        [13, 12, 11, 7],
      );
      const own = (await rpc(db, users[0], "joumble_snapshot", {
        p_key: s.sessionId,
      })) as Snapshot;
      assert.equal(own.reviews, undefined);
      const first = full.reviews?.find((r) => r.id === u0.submissionId);
      const other = full.reviews?.find((r) => r.id === u1.submissionId);
      assert.equal(first?.participantName, "Participant 0");
      assert.equal(other?.participantName, "Participant 1");
      assert.ok(own.participant?.id);
      assert.equal(first?.participantId, own.participant.id);
      assert.ok(other?.participantId);
      assert.notEqual(first?.participantId, other.participantId);
      const publicView = (await rpc(db, null, "joumble_projection", {
        p_key: s.sessionId,
      })) as Snapshot;
      assert.equal(publicView.reviews, undefined);
      assert.equal(publicView.participant, undefined);
      await assert.rejects(
        rpc(db, OTHER, "joumble_snapshot", { p_key: s.sessionId }),
        /forbidden/,
      );
      await asUser(db, users[0], (tx) =>
        assert.rejects(
          tx.query("update joumble.submissions set base_points=999"),
          /permission denied/,
        ),
      );
      await command(db, HOST, "finalize", { sessionId: s.sessionId });
      await assert.rejects(evaluate(u1.submissionId, 10), /invalid_state/);
      await command(db, HOST, "archive_session", { sessionId: s.sessionId });
      await assert.rejects(
        rpc(db, null, "joumble_projection", { p_key: s.sessionId }),
        /not_found/,
      );
      await assert.rejects(
        command(db, OTHER, "restore_session", { sessionId: s.sessionId }),
        /forbidden/,
      );
      await command(db, HOST, "restore_session", { sessionId: s.sessionId });
      await command(db, HOST, "archive_activity", { activityId: a.activityId });
      await assert.rejects(
        command(db, OTHER, "restore_activity", { activityId: a.activityId }),
        /forbidden/,
      );
      await command(db, HOST, "restore_activity", { activityId: a.activityId });
      assert.deepEqual(
        (
          (await rpc(db, null, "joumble_projection", {
            p_key: s.sessionId,
          })) as Snapshot
        ).leaderboard,
        full.leaderboard,
      );
      assert.equal(
        (
          (await rpc(db, null, "joumble_projection", {
            p_key: s.sessionId,
          })) as Snapshot
        ).session.state,
        "finished",
      );
    } finally {
      await db.close();
    }
  });

  test(`${provider} PostgreSQL: 100 admissions, duplicate joins, deadline, capacity and ties`, async () => {
    const db = await database(undefined, provider);
    try {
      const cfg = config(100, false);
      const a = await command(db, HOST, "save_activity", {
        title: "100 joueurs",
        config: cfg,
      });
      const s = await command(db, HOST, "create_session", {
        activityId: a.activityId,
      });
      await command(db, HOST, "open", { sessionId: s.sessionId });
      const view = (await rpc(db, null, "joumble_projection", {
        p_key: s.sessionId,
      })) as Snapshot;
      const users = Array.from({ length: 101 }, () => crypto.randomUUID());
      for (const user of users) await registerUsers(db, [user]);
      const started = performance.now();
      await Promise.all(
        users.slice(0, 100).map((user, i) =>
          command(db, user, "join", {
            code: view.session.code,
            name: "P" + i,
          }),
        ),
      );
      assert.equal(
        (
          (await rpc(db, null, "joumble_projection", {
            p_key: s.sessionId,
          })) as Snapshot
        ).leaderboard.length,
        100,
      );
      await assert.rejects(
        command(db, users[100], "join", {
          code: view.session.code,
          name: "Too many",
        }),
        /full/,
      );
      await command(db, users[0], "join", {
        code: view.session.code,
        name: "Duplicate",
      });
      await command(db, HOST, "start", { sessionId: s.sessionId });
      for (const user of users.slice(0, 2)) {
        const sent = await command(db, user, "submit", {
          sessionId: s.sessionId,
          taskId: cfg.tasks[0].id,
        });
        await command(db, HOST, "evaluate", {
          sessionId: s.sessionId,
          submissionId: sent.submissionId,
          status: "accepted",
          points: 10,
        });
      }
      await db.query(
        "update joumble.sessions set ends_at=clock_timestamp()-interval '1 second' where id=$1",
        [s.sessionId],
      );
      await assert.rejects(
        command(db, users[0], "submit", {
          sessionId: s.sessionId,
          taskId: cfg.tasks[0].id,
        }),
        /closed/,
      );
      await assert.rejects(
        command(db, HOST, "extend", { sessionId: s.sessionId, minutes: 5 }),
        /invalid_state/,
      );
      const done = (await rpc(db, null, "joumble_projection", {
        p_key: s.sessionId,
      })) as Snapshot;
      assert.deepEqual(
        done.leaderboard.slice(0, 2).map((x) => [x.score, x.rank]),
        [
          [10, 1],
          [10, 1],
        ],
      );
      assert.ok(
        done.leaderboard.slice(2).every((x) => x.score === 0 && x.rank === 3),
      );
      assert.equal(done.session.state, "review");
      console.log(
        "Local 100-player admission exercise ms:",
        Math.round(performance.now() - started),
      );
    } finally {
      await db.close();
    }
  });
}
