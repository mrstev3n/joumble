import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { neonMigration } from "../scripts/generate-neon-migration.ts";
import {
  digest,
  issueGuest,
  verifyGuest,
  organizerIdentity,
} from "../worker/identity.ts";
import { createNeonBackend } from "../worker/neon.ts";
import { createApi } from "../worker/api.ts";
import { database, registerUsers, rpc, asUser } from "./db/database.ts";

test("Neon generated migration stays aligned with the shared business source", async () => {
  assert.equal(
    await neonMigration(),
    await readFile(
      new URL("../database/migrations/20261029_neon.sql", import.meta.url),
      "utf8",
    ),
  );
});
test("Participant signature rejects tampering, expiry, another environment and organizer escalation", async () => {
  const secret = "a".repeat(43),
    now = Date.now();
  const token = await issueGuest(secret, "staging", now);
  const actor = await verifyGuest(token, secret, "staging", now);
  assert.equal(actor?.kind, "participant");
  assert.ok(actor?.id);
  assert.equal(await verifyGuest(token, secret, "production", now), null);
  assert.equal(await verifyGuest(token, "b".repeat(43), "staging", now), null);
  assert.equal(
    await verifyGuest(token, secret, "staging", now + 7 * 86400000),
    null,
  );
  const parts = token.split(".");
  const body = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  body.kind = "organizer";
  body.sub = crypto.randomUUID();
  parts[1] = Buffer.from(JSON.stringify(body)).toString("base64url");
  assert.equal(
    await verifyGuest(parts.join("."), secret, "staging", now),
    null,
  );
  await assert.rejects(issueGuest("short", "staging"), /service_unavailable/);
});
test("Neon fails closed without server secrets; public configuration never contains them", async () => {
  const backend = createNeonBackend(
    {
      NEON_DATABASE_URL: "postgresql://private.invalid",
      GUEST_SIGNING_SECRET: "a".repeat(43),
      NEON_REALTIME_SECRET: "secret",
    },
    true,
  );
  assert.equal(backend.config.configured, false);
  const data = JSON.stringify(backend.config);
  assert.ok(!data.includes("postgresql"));
  assert.ok(!data.includes("secret"));
  assert.ok(!data.includes("aaaa"));
  assert.equal(
    (await createApi(backend).request("/api/v1/activities")).status,
    503,
  );
});
test("Neon invitation: expiry, identity kind, one claimant, idempotency and SQL access isolation", async () => {
  const db = await database(undefined, "neon");
  try {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID(),
      guest = crypto.randomUUID();
    await registerUsers(db, [a, b], "organizer");
    await registerUsers(db, [guest]);
    const hash = await digest("invitation-test"),
      expired = await digest("expired");
    await db.query(
      "insert into joumble.invitations(token_digest,expires_at) values($1,clock_timestamp()+interval '1 day'),($2,clock_timestamp()-interval '1 second')",
      [hash, expired],
    );
    const claim = (
      user: string,
      tokenDigest = hash,
      id = crypto.randomUUID(),
    ) =>
      rpc(db, user, "joumble_claim_invitation", {
        p_digest: tokenDigest,
        p_request_id: id,
      });
    await assert.rejects(claim(guest), /forbidden/);
    await assert.rejects(claim(a, expired), /invalid_invitation/);
    const id = crypto.randomUUID();
    assert.deepEqual(await claim(a, hash, id), { organizer: true });
    assert.deepEqual(await claim(a, hash, id), { organizer: true });
    await assert.rejects(claim(a, expired, id), /conflict_request/);
    await assert.rejects(claim(b), /invalid_invitation/);
    assert.deepEqual(await rpc(db, b, "joumble_profile"), {
      organizer: false,
      admin: false,
      suspended: false,
      deleted: false,
      eraseAt: null,
      request: null,
      pendingRequests: 0,
    });
    await db.query(
      "update joumble.organizers set active=false where user_id=$1",
      [a],
    );
    await assert.rejects(claim(a), /invalid_invitation/);
    await assert.rejects(
      asUser(db, guest, (tx) => tx.exec("select * from joumble.invitations")),
      /permission denied/,
    );
    await assert.rejects(
      asUser(db, guest, (tx) =>
        tx.exec(
          "insert into joumble.organizers(user_id) values(gen_random_uuid())",
        ),
      ),
      /permission denied/,
    );
    await assert.rejects(
      asUser(db, null, (tx) =>
        tx.query("select public.joumble_claim_invitation($1,$2)", [
          hash,
          crypto.randomUUID(),
        ]),
      ),
      /permission denied/,
    );
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.exec("set local role joumble_runtime");
        await tx.exec("select * from joumble.participants");
      }),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select joumble.register_identity($1,'organizer')", [guest]),
      /forbidden/,
    );
  } finally {
    await db.close();
  }
});
test("Live capabilities require identity except the explicit projection route", async () => {
  const calls: unknown[] = [];
  const api = createApi({
    config: { configured: true, mode: "neon" },
    verify: async (t) => t === "valid",
    call: async () => null,
    guest: async (body) => {
      calls.push(body);
      return { token: "technical" };
    },
    live: async (kind, key, token) => {
      calls.push([kind, key, token]);
      return { capability: "sealed" };
    },
  });
  const post = (path: string, auth?: string) =>
    api.request("/api/v1" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: "Bearer " + auth } : {}),
      },
      body: "{}",
    });
  assert.equal((await post("/guest")).status, 200);
  assert.equal((await post("/live/organizer/key")).status, 401);
  assert.equal((await post("/live/participant/key", "invalid")).status, 401);
  const publicResult = await post("/live/screen/key", "unverified");
  assert.equal(publicResult.status, 200);
  assert.equal(publicResult.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(calls[1], ["screen", "key", null]);
  assert.equal((await post("/live/organizer/key", "valid")).status, 200);
});

test("Organizer identity requires a verified existing account and rejects the compromised legacy account", async () => {
  const hash = await digest("blocked@example.test");
  const blockedId = crypto.randomUUID();
  const user = {
    id: crypto.randomUUID(),
    email: "safe@example.test",
    email_confirmed_at: new Date().toISOString(),
  };
  assert.equal(
    (await organizerIdentity(user, hash, blockedId))?.kind,
    "organizer",
  );
  assert.equal(
    await organizerIdentity({ ...user, is_anonymous: true }, hash, blockedId),
    null,
  );
  assert.equal(
    await organizerIdentity(
      { ...user, email_confirmed_at: undefined },
      hash,
      blockedId,
    ),
    null,
  );
  assert.equal(
    await organizerIdentity(
      { ...user, id: "client-supplied" },
      hash,
      blockedId,
    ),
    null,
  );
  await assert.rejects(
    organizerIdentity(
      { ...user, email: " Blocked@Example.Test " },
      hash,
      blockedId,
    ),
    /forbidden_account_security/,
  );
});
