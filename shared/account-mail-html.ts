/** HTML version of the organizer account messages. Built for mail clients:
 * tables, inline styles, absolute image URLs and a plain-text twin sent alongside.
 * Every value that comes from a person is escaped. */
import type { AccountMailData, AccountMailKind } from "./account-mail.ts";

const C = {
  page: "#f7f7f6",
  card: "#ffffff",
  ink: "#202322",
  muted: "#575e69",
  brand: "#ce1757",
  action: "#242725",
  soft: "#f7f7f6",
  border: "#e5e7eb",
};
const FONT =
  "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const esc = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** Line breaks typed by a person stay visible. */
const multiline = (value: string) => esc(value.trim()).replaceAll("\n", "<br>");

interface Content {
  preheader: string;
  /** Headline, with the words in brand colour between [[ and ]]. */
  title: string;
  image: boolean;
  /** "What you can run": the two kinds of game, with their illustrations. */
  features?: boolean;
  greeting?: string;
  paragraphs: string[];
  details?: [label: string, value: string][];
  /** Paragraphs after the details. */
  closing?: string[];
  cta?: { label: string; href: string };
  aside?: { before: string; link: string; href: string; after: string };
  reason: string;
}

function content(
  kind: AccountMailKind,
  fr: boolean,
  data: AccountMailData,
  origin: string,
): Content {
  const name = esc(data.name.trim());
  const greeting = fr ? `Bonjour ${name},` : `Hello ${name},`;
  const login = origin + "/login";
  if (kind === "invited")
    return {
      preheader: fr
        ? "Créez votre mot de passe pour préparer vos premiers défis et quiz."
        : "Create your password to prepare your first challenges and quizzes.",
      title: fr
        ? "Votre espace organisateur [[vous attend]]."
        : "Your organizer space [[is ready]].",
      image: true,
      features: true,
      greeting,
      paragraphs: [
        fr
          ? "L’administrateur de Joumble vous a ouvert un espace pour préparer et animer des défis et des quiz en salle."
          : "The Joumble administrator opened a space for you to prepare and run in-room challenges and quizzes.",
        data.email
          ? fr
            ? `Pour l’activer, créez votre mot de passe avec l’adresse <strong style="color:${C.ink};">${esc(data.email)}</strong>.`
            : `To activate it, create your password with the address <strong style="color:${C.ink};">${esc(data.email)}</strong>.`
          : fr
            ? "Pour l’activer, créez votre mot de passe avec cette adresse e-mail."
            : "To activate it, create your password with this email address.",
      ],
      cta: {
        label: fr ? "Activer mon espace" : "Activate my space",
        href: login + "?mode=request",
      },
      aside: {
        before: fr
          ? "Vous avez déjà un compte Joumble ? "
          : "Already have a Joumble account? ",
        link: fr ? "Connectez-vous" : "Sign in",
        href: login,
        after: fr
          ? " avec cette adresse, votre espace s’ouvrira directement."
          : " with this address and your space opens straight away.",
      },
      reason: fr
        ? "Vous recevez ce message parce qu’un administrateur de Joumble a ouvert un espace à cette adresse."
        : "You are receiving this message because a Joumble administrator opened a space for this address.",
    };
  if (kind === "approved")
    return {
      preheader: fr
        ? "Votre demande est acceptée, vous pouvez vous connecter."
        : "Your request is accepted, you can sign in.",
      title: fr ? "Votre compte est [[ouvert]]." : "Your account is [[open]].",
      image: true,
      features: true,
      greeting,
      paragraphs: [
        fr
          ? "Votre demande de compte organisateur est acceptée. Connectez-vous avec l’adresse et le mot de passe choisis lors de votre demande."
          : "Your organizer account request is accepted. Sign in with the address and password you chose when you asked.",
      ],
      cta: { label: fr ? "Se connecter" : "Sign in", href: login },
      aside: {
        before: fr
          ? "Pour commencer, créez une activité ou partez d’un modèle depuis "
          : "To begin, create an activity or start from a template in ",
        link: fr ? "votre espace" : "your space",
        href: origin + "/app",
        after: ".",
      },
      reason: fr
        ? "Vous recevez ce message parce que vous avez demandé un compte organisateur Joumble."
        : "You are receiving this message because you asked for a Joumble organizer account.",
    };
  if (kind === "refused")
    return {
      preheader: fr
        ? "La réponse à votre demande de compte organisateur."
        : "The answer to your organizer account request.",
      title: fr
        ? "Votre demande de compte organisateur"
        : "Your organizer account request",
      image: false,
      greeting,
      paragraphs: [
        fr
          ? "Votre demande de compte organisateur n’a pas été retenue."
          : "Your organizer account request was not accepted.",
      ],
      closing: [
        fr
          ? "Vous pouvez répondre à ce message pour en savoir plus."
          : "You can reply to this message to learn more.",
      ],
      details: data.reason?.trim()
        ? [[fr ? "Motif" : "Reason", multiline(data.reason)]]
        : undefined,
      reason: fr
        ? "Vous recevez ce message parce que vous avez demandé un compte organisateur Joumble."
        : "You are receiving this message because you asked for a Joumble organizer account.",
    };
  const details: [string, string][] = [
    [fr ? "Nom" : "Name", name],
    [
      fr ? "Adresse" : "Address",
      data.email ? esc(data.email) : fr ? "inconnue" : "unknown",
    ],
  ];
  if (data.organisation)
    details.push([
      fr ? "Organisation" : "Organisation",
      esc(data.organisation),
    ]);
  if (data.message)
    details.push([fr ? "Message" : "Message", multiline(data.message)]);
  return {
    preheader: fr
      ? `${name} demande un compte organisateur.`
      : `${name} is asking for an organizer account.`,
    title: fr
      ? "Une demande de compte [[attend votre réponse]]."
      : "An account request [[awaits your answer]].",
    image: false,
    paragraphs: [
      fr
        ? `${name} demande un compte organisateur sur Joumble.`
        : `${name} is asking for an organizer account on Joumble.`,
    ],
    details,
    cta: {
      label: fr ? "Examiner la demande" : "Review the request",
      href: origin + "/app/admin",
    },
    reason: fr
      ? "Vous recevez ce message parce que vous administrez Joumble."
      : "You are receiving this message because you administer Joumble.",
  };
}

