import { test } from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../worker/api.ts";
import { isPublishableKey } from "../worker/index.ts";
import { database, rpc, HOST, OTHER } from "./db/database.ts";

test("HTTP API: unauthenticated access, body limits, origins, ownership and idempotency", async () => {
  const unconfigured = createApi({
    config: { configured: false, mode: "supabase" },
    verify: async () => {
      throw new Error("must not verify");
    },
    call: async () => {
      throw new Error("must not call");
    },
  });
  assert.equal((await unconfigured.request("/api/v1/health")).status, 200);
  assert.equal((await unconfigured.request("/api/v1/activities")).status, 503);
  const db = await database();
  try {
    const tokens: Record<string, string> = { owner: HOST, other: OTHER };
    const api = createApi({
      config: { configured: true, mode: "local" },
      verify: async (t) => Boolean(tokens[t]),
      call: (name, args, token) =>
        rpc(db, token ? tokens[token] : null, name, args),
    });
    const send = (
      action: string,
      payload: unknown,
      token = "owner",
      id = crypto.randomUUID(),
      origin = "https://example.test",
    ) =>
      api.request("https://example.test/api/v1/commands/" + action, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
          "Idempotency-Key": id,
          Origin: origin,
        },
        body: JSON.stringify(payload),
      });
    assert.equal((await api.request("/api/v1/activities")).status, 401);
    assert.equal((await send("save_activity", {}, "unknown")).status, 401);
    assert.equal(
      (
        await send(
          "save_activity",
          {},
          "owner",
          crypto.randomUUID(),
          "https://malicious.test",
        )
      ).status,
      403,
    );
    assert.equal(
      (await send("save_activity", { title: "x".repeat(200001) })).status,
      400,
    );
    assert.equal(
      (await send("save_activity", { title: "Invalid", config: {} })).status,
      400,
    );
    const payload = {
      title: "HTTP activity",
      config: {
        mode: "reviewed-tasks",
        version: 1,
        durationMinutes: 30,
        capacity: 10,
        speedBonus: false,
        tasks: [
          {
            id: crypto.randomUUID(),
            title: "Work",
            description: "",
            points: 10,
          },
        ],
      },
    };
    const id = crypto.randomUUID();
    const first = await send("save_activity", payload, "owner", id);
    assert.equal(first.status, 200);
    const value = await first.json();
    assert.deepEqual(
      await (await send("save_activity", payload, "owner", id)).json(),
      value,
    );
    assert.equal(
      (
        await send(
          "save_activity",
          { ...payload, title: "Changed" },
          "owner",
          id,
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await send(
          "save_activity",
          { ...payload, id: (value as { activityId: string }).activityId },
          "other",
        )
      ).status,
      403,
    );
    const list = await api.request("/api/v1/activities", {
      headers: { Authorization: "Bearer other" },
    });
    assert.deepEqual(
      ((await list.json()) as { activities: unknown[] }).activities,
      [],
    );
    assert.equal(list.headers.get("Cache-Control"), "no-store");
  } finally {
    await db.close();
  }
});

test("Worker public configuration rejects secret keys and legacy service-role JWTs", () => {
  assert.equal(isPublishableKey("sb_secret_not_public"), false);
  const token = (role: string) =>
    "header." +
    Buffer.from(JSON.stringify({ role })).toString("base64url") +
    ".signature";
  assert.equal(isPublishableKey(token("service_role")), false);
  assert.equal(isPublishableKey(token("anon")), true);
  assert.equal(isPublishableKey("sb_publishable_example"), true);
});

test("Realtime channel authorization separates public screen, organizer and participant", async () => {
  const db = await database();
  try {
    const actor = crypto.randomUUID();
    await db.query("insert into auth.users values($1)", [actor]);
    const call = async (user: string | null, topic: string) =>
      rpc(db, user, "joumble_projection", { p_key: topic });
    const { command, config, asUser } = await import("./db/database.ts");
    const activity = await command(db, HOST, "save_activity", {
      title: "Topics",
      config: config(),
    });
    const session = await command(db, HOST, "create_session", {
      activityId: activity.activityId,
    });
    const listen = (user: string | null, topic: string) =>
      asUser(
        db,
        user,
        async (tx) =>
          (
            await tx.query<{ ok: boolean }>(
              "select joumble.can_listen($1) as ok",
              [topic],
            )
          ).rows[0].ok,
      );
    assert.equal(
      await listen(null, "joumble:screen:" + session.sessionId),
      false,
    );
    await command(db, HOST, "open", { sessionId: session.sessionId });
    assert.equal(
      await listen(null, "joumble:screen:" + session.sessionId),
      true,
    );
    assert.equal(
      await listen(OTHER, "joumble:organizer:" + session.sessionId),
      false,
    );
    assert.equal(
      await listen(HOST, "joumble:organizer:" + session.sessionId),
      true,
    );
    const view = (await call(null, session.sessionId)) as {
      session: { code: string };
    };
    const participant = await command(db, actor, "join", {
      code: view.session.code,
      name: "Player",
    });
    assert.equal(
      await listen(actor, "joumble:participant:" + participant.participantId),
      true,
    );
    assert.equal(
      await listen(OTHER, "joumble:participant:" + participant.participantId),
      false,
    );
  } finally {
    await db.close();
  }
});
