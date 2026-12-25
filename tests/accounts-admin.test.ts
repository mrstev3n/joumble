import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  asUser,
  database,
  HOST,
  OTHER,
  registerUsers,
  rpc,
} from "./db/database.ts";

type Profile = {
  organizer: boolean;
  admin: boolean;
  suspended: boolean;
  pendingRequests: number;
  request: null | { status: string; reason: string; name: string };
};
type Overview = {
  requests: Array<Record<string, unknown>>;
  accounts: Array<Record<string, unknown>>;
};

test("accounts migration: the Supabase file is the Neon file behind the identity adapter", async () => {
  const neon = await readFile(
    new URL(
      "../database/migrations/20261203_accounts_admin.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const supabase = await readFile(
    new URL(
      "../supabase/migrations/20261203120000_joumble_accounts_admin.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.equal(
    neon
      .replace(
        "select exists(select 1 from joumble.identities where id=p_id and kind='organizer')",
        "select exists(select 1 from auth.users where id=p_id)",
      )
      .replaceAll("joumble.identities(id)", "auth.users(id)")
      .replaceAll("joumble.actor_id()", "auth.uid()")
      .replace(/\bjoumble_guest\b/g, "anon")
      .replace(/\bjoumble_actor\b/g, "authenticated")
      .replace(/\bjoumble_runtime\b/g, "service_role")
      .replace(
        "Apply after 20261203_participant_avatar.sql.",
        "Apply after 20261203090000_joumble_participant_avatar.sql.",
      ),
    supabase,
  );
});

for (const provider of ["neon", "supabase"] as const) {
  test(`${provider}: an account asks for organizer access and only an administrator grants it`, async () => {
    const db = await database(undefined, provider);
    try {
      const applicant = crypto.randomUUID();
      await registerUsers(db, [applicant], "organizer");
      const note = (id: string, email: string) =>
        db.query("select joumble.note_organizer_contact($1,$2)", [id, email]);
      await note(applicant, " Ada@Example.org ");
      await note(HOST, "host@example.org");
      const profile = (user: string) =>
        rpc(db, user, "joumble_profile") as Promise<Profile>;
      const ask = (user: string, payload: unknown) =>
        rpc(db, user, "joumble_account_request", {
          p_payload: payload,
        }) as Promise<{ created: boolean; request: { status: string } }>;
      const admin = (user: string, action: string, payload: unknown = {}) =>
        rpc(db, user, "joumble_admin", {
          p_action: action,
          p_payload: payload,
        }) as Promise<Record<string, unknown>>;

      assert.deepEqual(await profile(applicant), {
        organizer: false,
        admin: false,
        suspended: false,
        deleted: false,
        eraseAt: null,
        request: null,
        pendingRequests: 0,
      });
      await assert.rejects(ask(applicant, { name: "" }), /invalid_payload/);
      await assert.rejects(
        ask(applicant, { name: "Ada", message: "x".repeat(601) }),
        /invalid_payload/,
      );
      await assert.rejects(ask(HOST, { name: "Host" }), /conflict_account/);
      const first = await ask(applicant, {
        name: "  Ada Lovelace ",
        organisation: "Collectif Analytique",
        message: "Atelier du 4 décembre",
        locale: "en",
      });
      assert.equal(first.created, true);
      assert.equal(first.request.status, "pending");
      // Asking again while pending changes nothing and does not notify twice.
      const again = await ask(applicant, { name: "Someone else" });
      assert.equal(again.created, false);
      assert.equal((await profile(applicant)).request?.name, "Ada Lovelace");

      // An organizer without the administrator role sees nothing of the accounts.
      await assert.rejects(admin(HOST, "overview"), /forbidden/);
      await assert.rejects(admin(applicant, "overview"), /forbidden/);
      await db.query(
        "update joumble.organizers set role='admin' where user_id=$1",
        [HOST],
      );
      assert.equal((await profile(HOST)).admin, true);
      assert.equal((await profile(HOST)).pendingRequests, 1);
      assert.equal((await profile(applicant)).pendingRequests, 0);
      assert.equal((await profile(OTHER)).admin, false);
      const before = (await admin(HOST, "overview")) as Overview;
      assert.equal(before.requests.length, 1);
      assert.equal(before.requests[0].email, "ada@example.org");
      assert.equal(before.requests[0].locale, "en");
      assert.equal(before.requests[0].organisation, "Collectif Analytique");
      const requestId = before.requests[0].id as string;
      assert.equal(before.accounts.length, 2);
      assert.equal(before.accounts[0].role, "admin");
      assert.equal(before.accounts[0].self, true);
      assert.equal(before.accounts[0].email, "host@example.org");

      await assert.rejects(
        admin(HOST, "refuse", { requestId: "nope" }),
        /invalid_payload/,
      );
      await assert.rejects(
        admin(HOST, "approve", { requestId: crypto.randomUUID() }),
        /not_found/,
      );
      await admin(HOST, "refuse", { requestId, reason: "Dossier incomplet" });
      const refused = await profile(applicant);
      assert.equal(refused.organizer, false);
      assert.equal(refused.request?.status, "refused");
      assert.equal(refused.request?.reason, "Dossier incomplet");
      await assert.rejects(rpc(db, applicant, "joumble_list"), /forbidden/);

      // A refused account may ask again, a limited number of times.
      const second = await ask(applicant, { name: "Ada Lovelace" });
      assert.equal(second.created, true);
      assert.equal((await profile(applicant)).request?.status, "pending");

      const approved = (await admin(HOST, "approve", { requestId })) as {
        request: { status: string; email: string };
      };
      assert.equal(approved.request.status, "approved");
      assert.equal(approved.request.email, "ada@example.org");
      // Approving twice is harmless.
      await admin(HOST, "approve", { requestId });
      assert.equal((await profile(applicant)).organizer, true);
      assert.equal((await profile(applicant)).admin, false);
      await rpc(db, applicant, "joumble_list");
      await assert.rejects(
        admin(HOST, "refuse", { requestId }),
        /invalid_state/,
      );
      await assert.rejects(admin(applicant, "overview"), /forbidden/);
      const after = (await admin(HOST, "overview")) as Overview;
      assert.equal(after.requests.length, 0);
      const account = after.accounts.find((a) => a.id === applicant);
      assert.equal(account?.email, "ada@example.org");
      assert.equal(account?.name, "Ada Lovelace");
      assert.equal(account?.active, true);

      // Suspension closes the organizer space without deleting anything.
      await admin(HOST, "suspend", { userId: applicant });
      const suspended = await profile(applicant);
      assert.equal(suspended.organizer, false);
      assert.equal(suspended.suspended, true);
      await assert.rejects(rpc(db, applicant, "joumble_list"), /forbidden/);
      await assert.rejects(ask(applicant, { name: "Ada" }), /forbidden/);
      await admin(HOST, "restore", { userId: applicant });
      assert.equal((await profile(applicant)).organizer, true);
      await assert.rejects(
        admin(HOST, "suspend", { userId: HOST }),
        /forbidden/,
      );
      await assert.rejects(
        admin(HOST, "suspend", { userId: crypto.randomUUID() }),
        /not_found/,
      );
      await assert.rejects(admin(HOST, "delete", {}), /invalid_action/);

      // Tables and the runtime-only helpers stay closed to client roles.
      for (const statement of [
        "select * from joumble.account_requests",
        "select * from joumble.organizer_contacts",
        "select joumble.admin_contacts()",
        "select joumble.note_organizer_contact('" +
          applicant +
          "','x@example.org')",
      ])
        await assert.rejects(
          asUser(db, applicant, (tx) => tx.exec(statement)),
          /permission denied/,
        );
      assert.deepEqual(
        (
          await db.query<{ value: string[] }>(
            "select joumble.admin_contacts() as value",
          )
        ).rows[0].value,
        ["host@example.org"],
      );
    } finally {
      await db.close();
    }
  });

  test(`${provider}: a refused account cannot ask without end`, async () => {
    const db = await database(undefined, provider);
    try {
      const applicant = crypto.randomUUID();
      await registerUsers(db, [applicant], "organizer");
      await db.query(
        "update joumble.organizers set role='admin' where user_id=$1",
        [HOST],
      );
      const ask = () =>
        rpc(db, applicant, "joumble_account_request", {
          p_payload: { name: "Ada" },
        });
      for (let attempt = 1; attempt <= 3; attempt++) {
        await ask();
        const overview = (await rpc(db, HOST, "joumble_admin", {
          p_action: "overview",
          p_payload: {},
        })) as Overview;
        assert.equal(overview.requests[0].attempts, attempt);
        await rpc(db, HOST, "joumble_admin", {
          p_action: "refuse",
          p_payload: { requestId: overview.requests[0].id },
        });
      }
      await assert.rejects(ask(), /conflict_request_limit/);
    } finally {
      await db.close();
    }
  });
}

test("neon: a participant identity can neither ask for an account nor be noted as a contact", async () => {
  const db = await database(undefined, "neon");
  try {
    const guest = crypto.randomUUID();
    await registerUsers(db, [guest]);
    await db.query("select joumble.note_organizer_contact($1,$2)", [
      guest,
      "guest@example.org",
    ]);
    assert.equal(
      (await db.query("select 1 from joumble.organizer_contacts")).rows.length,
      0,
    );
    await assert.rejects(
      rpc(db, guest, "joumble_account_request", { p_payload: { name: "G" } }),
      /forbidden/,
    );
  } finally {
    await db.close();
  }
});

test("HTTP API: account request and administration routes write once and stay closed to others", async () => {
  const { createApi } = await import("../worker/api.ts");
  const { accountMail, accountMailLink } =
    await import("../shared/account-mail.ts");
  const { createMailer } = await import("../worker/mail.ts");
  const db = await database();
  try {
    const applicant = crypto.randomUUID();
    await registerUsers(db, [applicant], "organizer");
    await db.query(
      "update joumble.organizers set role='admin' where user_id=$1",
      [HOST],
    );
    await db.query("select joumble.note_organizer_contact($1,$2)", [
      applicant,
      "ada@example.org",
    ]);
    const tokens: Record<string, string> = {
      admin: HOST,
      other: OTHER,
      applicant,
    };
    const sent: string[] = [];
    let mailWorks = true;
    const api = createApi({
      config: { configured: true, mode: "local" },
      verify: async (t) => Boolean(tokens[t]),
      call: (name, args, token) =>
        rpc(db, token ? tokens[token] : null, name, args),
      notify: async (kind, request, origin) => {
        sent.push(`${kind}:${request.email}:${origin}`);
        return mailWorks;
      },
    });
    const call = (path: string, token: string, payload?: unknown) =>
      api.request("https://example.test/api/v1" + path, {
        method: payload ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          ...(payload
            ? {
                "Content-Type": "application/json",
                Origin: "https://example.test",
              }
            : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
    assert.equal(
      (
        await api.request("https://example.test/api/v1/admin", {
          headers: {},
        })
      ).status,
      401,
    );
    assert.equal((await call("/admin", "other")).status, 403);
    assert.equal((await call("/account/request", "applicant", [])).status, 400);
    const asked = await call("/account/request", "applicant", {
      name: "Ada",
      organisation: "Collectif",
      role: "admin",
    });
    assert.equal(asked.status, 200);
    // The answer carries the request only: no address, no internal flag.
    assert.deepEqual(Object.keys(await asked.json()), ["request"]);
    await call("/account/request", "applicant", { name: "Ada" });
    assert.deepEqual(sent, ["request:ada@example.org:https://example.test"]);
    const overview = (await (await call("/admin", "admin")).json()) as Overview;
    const requestId = overview.requests[0].id;
    assert.equal(
      (await call("/admin/approve", "other", { requestId })).status,
      403,
    );
    assert.equal(
      (await call("/admin/delete", "admin", { requestId })).status,
      404,
    );
    mailWorks = false;
    const refused = (await (
      await call("/admin/refuse", "admin", { requestId, reason: "Plus tard" })
    ).json()) as { mail: string };
    assert.equal(refused.mail, "manual");
    mailWorks = true;
    const approved = (await (
      await call("/admin/approve", "admin", { requestId })
    ).json()) as { mail: string; request: { status: string } };
    assert.equal(approved.mail, "sent");
    assert.equal(approved.request.status, "approved");
    // A repeated approval does not write to the applicant again.
    await call("/admin/approve", "admin", { requestId });
    assert.deepEqual(sent.slice(1), [
      "refused:ada@example.org:https://example.test",
      "approved:ada@example.org:https://example.test",
    ]);
    const suspended = await call("/admin/suspend", "admin", {
      userId: applicant,
    });
    assert.deepEqual(await suspended.json(), {
      account: { id: applicant, active: false, deletedAt: null },
    });

    // A pending invitation can be sent again, by an administrator only.
    const added = (await (
      await call("/admin/invite", "admin", {
        email: "grace@example.org",
        name: "Grace",
      })
    ).json()) as { mail: string };
    assert.equal(added.mail, "sent");
    assert.equal(
      (
        await call("/admin/resend_invite", "other", {
          email: "grace@example.org",
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await call("/admin/resend_invite", "admin", {
          email: "nobody@example.org",
        })
      ).status,
      404,
    );
    assert.equal((await call("/admin/resend_invite", "admin", {})).status, 400);
    const resent = (await (
      await call("/admin/resend_invite", "admin", {
        email: "Grace@Example.org",
      })
    ).json()) as { mail: string; invite: { name: string } };
    assert.deepEqual([resent.mail, resent.invite.name], ["sent", "Grace"]);
    mailWorks = false;
    const fallback = (await (
      await call("/admin/resend_invite", "admin", {
        email: "grace@example.org",
      })
    ).json()) as { mail: string };
    assert.equal(fallback.mail, "manual");
    mailWorks = true;
    assert.deepEqual(sent.slice(3), [
      "invited:grace@example.org:https://example.test",
      "invited:grace@example.org:https://example.test",
      "invited:grace@example.org:https://example.test",
    ]);

    const mail = accountMail(
      "refused",
      "fr",
      { name: "Ada", reason: "Plus tard" },
      "https://example.test",
    );
    assert.match(mail.text, /Bonjour Ada,[\s\S]*Motif : Plus tard/);
    assert.doesNotMatch(mail.subject + mail.text, /—/);
    assert.match(
      accountMail("approved", "en", { name: "Ada" }, "https://example.test")
        .text,
      /https:\/\/example\.test\/login/,
    );
    assert.match(
      accountMailLink("ada@example.org", mail),
      /^mailto:ada%40example\.org\?subject=.+&body=.+/,
    );
    assert.equal(createMailer({}), undefined);
    const posted: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mailer = createMailer(
      {
        RESEND_API_KEY: "test-key",
        MAIL_FROM: "Joumble <no-reply@example.test>",
      },
      (async (url: string, init: RequestInit) => {
        posted.push({ url, body: JSON.parse(String(init.body)) });
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    )!;
    assert.equal(await mailer(["not-an-address"], mail), false);
    assert.equal(
      await mailer(["ada@example.org"], mail, "host@example.org"),
      true,
    );
    assert.equal(posted.length, 1);
    assert.deepEqual(posted[0].body.to, ["ada@example.org"]);
    assert.equal(posted[0].body.reply_to, "host@example.org");
    assert.equal(posted[0].body.html, mail.html);

    // The styled version escapes what people typed and carries the same action.
    const request = accountMail(
      "request",
      "fr",
      {
        name: "Ada <script>",
        email: "ada@example.org",
        message: "Bonjour\n<b>vite</b>",
      },
      "https://example.test",
    );
    assert.doesNotMatch(request.html, /<script>|<b>vite/);
    assert.match(request.html, /Ada &lt;script&gt;/);
    assert.match(request.html, /href="https:\/\/example\.test\/app\/admin"/);
    const invited = accountMail(
      "invited",
      "en",
      { name: "Ada", email: "ada@example.org" },
      "https://example.test",
    );
    assert.match(invited.html, /^<!DOCTYPE html>/);
    assert.match(
      invited.html,
      /https:\/\/example\.test\/images\/email\/invitation\.jpg/,
    );
    assert.match(
      invited.html,
      /href="https:\/\/example\.test\/login\?mode=request"/,
    );
    for (const html of [mail.html, request.html, invited.html])
      assert.doesNotMatch(html, /—/);
  } finally {
    await db.close();
  }
});