const p = (html: string, extra = "") =>
  `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:26px;color:${C.muted};${extra}">${html}</p>`;

export function accountMailHtml(
  kind: AccountMailKind,
  locale: "fr" | "en",
  data: AccountMailData,
  origin: string,
  subject: string,
): string {
  const fr = locale === "fr";
  const c = content(kind, fr, data, origin);
  const title = esc(c.title)
    .replace("[[", `<span style="color:${C.brand};">`)
    .replace("]]", "</span>");
  const href = (url: string) => esc(url);
  const image = c.image
    ? `<tr><td style="padding:12px 12px 0;"><img src="${href(origin + "/images/email/invitation.jpg")}" width="584" alt="" style="display:block;width:100%;max-width:584px;height:auto;border:0;border-radius:20px;"></td></tr>`
    : "";
  const features = c.features
    ? `<tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>
<tr><td class="jm-card" style="background:${C.card};border-radius:28px;padding:36px 40px 16px;">
<p style="margin:0 0 24px;font-family:${FONT};font-size:22px;line-height:28px;font-weight:750;letter-spacing:-0.01em;color:${C.ink};">${fr ? "Ce que vous pourrez animer" : "What you can run"}</p>
${(fr
  ? [
      [
        "challenges.jpg",
        "Des défis en équipe",
        "Les équipes envoient leurs réalisations, vous validez et attribuez les points. Le classement suit en direct.",
      ],
      [
        "quiz.jpg",
        "Des quiz en salle",
        "Chacun rejoint la partie avec un code depuis son téléphone. Questions, réponses et podium s’affichent sur l’écran de la salle.",
      ],
    ]
  : [
      [
        "challenges.jpg",
        "Team challenges",
        "Teams send in their work, you review it and award the points. The leaderboard follows live.",
      ],
      [
        "quiz.jpg",
        "In-room quizzes",
        "Everyone joins with a code from their phone. Questions, answers and the podium show on the room’s screen.",
      ],
    ]
)
  .map(
    ([file, heading, text]) =>
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr>
<td class="jm-col" width="216" style="width:216px;vertical-align:middle;"><img src="${href(origin + "/images/email/" + file)}" width="216" alt="" style="display:block;width:100%;max-width:216px;height:auto;border:0;border-radius:18px;"></td>
<td class="jm-col jm-col-text" style="vertical-align:middle;padding-left:24px;"><p style="margin:0 0 6px;font-family:${FONT};font-size:17px;line-height:24px;font-weight:700;color:${C.ink};">${esc(heading)}</p><p style="margin:0;font-family:${FONT};font-size:15px;line-height:23px;color:${C.muted};">${esc(text)}</p></td>
</tr></table>`,
  )
  .join("")}
