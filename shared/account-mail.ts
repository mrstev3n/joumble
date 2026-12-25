/** Messages about organizer accounts. The Worker sends them when a mail provider is
 * configured; otherwise the administration screen opens the same text in the
 * administrator's own mailbox. */
import { accountMailHtml } from "./account-mail-html.ts";
export type AccountMailKind = "request" | "approved" | "refused" | "invited";
export interface AccountMailData {
  name: string;
  email?: string | null;
  organisation?: string;
  message?: string;
  reason?: string;
}
export interface AccountMail {
  subject: string;
  text: string;
  /** Styled version for mail clients; `text` remains the plain twin. */
  html: string;
}
export function accountMail(
  kind: AccountMailKind,
  locale: "fr" | "en",
  data: AccountMailData,
  origin: string,
): AccountMail {
  const mail = plainMail(kind, locale, data, origin);
  return {
    ...mail,
    html: accountMailHtml(kind, locale, data, origin, mail.subject),
  };
}
function plainMail(
  kind: AccountMailKind,
  locale: "fr" | "en",
  data: AccountMailData,
  origin: string,
): Omit<AccountMail, "html"> {
  const fr = locale === "fr";
  const name = data.name.trim();
  if (kind === "request") {
    const lines = [
      fr
        ? `${name} (${data.email || "adresse inconnue"}) demande un compte organisateur.`
        : `${name} (${data.email || "unknown address"}) is asking for an organizer account.`,
    ];
    if (data.organisation)
      lines.push(
        (fr ? "Organisation : " : "Organisation: ") + data.organisation,
      );
    if (data.message)
      lines.push((fr ? "Message : " : "Message: ") + data.message);
    lines.push(
      (fr ? "Répondre à la demande : " : "Answer the request: ") +
        origin +
        "/app/admin",
    );
    return {
      subject: fr
        ? "Joumble : nouvelle demande de compte organisateur"
        : "Joumble: new organizer account request",
      text: lines.join("\n\n"),
    };
  }
  const greeting = fr ? `Bonjour ${name},` : `Hello ${name},`;
  const signature = fr ? "L’équipe Joumble" : "The Joumble team";
  if (kind === "invited")
    return {
      subject: fr
        ? "Votre compte organisateur Joumble est ouvert"
        : "Your Joumble organizer account is open",
      text: [
        greeting,
        fr
          ? "L’administrateur de Joumble vous a ouvert un espace organisateur pour préparer et animer des défis et des quiz en salle."
          : "The Joumble administrator opened an organizer space for you, to prepare and run in-room challenges and quizzes.",
        fr
          ? "Pour l’activer, créez votre mot de passe avec cette adresse e-mail. Si vous avez déjà un compte Joumble, connectez-vous simplement."
          : "To activate it, create your password with this email address. If you already have a Joumble account, simply sign in.",
        origin + "/login?mode=request",
        signature,
      ].join("\n\n"),
    };
  if (kind === "approved")
    return {
      subject: fr
        ? "Votre compte organisateur Joumble est ouvert"
        : "Your Joumble organizer account is open",
      text: [
        greeting,
        fr
          ? "Votre demande de compte organisateur est acceptée. Connectez-vous avec l’adresse et le mot de passe choisis lors de votre demande :"
          : "Your organizer account request is accepted. Sign in with the address and password you chose when you asked:",
        origin + "/login",
        signature,
      ].join("\n\n"),
    };
  return {
    subject: fr
      ? "Votre demande de compte organisateur Joumble"
      : "Your Joumble organizer account request",
    text: [
      greeting,
      fr
        ? "Votre demande de compte organisateur n’a pas été retenue."
        : "Your organizer account request was not accepted.",
      ...(data.reason
        ? [(fr ? "Motif : " : "Reason: ") + data.reason.trim()]
        : []),
      fr
        ? "Vous pouvez répondre à ce message pour en savoir plus."
        : "You can reply to this message to learn more.",
      signature,
    ].join("\n\n"),
  };
}
/** Same message, ready to open in a mail client. */
export function accountMailLink(to: string, mail: AccountMail) {
  return (
    "mailto:" +
    encodeURIComponent(to) +
    "?subject=" +
    encodeURIComponent(mail.subject) +
    "&body=" +
    encodeURIComponent(mail.text)
  );
}
