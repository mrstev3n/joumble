import { test } from "node:test";
import assert from "node:assert/strict";
import { accountMail } from "../shared/account-mail.ts";
import { createMailer, mimeMessage } from "../worker/mail.ts";

const GMAIL = {
  MAIL_FROM: "Joumble <owner@gmail.example>",
  GMAIL_CLIENT_ID: "client",
  GMAIL_CLIENT_SECRET: "secret",
  GMAIL_REFRESH_TOKEN: "refresh",
};

const decode = (raw: string) =>
  Buffer.from(raw.replaceAll("-", "+").replaceAll("_", "/"), "base64").toString(
    "utf8",
  );
const part = (mime: string, type: string) => {
  const match = mime.match(
    new RegExp(
      `Content-Type: ${type}; charset=UTF-8\\r\\nContent-Transfer-Encoding: base64\\r\\n\\r\\n([\\s\\S]*?)\\r\\n--`,
    ),
  );
  assert.ok(match, `missing ${type} part`);
  return Buffer.from(match[1].replace(/\r\n/g, ""), "base64").toString("utf8");
};

test("mail: Gmail sends a multipart message with one cached access token", async () => {
  const mail = accountMail(
    "refused",
    "fr",
    { name: "Ada", email: "ada@example.org", reason: "Plus tard" },
    "https://example.test",
  );
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const mailer = createMailer(GMAIL, (async (
    url: string,
    init: RequestInit,
  ) => {
    calls.push({ url, init });
    if (url.includes("oauth2"))
      return Response.json({ access_token: "access", expires_in: 3600 });
    return Response.json({ id: "sent" });
  }) as typeof fetch)!;

  assert.equal(
    await mailer(["ada@example.org"], mail, "host@example.org"),
    true,
  );
  assert.equal(await mailer(["ada@example.org"], mail), true);
  assert.deepEqual(
    calls.map((call) => call.url.split("?")[0]),
    [
      "https://oauth2.googleapis.com/token",
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    ],
  );
  const form = new URLSearchParams(String(calls[0].init.body));
  assert.equal(form.get("grant_type"), "refresh_token");
  assert.equal(form.get("refresh_token"), "refresh");
  assert.equal(
    (calls[1].init.headers as Record<string, string>).Authorization,
    "Bearer access",
  );

  const mime = decode(JSON.parse(String(calls[1].init.body)).raw);
  assert.match(mime, /^From: Joumble <owner@gmail\.example>\r\n/);
  assert.match(mime, /\r\nTo: ada@example\.org\r\n/);
  assert.match(mime, /\r\nReply-To: host@example\.org\r\n/);
  assert.ok(mime.includes("\r\nSubject: " + mail.subject + "\r\n"));
  assert.equal(part(mime, "text/plain"), mail.text);
  assert.equal(part(mime, "text/html"), mail.html);
  assert.doesNotMatch(
    decode(JSON.parse(String(calls[2].init.body)).raw),
    /Reply-To/,
  );
});

test("mail: Gmail is preferred over Resend, and failures never throw", async () => {
  const mail = accountMail(
    "approved",
    "en",
    { name: "Ada" },
    "https://example.test",
  );
  const urls: string[] = [];
  const refused = createMailer({ ...GMAIL, RESEND_API_KEY: "resend" }, (async (
    url: string,
  ) => {
    urls.push(url);
    return new Response("denied", { status: 400 });
  }) as typeof fetch)!;
  assert.equal(await refused(["ada@example.org"], mail), false);
  assert.deepEqual(urls, ["https://oauth2.googleapis.com/token"]);

  const offline = createMailer(GMAIL, (async () => {
    throw new Error("offline");
  }) as typeof fetch)!;
  assert.equal(await offline(["ada@example.org"], mail), false);

  assert.equal(createMailer({ ...GMAIL, MAIL_FROM: undefined }), undefined);
  assert.equal(
    createMailer({ MAIL_FROM: GMAIL.MAIL_FROM, GMAIL_CLIENT_ID: "client" }),
    undefined,
  );
});

test("mail: headers stay readable with accents in the sender name", () => {
  const mail = accountMail(
    "approved",
    "fr",
    { name: "Zoé" },
    "https://example.test",
  );
  const mime = mimeMessage(
    "Équipe Joumble <owner@gmail.example>",
    ["a@b.c"],
    mail,
  );
  const from = mime.split("\r\n")[0];
  assert.match(from, /^From: =\?UTF-8\?B\?(.+)\?= <owner@gmail\.example>$/);
  const encoded = from.match(/B\?(.+)\?=/)![1];
  assert.equal(
    Buffer.from(encoded, "base64").toString("utf8"),
    "Équipe Joumble",
  );
});