</td></tr>`
    : "";
  const details = c.details
    ? `<tr><td style="padding:4px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.soft};border-radius:16px;"><tr><td style="padding:18px 22px;">${c.details
        .map(
          ([label, value], i) =>
            `<p style="margin:${i ? "14px" : "0"} 0 2px;font-family:${FONT};font-size:13px;line-height:18px;color:${C.muted};">${esc(label)}</p><p style="margin:0;font-family:${FONT};font-size:16px;line-height:24px;color:${C.ink};word-break:break-word;">${value}</p>`,
        )
        .join("")}</td></tr></table></td></tr>`
    : "";
  const cta = c.cta
    ? `<tr><td style="padding:8px 0 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${C.action};border-radius:999px;"><a href="${href(c.cta.href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(c.cta.label)}</a></td></tr></table></td></tr>
<tr><td style="padding:20px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};">${fr ? "Si le bouton ne s’ouvre pas, copiez ce lien dans votre navigateur :" : "If the button does not open, copy this link into your browser:"}<br><a href="${href(c.cta.href)}" style="color:${C.muted};word-break:break-all;">${esc(c.cta.href)}</a></td></tr>`
    : "";
  const aside = c.aside
    ? `<tr><td style="height:16px;line-height:16px;font-size:0;">&nbsp;</td></tr>
<tr><td class="jm-card" style="background:${C.card};border-radius:28px;padding:26px 40px;font-family:${FONT};font-size:16px;line-height:26px;color:${C.ink};">${esc(c.aside.before)}<a href="${href(c.aside.href)}" style="color:${C.brand};text-decoration:underline;">${esc(c.aside.link)}</a>${esc(c.aside.after)}</td></tr>`
    : "";
  const site = origin.replace(/^https?:\/\//, "");
  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
<style>
@media (max-width:620px){
.jm-shell{padding:24px 12px !important;}
.jm-card{padding:28px 22px !important;border-radius:22px !important;}
.jm-title{font-size:27px !important;line-height:33px !important;}
.jm-col{display:block !important;width:100% !important;max-width:100% !important;}
.jm-col img{max-width:100% !important;}
.jm-col-text{padding:14px 0 0 !important;}
}
</style>
</head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page};">${esc(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
<tr><td align="center" class="jm-shell" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:608px;">
<tr><td align="center" style="padding:0 8px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle;padding-right:10px;"><img src="${href(origin + "/images/email/joumble-mark.png")}" width="32" height="32" alt="" style="display:block;border:0;"></td>
<td style="vertical-align:middle;font-family:${FONT};font-size:24px;line-height:32px;font-weight:700;letter-spacing:-0.01em;color:${C.ink};">Joumble</td>
</tr></table>
</td></tr>
<tr><td style="background:${C.card};border-radius:28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${image}
<tr><td class="jm-card" style="padding:${c.image ? "32px" : "40px"} 40px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td class="jm-title" style="padding:0 0 24px;font-family:${FONT};font-size:32px;line-height:39px;font-weight:800;letter-spacing:-0.02em;color:${C.ink};">${title}</td></tr>
${c.greeting ? `<tr><td>${p(c.greeting, `color:${C.ink};font-weight:600;margin-bottom:8px;`)}</td></tr>` : ""}
<tr><td>${c.paragraphs.map((x) => p(x)).join("")}</td></tr>
${details}
${c.closing ? `<tr><td>${c.closing.map((x) => p(x)).join("")}</td></tr>` : ""}
${cta}
</table>
</td></tr>
</table>
</td></tr>
${features}
${aside}
<tr><td align="center" style="padding:36px 16px 0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};text-align:center;">
<img src="${href(origin + "/images/email/joumble-mark.png")}" width="28" height="28" alt="" style="display:block;margin:0 auto 12px;border:0;">
<p style="margin:0 0 6px;font-weight:600;color:${C.ink};">${fr ? "Joumble, jeux en salle pour ateliers et formations" : "Joumble, in-room games for workshops and training"}</p>
<p style="margin:0 0 6px;">${esc(c.reason)}</p>
<p style="margin:0;"><a href="${href(origin)}" style="color:${C.muted};text-decoration:underline;">${esc(site)}</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}
