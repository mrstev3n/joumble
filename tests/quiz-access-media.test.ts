import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createApi } from "../worker/api.ts";
import { QuizService } from "../worker/quiz/service.ts";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { database, HOST, OTHER, registerUsers } from "./db/database.ts";
import { createQuizAccessMediaRoutes } from "../worker/quiz-access/routes.ts";
import {
  authorizeQuizAccess,
  validateQuizMedia,
  quizAccessHooks,
} from "../worker/quiz-access/hooks.ts";
import {
  validateMediaBytes,
  decodeMediaBase64,
} from "../worker/quiz-media/validation.ts";
import { visibleQuizMedia } from "../worker/quiz-media/visibility.ts";
import { postgresQuizStore, emptyQuizState } from "../worker/quiz/store.ts";
import {
  defaultQuizSettings,
  type QuizContent,
  type QuizActivity,
  type QuizCommandResult,
  type QuizSnapshot,
} from "../shared/quiz.ts";
import type { QuizMedia } from "../shared/quiz-access.ts";

const permissions = { prepare: true, animate: false, results: false };
const all = { prepare: true, animate: true, results: true };
const png = await readFile(
  new URL("./fixtures/quiz-media/red.png", import.meta.url),
);
const blue = await readFile(
  new URL("./fixtures/quiz-media/blue.png", import.meta.url),
);
async function setup(provider: "supabase" | "neon" = "supabase") {
  const db = await database(undefined, provider);
  for (const name of ["access", "media"])
    await db.exec(
      await readFile(
        new URL(
          `../database/migrations/20261030_quiz_${name}.sql`,
          import.meta.url,
        ),
        "utf8",
      ),
    );
  const member = crypto.randomUUID(),
    guest = crypto.randomUUID();
  await registerUsers(db, [member], "organizer");
  await registerUsers(db, [guest]);
  for (const id of [HOST, OTHER, member])
    await db.query("select joumble.quiz_register_identity($1,'organizer')", [
      id,
    ]);
  await db.query("select joumble.quiz_register_identity($1,'participant')", [
    guest,
  ]);
  async function rpc(
    actor: string | null,
    kind: "access" | "media",
    action: string,
    payload: Record<string, unknown> = {},
  ) {
    return db.transaction(async (tx) => {
      await tx.query(
        "select set_config('joumble.actor_id',$1,true),set_config('request.jwt.claim.sub',$1,true)",
        [actor ?? ""],
      );
      await tx.exec(
        `set local role ${provider === "neon" ? (actor ? "joumble_actor" : "joumble_guest") : actor ? "authenticated" : "anon"}`,
      );
      return (
        await tx.query<{ value: any }>(
          `select public.joumble_quiz_${kind}($1,$2::jsonb) as value`,
          [action, JSON.stringify(payload)],
        )
      ).rows[0].value;
    });
  }
  const workspaceId = crypto.randomUUID();
  await rpc(HOST, "access", "create_workspace", {
    id: workspaceId,
    name: "Atelier",
  });
  const invite = async (userId = member, p = permissions) =>
    rpc(HOST, "access", "invite", {
      workspaceId,
      id: crypto.randomUUID(),
      userId,
      permissions: p,
    });
  return { db, member, guest, rpc, workspaceId, invite };
}
test("quiz access: independent permissions, nominative invitations, revocation and isolation on both foundations", async () => {
  for (const provider of ["supabase", "neon"] as const) {
    const { db, member, guest, rpc, workspaceId, invite } =
      await setup(provider);
    try {
      await assert.rejects(rpc(guest, "access", "list"), /forbidden/);
      await assert.rejects(
        rpc(OTHER, "access", "detail", { workspaceId }),
        /forbidden/,
      );
      const i = await invite();
      await assert.rejects(
        rpc(OTHER, "access", "accept_invitation", { invitationId: i.id }),
        /invalid_invitation/,
      );
      await assert.rejects(
        rpc(guest, "access", "accept_invitation", { invitationId: i.id }),
        /forbidden/,
      );
      assert.equal(
        (
          await rpc(member, "access", "accept_invitation", {
            invitationId: i.id,
          })
        ).permissions.prepare,
        true,
      );
      assert.equal(
        (
          await rpc(member, "access", "authorize", {
            workspaceId,
            permission: "prepare",
          })
        ).authorized,
        true,
      );
      for (const permission of ["animate", "results", "owner"])
        await assert.rejects(
          rpc(member, "access", "authorize", { workspaceId, permission }),
          /forbidden/,
        );
      await assert.rejects(
        rpc(member, "access", "invite", {
          workspaceId,
          id: crypto.randomUUID(),
          userId: OTHER,
          permissions: all,
        }),
        /forbidden/,
      );
      // A quiz invitation does not grant the global reviewed-tasks organizer role.
      assert.equal(
        (
          await db.query(
            "select active from joumble.organizers where user_id=$1",
            [member],
          )
        ).rows.length,
        0,
      );
      await rpc(HOST, "access", "set_member", {
        workspaceId,
        userId: member,
        permissions: all,
      });
      assert.equal(
        (
          await rpc(member, "access", "authorize", {
            workspaceId,
            permission: "animate",
          })
        ).authorized,
        true,
      );
      await rpc(HOST, "access", "revoke_member", {
        workspaceId,
        userId: member,
      });
      await assert.rejects(
        rpc(member, "access", "authorize", {
          workspaceId,
          permission: "prepare",
        }),
        /forbidden/,
      );
      await assert.rejects(
        rpc(member, "access", "accept_invitation", { invitationId: i.id }),
        /invalid_invitation|forbidden/,
      );
      const again = await invite();
      await rpc(HOST, "access", "revoke_invitation", {
        workspaceId,
        invitationId: again.id,
      });
      await assert.rejects(
        rpc(member, "access", "accept_invitation", { invitationId: again.id }),
        /invalid_invitation/,
      );
      const expired = await invite();
      await db.query(
        "update joumble.quiz_invitations set expires_at=clock_timestamp()-interval '1 second' where id=$1",
        [expired.id],
      );
      await assert.rejects(
        rpc(member, "access", "accept_invitation", {
          invitationId: expired.id,
        }),
        /invalid_invitation/,
      );
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.exec(
            provider === "neon"
              ? "set local role joumble_actor"
              : "set local role authenticated",
          );
          await tx.query("select * from joumble.quiz_members");
        }),
        /permission denied/,
      );
    } finally {
      await db.close();
    }
  }
});
test("quiz media validates actual PNG/JPEG files, mismatched MIME, executable/truncated/corrupt bytes and dimension bombs", async () => {
  assert.deepEqual(await validateMediaBytes(png, "image/png"), {
    mime: "image/png",
    width: 1,
    height: 1,
    byteLength: png.length,
    sha256: "4ff6ab670a58c14270e034e2090d9a432caa263a14e0a25785386b0c12f880b5",
  });
  const jpeg = await readFile(
    new URL("./fixtures/quiz-media/red.jpg", import.meta.url),
  );
  assert.equal((await validateMediaBytes(jpeg, "image/jpeg")).width, 1);
  for (const [bytes, mime] of [
    [png, "image/jpeg"],
    [new TextEncoder().encode('<svg onload="alert(1)"/>'), "image/png"],
    [png.subarray(0, png.length - 1), "image/png"],
    [jpeg.subarray(0, jpeg.length - 2), "image/jpeg"],
    [png, "image/svg+xml"],
  ] as const)
    await assert.rejects(validateMediaBytes(bytes, mime), /invalid_media/);
  const corrupt = Uint8Array.from(png);
  corrupt[45] ^= 1;
  await assert.rejects(
    validateMediaBytes(corrupt, "image/png"),
    /invalid_media/,
  );
  await assert.rejects(
    validateMediaBytes(new Uint8Array(5 * 1024 * 1024 + 1), "image/png"),
    /invalid_media/,
  );
  for (const value of [
    "https://example.com/x.png",
    "data:image/png;base64,AAAA",
    "AA=",
    123,
  ])
    assert.throws(() => decodeMediaBase64(value), /invalid_media/);
});
function snapshot(
  id: string,
  version = 1,
  correctionId = crypto.randomUUID(),
): QuizSnapshot {
  return {
    serverNow: new Date().toISOString(),
    role: "projection",
    session: {
      id: crypto.randomUUID(),
      code: "abcd1234",
      title: "Quiz",
      mode: "synchronized-quiz",
      version: 1,
      phase: "question",
      phaseRevision: 1,
      revision: 1,
      contentRevision: 1,
      roundIndex: 0,
      currentQuestionId: "q1",
      archivedAt: null,
      questionCount: 2,
      deadline: null,
      paused: false,
      pauseReason: null,
      remainingMs: null,
      driverId: HOST,
      driverEpoch: 1,
      capacity: 10,
      admissionOpen: true,
      interrupted: false,
      effectiveTiming: null,
      hold: false,
    },
    question: {
      id: "q1",
      text: "Question",
      media: [{ id, version, alt: "Rouge" }],
      choices: [],
    },
    correction: {
      correctChoiceId: "c1",
      explanation: "Secret",
      explanationMedia: [{ id: correctionId, version: 1, alt: "Corrigé" }],
      choices: [],
      cancelled: false,
    },
    responseCount: 0,
    participantCount: 1,
    leaderboard: [],
  };
}
test("quiz media: real HTTP import, immutable versions, privacy and phase allowlist", async () => {
  const { db, member, guest, rpc, workspaceId, invite } = await setup();
  try {
    const i = await invite();
    await rpc(member, "access", "accept_invitation", { invitationId: i.id });
    let current: QuizSnapshot | null = null;
    let reads = 0;
    const app = createQuizAccessMediaRoutes({
      call: (name, args, token) =>
        rpc(
          token,
          name === "joumble_quiz_access" ? "access" : "media",
          args.p_action,
          args.p_payload,
        ),
      getSnapshot: async (_key, token, projection) => {
        if (!projection && token !== guest) throw new Error("forbidden");
        if (!current) throw new Error("not_found");
        return current;
      },
      readMedia: async ({ id, version }) => {
        reads++;
        return (
          await db.query<{ value: any }>(
            "select joumble.quiz_read_media($1,$2) as value",
            [id, version],
          )
        ).rows[0].value;
      },
    });
    async function upload(
      bytes: Uint8Array,
      id?: string,
      importId = crypto.randomUUID(),
      token = member,
    ) {
      return app.request("/media/import", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": importId,
        },
        body: JSON.stringify({
          workspaceId,
          id,
          name: "image.png",
          mime: "image/png",
          base64: Buffer.from(bytes).toString("base64"),
        }),
      });
    }
    const importId = crypto.randomUUID(),
      first = await upload(png, undefined, importId);
    assert.equal(first.status, 200, await first.clone().text());
    const v1 = (await first.json()) as QuizMedia;
    assert.equal(v1.version, 1);
    assert.deepEqual(await (await upload(png, undefined, importId)).json(), v1);
    assert.equal((await upload(blue, undefined, importId)).status, 409);
    const v2 = (await (await upload(blue, v1.id)).json()) as QuizMedia;
    assert.equal(v2.id, v1.id);
    assert.equal(v2.version, 2);
    assert.notEqual(v1.sha256, v2.sha256);
    const privateRead = await app.request(`/media/${v1.id}/1`, {
      headers: { Authorization: `Bearer ${member}` },
    });
    assert.equal(privateRead.status, 200);
    assert.deepEqual(Buffer.from(await privateRead.arrayBuffer()), png);
    // A version is immutable: kept by the browser only, never by a shared cache.
    assert.equal(
      privateRead.headers.get("Cache-Control"),
      "private, max-age=31536000, immutable",
    );
    assert.equal(privateRead.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal((await app.request(`/media/${v1.id}/1`)).status, 401);
    assert.equal(
      (
        await app.request(`/media/${v1.id}/1`, {
          headers: { Authorization: `Bearer ${OTHER}` },
        })
      ).status,
      403,
    );
    current = snapshot(v1.id);
    const url = (version: number) =>
      `/media/${v1.id}/${version}?sessionKey=abcd1234&audience=projection`;
    assert.equal((await app.request(url(1))).status, 200);
    assert.equal((await app.request(url(2))).status, 404); // New draft version cannot replace opened-game version.
    const correctionId = current.correction!.explanationMedia[0].id;
    assert.equal(
      (
        await app.request(
          `/media/${correctionId}/1?sessionKey=abcd1234&audience=projection`,
        )
      ).status,
      404,
    );
    const count = reads;
    current.session.phase = "lobby";
    assert.equal((await app.request(url(1))).status, 404);
    assert.equal(reads, count);
    current.session.phase = "reveal";
    assert.equal(
      visibleQuizMedia(current, { id: correctionId, version: 1 }),
      true,
    );
    current.correction!.cancelled = true;
    assert.equal(
      visibleQuizMedia(current, { id: correctionId, version: 1 }),
      false,
    );
    current.correction!.cancelled = false;
    current.session.phase = "intermission";
    assert.equal(
      visibleQuizMedia(current, { id: correctionId, version: 1 }),
      false,
    );
    await rpc(HOST, "access", "revoke_member", { workspaceId, userId: member });
    assert.equal((await upload(png)).status, 403);
    assert.equal(
      (
        await app.request(`/media/${v1.id}/1`, {
          headers: { Authorization: `Bearer ${member}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (await upload(png, undefined, crypto.randomUUID(), guest)).status,
      403,
    );
    assert.equal(
      (await upload(new Uint8Array([60, 115, 118, 103, 62]))).status,
      403,
    ); // revoked before parse
    assert.equal(
      (
        await app.request("/workspaces", {
          headers: { Authorization: `Bearer ${HOST}` },
        })
      ).status,
      200,
    );
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.exec("set local role authenticated");
        await tx.query("select joumble.quiz_read_media($1,1)", [v1.id]);
      }),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
test("quiz hooks use the real transaction, validate private versions and deny revoked rights", async () => {
  const { db, member, workspaceId, rpc, invite } = await setup();
  try {
    const i = await invite();
    await rpc(member, "access", "accept_invitation", { invitationId: i.id });
    const content: QuizContent = {
      mode: "synchronized-quiz",
      version: 1,
      title: "Quiz",
      description: "",
      settings: defaultQuizSettings,
      questions: [],
    };
    await db.transaction(async (sql) => {
      const tx = { state: emptyQuizState(), now: Date.now(), sql };
      await authorizeQuizAccess(
        tx,
        { id: member, kind: "organizer" },
        workspaceId,
        "prepare",
      );
      await validateQuizMedia(
        tx,
        { id: member, kind: "organizer" },
        workspaceId,
        content,
      );
      await assert.rejects(
        authorizeQuizAccess(
          tx,
          { id: member, kind: "participant" },
          workspaceId,
          "prepare",
        ),
        /forbidden/,
      );
    });
    const missing = crypto.randomUUID();
    content.questions = [
      {
        id: "q",
        internalTitle: "",
        text: "?",
        media: [{ id: missing, version: 1, alt: "" }],
        explanationMedia: [],
        explanation: "",
        choices: [],
        correctChoiceId: null,
        timing: {},
      },
    ];
    await assert.rejects(
      db.transaction((sql) =>
        validateQuizMedia(
          { state: emptyQuizState(), now: Date.now(), sql },
          { id: member, kind: "organizer" },
          workspaceId,
          content,
        ),
      ),
      /invalid_media/,
    );
    await rpc(HOST, "access", "revoke_member", { workspaceId, userId: member });
    await assert.rejects(
      db.transaction((sql) =>
        authorizeQuizAccess(
          { state: emptyQuizState(), now: Date.now(), sql },
          { id: member, kind: "organizer" },
          workspaceId,
          "prepare",
        ),
      ),
      /forbidden/,
    );
  } finally {
    await db.close();
  }
});

test("quiz rights retries cannot reinstate stale grants; accepted invitation retries reflect current rights", async () => {
  const { db, member, rpc, workspaceId, invite } = await setup();
  try {
    const i = await invite();
    const accept = { invitationId: i.id, requestId: crypto.randomUUID() };
    await rpc(member, "access", "accept_invitation", accept);
    const stale = {
      workspaceId,
      userId: member,
      permissions: all,
      requestId: crypto.randomUUID(),
    };
    await rpc(HOST, "access", "set_member", stale);
    await rpc(HOST, "access", "set_member", {
      workspaceId,
      userId: member,
      permissions,
      requestId: crypto.randomUUID(),
    });
    await rpc(HOST, "access", "set_member", stale);
    await assert.rejects(
      rpc(member, "access", "authorize", {
        workspaceId,
        permission: "animate",
      }),
      /forbidden/,
    );
    assert.equal(
      (await rpc(member, "access", "accept_invitation", accept)).permissions
        .animate,
      false,
    );
    await assert.rejects(
      rpc(HOST, "access", "set_member", { ...stale, permissions }),
      /conflict_request/,
    );
    await assert.rejects(
      rpc(member, "access", "authorize", { workspaceId }),
      /forbidden/,
    );
  } finally {
    await db.close();
  }
});

test("quiz media quota counts private bytes including every retained version", async () => {
  const { db, rpc, workspaceId } = await setup();
  try {
    const id = crypto.randomUUID();
    await db.query(
      "insert into joumble.quiz_media_assets(id,workspace_id) values($1,$2)",
      [id, workspaceId],
    );
    // Trusted synthetic fixture occupies all but ten bytes of the 50MiB quota.
    await db.query(
      `insert into joumble.quiz_media_versions(media_id,version,name,mime,bytes,width,height,sha256,imported_by,import_id)
   select $1,n,'quota.png','image/png',decode(repeat('00',case when n=10 then 5242870 else 5242880 end),'hex'),1,1,repeat('0',64),$2,gen_random_uuid() from generate_series(1,10) n`,
      [id, HOST],
    );
    const metadata = await validateMediaBytes(png, "image/png");
    await assert.rejects(
      rpc(HOST, "media", "import", {
        workspaceId,
        id,
        importId: crypto.randomUUID(),
        name: "image.png",
        base64: png.toString("base64"),
        ...metadata,
      }),
      /media_quota_exceeded/,
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::integer n from joumble.quiz_media_versions where media_id=$1",
          [id],
        )
      ).rows[0].n,
      10,
    );
  } finally {
    await db.close();
  }
});

test("real engine integration: independent animation, conductor relay/epoch/revocation, exclusion versus reentry, private media freeze", async () => {
  const { db, rpc, workspaceId, member, guest, invite } = await setup();
  try {
    await db.exec(
      await readFile(
        new URL(
          "../database/migrations/20261030_quiz_core.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const service = new QuizService(postgresQuizStore(db), quizAccessHooks);
    const host = { id: HOST, kind: "organizer" } as const,
      animator = { id: member, kind: "organizer" } as const,
      player = { id: guest, kind: "participant" } as const;
    const i = await invite(member, {
      prepare: false,
      animate: true,
      results: false,
    });
    await rpc(member, "access", "accept_invitation", { invitationId: i.id });
    async function upload(bytes: Uint8Array, id: string = crypto.randomUUID()) {
      return rpc(HOST, "media", "import", {
        workspaceId,
        id,
        importId: crypto.randomUUID(),
        name: "image.png",
        base64: Buffer.from(bytes).toString("base64"),
        ...(await validateMediaBytes(bytes, "image/png")),
      }) as Promise<QuizMedia>;
    }
    const image = await upload(png),
      correction = await upload(blue);
    const content: QuizContent = {
      mode: "synchronized-quiz",
      version: 1,
      title: "Intégration",
      description: "",
      settings: { ...defaultQuizSettings, countdownSeconds: 0 },
      questions: [
        {
          id: "q1",
          internalTitle: "",
          text: "Quelle couleur ?",
          media: [{ id: image.id, version: 1, alt: "Rouge" }],
          choices: [
            {
              id: "a",
              text: "Rouge",
              media: [],
              explanation: "Oui",
              explanationMedia: [],
            },
            {
              id: "b",
              text: "Bleu",
              media: [],
              explanation: "Non",
              explanationMedia: [],
            },
          ],
          correctChoiceId: "a",
          explanation: "Le corrigé",
          explanationMedia: [{ id: correction.id, version: 1, alt: "Corrigé" }],
          timing: {},
        },
      ],
    };
    const activity = await service.command(
      host,
      "save_activity",
      { workspaceId, content },
      crypto.randomUUID(),
    );
    const created = await service.command(
      host,
      "create_session",
      { activityId: activity.activityId },
      crypto.randomUUID(),
    );
    const key = created.sessionId!;
    const expect = (s: QuizSnapshot) => ({
      sessionId: key,
      phaseRevision: s.session.phaseRevision,
      driverEpoch: s.session.driverEpoch,
      questionId: s.session.currentQuestionId,
    });
    let s = await service.snapshot(key, host);
    // Animator has no preparation access, but can take the conductor role and open a validated draft.
    const prior = expect(s);
    const claimed = await service.command(
      animator,
      "claim_driver",
      prior,
      crypto.randomUUID(),
    );
    s = claimed.snapshot!;
    assert.equal(s.session.driverId, member);
    assert.equal(s.session.driverEpoch, prior.driverEpoch + 1);
    await assert.rejects(
      service.command(host, "open", prior, crypto.randomUUID()),
      /conflict_driver/,
    );
    const opened = await service.command(
      animator,
      "open",
      expect(s),
      crypto.randomUUID(),
    );
    s = opened.snapshot!;
    assert.equal(s.session.phase, "lobby");
    await assert.rejects(
      service.activity(animator, activity.activityId!),
      /forbidden/,
    );
    const listed = await service.listing(animator);
    assert.equal(listed.activities.length, 0);
    assert.equal(listed.sessions.length, 1);
    const joined = await service.command(
      player,
      "join",
      { code: s.session.code, name: "Test" },
      crypto.randomUUID(),
    );
    const reentry = await service.command(
      player,
      "join",
      { code: s.session.code, name: "Ignored" },
      crypto.randomUUID(),
    );
    assert.equal(reentry.participantId, joined.participantId);
    const projection = await service.command(
      animator,
      "claim_projection",
      expect(s),
      crypto.randomUUID(),
    );
    await service.presence(key, projection.projectionToken);
    s = (
      await service.command(
        animator,
        "start",
        expect(projection.snapshot!),
        crypto.randomUUID(),
      )
    ).snapshot!;
    await service.tick();
    s = await service.snapshot(key, animator);
    assert.equal(s.session.phase, "question");
    assert.equal(s.correction, null);
    const revised = await upload(blue, image.id);
    assert.equal(revised.version, 2);
    let publicView = await service.snapshot(key, null, true);
    assert.equal(
      visibleQuizMedia(publicView, { id: image.id, version: 1 }),
      true,
    );
    assert.equal(
      visibleQuizMedia(publicView, { id: image.id, version: 2 }),
      false,
    );
    assert.equal(
      visibleQuizMedia(publicView, { id: correction.id, version: 1 }),
      false,
    );
    s = (
      await service.command(
        animator,
        "close_question",
        expect(s),
        crypto.randomUUID(),
      )
    ).snapshot!;
    publicView = await service.snapshot(key, null, true);
    assert.equal(
      visibleQuizMedia(publicView, { id: correction.id, version: 1 }),
      true,
    );
    s = (
      await service.command(
        animator,
        "exclude",
        { ...expect(s), participantId: joined.participantId },
        crypto.randomUUID(),
      )
    ).snapshot!;
    await assert.rejects(
      service.command(
        player,
        "join",
        { code: s.session.code, name: "Test" },
        crypto.randomUUID(),
      ),
      /forbidden/,
    );
    await assert.rejects(service.snapshot(key, player), /forbidden/);
    const requestId = crypto.randomUUID(),
      oldCommand = expect(s);
    await service.command(animator, "heartbeat", oldCommand, requestId);
    await rpc(HOST, "access", "revoke_member", { workspaceId, userId: member });
    await assert.rejects(
      service.command(animator, "heartbeat", oldCommand, requestId),
      /forbidden/,
    );
    await assert.rejects(
      service.command(animator, "next", oldCommand, crypto.randomUUID()),
      /forbidden/,
    );
    await assert.rejects(service.snapshot(key, animator), /forbidden/);
    s = await service.snapshot(key, host);
    const recovered = await service.command(
      host,
      "claim_driver",
      expect(s),
      crypto.randomUUID(),
    );
    assert.equal(recovered.snapshot!.session.driverId, HOST);
  } finally {
    await db.close();
  }
});

test("integrated API permits a real media body above legacy 200k while preserving origin and ordinary route limits", async () => {
  const { db, rpc, workspaceId } = await setup();
  try {
    const large = await readFile(
      new URL("./fixtures/quiz-media/large.png", import.meta.url),
    );
    assert.ok(large.length > 200000);
    const api = createApi({
      config: { configured: true, mode: "local" },
      verify: async (token) => token === HOST,
      call: async () => {
        throw new Error("invalid_action");
      },
      quizAccessMedia: {
        call: (name, args, token) =>
          rpc(
            token,
            name === "joumble_quiz_access" ? "access" : "media",
            args.p_action,
            args.p_payload,
          ),
        getSnapshot: async () => {
          throw new Error("not_found");
        },
        readMedia: async ({ id, version }) =>
          (
            await db.query<{ value: any }>(
              "select joumble.quiz_read_media($1,$2) as value",
              [id, version],
            )
          ).rows[0].value,
      },
    });
    const body = JSON.stringify({
      workspaceId,
      name: "large.png",
      mime: "image/png",
      base64: large.toString("base64"),
    });
    const headers = {
      Authorization: `Bearer ${HOST}`,
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    };
    const imported = await api.request("/api/v1/quiz/media/import", {
      method: "POST",
      headers,
      body,
    });
    assert.equal(imported.status, 200, await imported.clone().text());
    const media = (await imported.json()) as QuizMedia;
    assert.equal(media.byteLength, large.length);
    const downloaded = await api.request(
      `/api/v1/quiz/media/${media.id}/${media.version}`,
      { headers },
    );
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), large);
    const denied = await api.request("/api/v1/quiz/media/import", {
      method: "POST",
      headers: { ...headers, Origin: "https://external.invalid" },
      body,
    });
    assert.equal(denied.status, 403);
    const ordinary = await api.request("/api/v1/quiz/workspaces", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "a".repeat(210000) }),
    });
    assert.equal(ordinary.status, 400);
  } finally {
    await db.close();
  }
});

test("contain/cover survives HTTP activity/session saves and database reload without creating a media version", async () => {
  const initial = await setup();
  let db = initial.db;
  const { workspaceId, rpc } = initial;
  try {
    const image = (await rpc(HOST, "media", "import", {
      workspaceId,
      id: crypto.randomUUID(),
      importId: crypto.randomUUID(),
      name: "fit-check.png",
      base64: png.toString("base64"),
      ...(await validateMediaBytes(png, "image/png")),
    })) as QuizMedia;
    const bytesBefore = (
      await db.query<{ value: unknown }>(
        "select joumble.quiz_read_media($1,1) as value",
        [image.id],
      )
    ).rows[0].value;
    const mediaVersions = async () =>
      (
        await db.query<{ version: number; sha256: string; base64: string }>(
          "select version,sha256,replace(encode(bytes,'base64'),E'\\n','') as base64 from joumble.quiz_media_versions where media_id=$1 order by version",
          [image.id],
        )
      ).rows;
    const versionsBefore = await mediaVersions();
    const host = { id: HOST, kind: "organizer" } as const;
    const mount = () =>
      createApi({
        config: { configured: true, mode: "local" },
        verify: async (token) => token === HOST,
        call: async () => {
          throw new Error("invalid_action");
        },
        quiz: {
          service: new QuizService(postgresQuizStore(db), quizAccessHooks),
          resolve: async (token) => (token === HOST ? host : null),
        },
      });
    let api = mount();
    async function get<T>(path: string): Promise<T> {
      const response = await api.request("/api/v1/quiz" + path, {
        headers: { Authorization: `Bearer ${HOST}` },
      });
      assert.equal(response.status, 200, await response.clone().text());
      return response.json() as Promise<T>;
    }
    async function command(action: string, payload: object) {
      const response = await api.request("/api/v1/quiz/commands/" + action, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${HOST}`,
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify(payload),
      });
      assert.equal(response.status, 200, await response.clone().text());
      return response.json() as Promise<QuizCommandResult>;
    }
    const reference = (fit?: "contain" | "cover") => ({
      id: image.id,
      version: 1,
      alt: "Même image, cadrage propre à chaque référence",
      ...(fit ? { fit } : {}),
    });
    const content: QuizContent = {
      mode: "synchronized-quiz",
      version: 1,
      title: "Persistance du cadrage",
      description: "Fixture synthétique",
      settings: { ...defaultQuizSettings },
      questions: [
        {
          id: "q-fit",
          internalTitle: "",
          text: "Question avec image",
          media: [reference("contain")],
          choices: [
            {
              id: "a",
              text: "A",
              media: [reference("cover")],
              explanation: "A",
              explanationMedia: [reference("contain")],
            },
            {
              id: "b",
              text: "B",
              media: [reference()],
              explanation: "B",
              explanationMedia: [reference("cover")],
            },
          ],
          correctChoiceId: "a",
          explanation: "Référence historique sans fit",
          explanationMedia: [reference()],
          timing: {},
        },
      ],
    };
    const check = (
      saved: Pick<QuizContent, "questions">,
      questionFit: "contain" | "cover",
      choiceFit: "contain" | "cover",
    ) => {
      const q = saved.questions[0];
      assert.equal(q.media[0].fit, questionFit);
      assert.equal(q.choices[0].media[0].fit, choiceFit);
      assert.equal(q.choices[0].explanationMedia[0].fit, "contain");
      assert.equal(q.choices[1].explanationMedia[0].fit, "cover");
      assert.equal(q.choices[1].media[0].fit, undefined);
      assert.equal(q.explanationMedia[0].fit, undefined);
      for (const ref of [
        ...q.media,
        ...q.explanationMedia,
        ...q.choices.flatMap((choice) => [
          ...choice.media,
          ...choice.explanationMedia,
        ]),
      ]) {
        assert.equal(ref.id, image.id);
        assert.equal(ref.version, 1);
      }
    };
    const activity = await command("save_activity", { workspaceId, content });
    const first = await get<QuizActivity>("/activities/" + activity.activityId);
    check(first.content, "contain", "cover");
    const edited = structuredClone(first.content);
    edited.questions[0].media[0].fit = "cover";
    edited.questions[0].choices[0].media[0].fit = "contain";
    await command("save_activity", {
      id: first.id,
      workspaceId,
      expectedRevision: first.revision,
      content: edited,
    });
    const updated = await get<QuizActivity>("/activities/" + first.id);
    check(updated.content, "cover", "contain");
    assert.equal(updated.revision, first.revision + 1);
    const created = await command("create_session", { activityId: first.id });
    const sessionPath = `/sessions/${created.sessionId}/content`;
    const preparation = await get<{ content: QuizContent; revision: number }>(
      sessionPath,
    );
    check(preparation.content, "cover", "contain");
    const sessionContent = structuredClone(preparation.content);
    sessionContent.questions[0].media[0].fit = "contain";
    sessionContent.questions[0].choices[0].media[0].fit = "cover";
    await command("save_session", {
      sessionId: created.sessionId,
      expectedRevision: preparation.revision,
      content: sessionContent,
    });
    check(
      (await get<{ content: QuizContent }>(sessionPath)).content,
      "contain",
      "cover",
    );
    assert.deepEqual(await mediaVersions(), versionsBefore);

    // Serialize the actual database, close it, restore it into a NEW database
    // and remount the API/service. No retained JS content can satisfy this read.
    const archive = await db.dumpDataDir();
    await db.close();
    db = new PGlite({ loadDataDir: archive });
    await db.waitReady;
    api = mount();
    check(
      (await get<QuizActivity>("/activities/" + first.id)).content,
      "cover",
      "contain",
    );
    const reloaded = await get<{
      content: QuizContent;
      revision: number;
    }>(sessionPath);
    check(reloaded.content, "contain", "cover");
    assert.equal(reloaded.revision, preparation.revision + 1);
    assert.deepEqual(await mediaVersions(), versionsBefore);
    assert.equal((await mediaVersions()).length, 1);
    assert.deepEqual(
      (
        await db.query<{ value: unknown }>(
          "select joumble.quiz_read_media($1,1) as value",
          [image.id],
        )
      ).rows[0].value,
      bytesBefore,
    );
  } finally {
    await db.close();
  }
});
