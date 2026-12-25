import type { AccountMail } from "../shared/account-mail.ts";
/** Optional outbound mail, through Gmail (the administrator's own address, while
 * Joumble has no domain) or Resend (once a domain is verified). Without either,
 * nothing is sent and the administration screen shows the message to send by hand. */
export interface MailEnv {
  /** Sender shown to recipients, e.g. `Joumble <name@gmail.com>`. */
  MAIL_FROM?: string;
  RESEND_API_KEY?: string;
  /** OAuth client and refresh token limited to the gmail.send scope. */
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
}
export type Mailer = (
  to: string[],
  mail: AccountMail,
  replyTo?: string,
) => Promise<boolean>;

const ADDRESS = /^[^\s@]+@[^\s@]+$/;

export function createMailer(
  env: MailEnv,
  send: typeof fetch = fetch,
): Mailer | undefined {
  if (!env.MAIL_FROM) return undefined;
  const deliver =
    env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN
      ? gmail(env as Required<MailEnv>, send)
      : env.RESEND_API_KEY
        ? resend(env as Required<MailEnv>, send)
        : undefined;
  if (!deliver) return undefined;
  return async (to, mail, replyTo) => {
    const recipients = to.filter((value) => ADDRESS.test(value));
    if (!recipients.length) return false;
    try {
      return await deliver(
        recipients,
        mail,
        replyTo && ADDRESS.test(replyTo) ? replyTo : undefined,
      );
    } catch {
      // A failed delivery never undoes the decision; the screen offers the manual message.
      return false;
    }
  };
}

type Deliver = (
  to: string[],
  mail: AccountMail,
  replyTo?: string,
) => Promise<boolean>;

function resend(env: Required<MailEnv>, send: typeof fetch): Deliver {
  return async (to, mail, replyTo) => {
    const response = await send("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    return response.ok;
  };
}

function gmail(env: Required<MailEnv>, send: typeof fetch): Deliver {
  let cached: { token: string; until: number } | undefined;
  const token = async () => {
    if (cached && cached.until > Date.now()) return cached.token;
    const response = await send("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: env.GMAIL_CLIENT_ID,
        client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN,
      }),
    });
    if (!response.ok) throw new Error("gmail_token");
    const body = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!body.access_token) throw new Error("gmail_token");
    // Renewed a minute early so a token never expires mid-send.
    cached = {
      token: body.access_token,
      until: Date.now() + ((body.expires_in ?? 3600) - 60) * 1000,
    };
    return cached.token;
  };
  return async (to, mail, replyTo) => {
    const response = await send(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + (await token()),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: base64Url(mimeMessage(env.MAIL_FROM, to, mail, replyTo)),
        }),
      },
    );
    return response.ok;
  };
}

const utf8Base64 = (value: string) => {
  let binary = "";
  for (const byte of new TextEncoder().encode(value))
    binary += String.fromCharCode(byte);
  return btoa(binary);
};
const base64Url = (value: string) =>
  utf8Base64(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
/** RFC 2047 encoded word, so accents survive in headers. */
const header = (value: string) =>
  /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${utf8Base64(value)}?=`;
const wrapped = (value: string) =>
  utf8Base64(value).replace(/.{76}/g, "$&\r\n");

/** A multipart/alternative message: plain text first, HTML preferred. */
export function mimeMessage(
  from: string,
  to: string[],
  mail: AccountMail,
  replyTo?: string,
) {
  const boundary = "joumble-" + crypto.randomUUID();
  const sender = from.match(/^(.*?)\s*<([^>]+)>$/);
  const lines = [
    "From: " +
      (sender ? `${header(sender[1].replace(/"/g, ""))} <${sender[2]}>` : from),
    "To: " + to.join(", "),
    ...(replyTo ? ["Reply-To: " + replyTo] : []),
    "Subject: " + header(mail.subject),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    "--" + boundary,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapped(mail.text),
    "--" + boundary,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapped(mail.html),
    "--" + boundary + "--",
    "",
  ];
  return lines.join("\r\n");
}
