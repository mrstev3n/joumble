import { Avatar } from "./avatar/Avatar.tsx";
import { Link } from "react-router";
import {
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
} from "react";
import { RefreshCw, ArrowLeft, ChevronDown, Info } from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { appConfig, ApiError } from "../lib/client.ts";
import type { Score, SessionState } from "../../shared/contracts.ts";
import { Logo, BRAND_NAME, type LogoLockup, type LogoTone } from "./Logo.tsx";
import { useKeepInView } from "./keep-in-view.ts";
export { Logo } from "./Logo.tsx";
export function Brand({
  small = false,
  inverse = false,
  lockup = "wordmark",
  tone,
}: {
  small?: boolean;
  inverse?: boolean;
  lockup?: LogoLockup;
  tone?: LogoTone;
}) {
  return (
    <Link
      className={["brand", small && "small", inverse && "inverse"]
        .filter(Boolean)
        .join(" ")}
      to="/"
      aria-label={BRAND_NAME}
    >
      <Logo
        lockup={lockup}
        tone={tone ?? (inverse ? "inverse" : "inherit")}
        size={small ? 28 : 40}
        decorative
      />
    </Link>
  );
}
export function Languages() {
  const { locale, setLocale, t } = useLocale();
  return (
    <div
      className="languages"
      role="group"
      aria-label={t("Langue", "Language")}
    >
      <button
        type="button"
        lang="fr"
        aria-label="Français"
        aria-pressed={locale === "fr"}
        onClick={() => setLocale("fr")}
      >
        FR
      </button>
      <button
        type="button"
        lang="en"
        aria-label="English"
        aria-pressed={locale === "en"}
        onClick={() => setLocale("en")}
      >
        EN
      </button>
    </div>
  );
}
export function Button({
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={"button " + className} {...props} />;
}
/** Native single-select. Consumers retain labels, values and change handlers.
 * The decorative chevron belongs to this control; do not add another wrapper/icon.
 */
export function Select({
  className = "",
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "multiple" | "size">) {
  return (
    <span className="select-control">
      <select className={`select-input ${className}`.trim()} {...props} />
      <ChevronDown
        className="select-chevron"
        size={16}
        aria-hidden="true"
        focusable="false"
      />
    </span>
  );
}

/**
 * A small "i" beside a label. Hovering, focusing or tapping it shows a short
 * explanation; Escape or leaving hides it. Screen readers hear it as a
 * description of the button.
 */
export function InfoTip({ label, text }: { label: string; text: string }) {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const tip = useRef<HTMLSpanElement>(null);
  useKeepInView(tip, open);
  return (
    <span
      className="info-tip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="info-tip-button"
        aria-label={t("Explication : ", "Explanation: ") + label}
        aria-describedby={id}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        <Info size={15} aria-hidden="true" />
      </button>
      <span
        ref={tip}
        id={id}
        role="tooltip"
        className="info-tip-text"
        hidden={!open}
      >
        {text}
      </span>
    </span>
  );
}

export function Field({
  label,
  info,
  hint,
  error,
  id: providedId,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  /** A short explanation, shown from an "i" beside the label. */
  info?: string;
  hint?: string;
  error?: string;
}) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const description =
    [describedBy, hint && `${id}-hint`, error && `${id}-error`]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="field">
      {info ? (
        <span className="field-label">
          <label htmlFor={id}>{label}</label>
          <InfoTip label={label} text={info} />
        </span>
      ) : (
        <label htmlFor={id}>{label}</label>
      )}
      <input
        id={id}
        aria-describedby={description}
        aria-invalid={error ? true : invalid}
        {...props}
      />
      {hint && (
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

/** Optional contextual artwork; the accompanying product copy carries the meaning. */
export function ProductIllustration({
  kind,
  alt = "",
  className = "",
}: {
  kind: "activities" | "waiting";
  alt?: string;
  className?: string;
}) {
  return (
    <img
      className={`product-illustration ${className}`.trim()}
      src={`/images/system/${kind}.webp`}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      width="720"
      height="480"
      loading="lazy"
      decoding="async"
    />
  );
}

export function LoadingNotice() {
  const { t } = useLocale();
  return (
    <div className="center-page loading-page">
      <Brand />
      <p className="loading-message" role="status">
        {t("Chargement…", "Loading…")}
      </p>
    </div>
  );
}
const errors: Record<string, [string, string]> = {
  forbidden_account_security: [
    "Ce compte nécessite une intervention de sécurité avant son activation. Contactez l’organisateur du pilote.",
    "This account needs a security intervention before activation. Contact the pilot organizer.",
  ],
  invalid_invitation: [
    "Ce code d’invitation est expiré, utilisé ou incorrect.",
    "This invitation code is expired, used or incorrect.",
  ],
  invalid_captcha: [
    "Vérifiez à nouveau que vous êtes une personne.",
    "Please complete the human verification again.",
  ],
  unauthenticated: [
    "Reconnectez-vous pour continuer.",
    "Please sign in again.",
  ],
  forbidden: [
    "Cet accès ne vous est pas autorisé.",
    "You do not have access to this resource.",
  ],
  not_found: [
    "Cette session est introuvable ou n’est pas ouverte.",
    "This session is unavailable or not open.",
  ],
  full: ["La session a atteint sa capacité.", "The session is full."],
  closed: ["Les soumissions sont fermées.", "Submissions are closed."],
  pending_reviews: [
    "Terminez les corrections avant de publier les résultats.",
    "Resolve pending reviews before publishing results.",
  ],
  live_unavailable: [
    "Le lancement d’un nuage de mots ou d’un sondage arrive dans une prochaine version. L’activité reste enregistrée et vous la retrouvez dans Activités.",
    "Starting a word cloud or a poll comes in a coming version. The activity stays saved, and you find it in Activities.",
  ],
  invalid_state: [
    "Cette action ne correspond plus à l’état de la session. Actualisez la page.",
    "The session has changed. Please refresh.",
  ],
  conflict_participant: [
    "La participation a changé. Actualisez avant de reprendre l’action.",
    "This participation changed. Refresh before trying again.",
  ],
  conflict_participant_active: [
    "L’autre appareil est actif. Confirmez la reprise pour lui couper l’accès.",
    "The other device is active. Confirm recovery to disconnect it.",
  ],
  conflict_participant_ambiguous: [
    "Plusieurs participations portent ce pseudo. Utilisez votre code ou demandez à l’organisateur de vérifier les lignes.",
    "Several participations use this name. Use your code or ask the organizer to check the entries.",
  ],
  conflict_submission: [
    "Cette tâche a déjà une demande en cours ou une validation.",
    "This task is already pending or accepted.",
  ],
  invalid_points: [
    "Les points doivent respecter le barème de la tâche.",
    "Points must stay within the task limit.",
  ],
  guest_unavailable: [
    "La participation anonyme est indisponible. Contactez l’organisateur.",
    "Anonymous access is unavailable. Contact the organizer.",
  ],
  conflict_template_limit: [
    "Vous avez déjà 50 modèles. Supprimez-en un pour en enregistrer un autre.",
    "You already have 50 templates. Delete one to save another.",
  ],
  conflict_account: [
    "Ce compte dispose déjà d’un espace organisateur. Actualisez la page.",
    "This account already has an organizer space. Refresh the page.",
  ],
  conflict_request_limit: [
    "Aucune nouvelle demande ne peut être déposée pour le moment. Écrivez à l’administrateur de Joumble.",
    "No new request can be filed for now. Write to the Joumble administrator.",
  ],
  signup_unconfirmed: [
    "Confirmez d’abord votre adresse à l’aide du message reçu, puis reconnectez-vous.",
    "Confirm your address first with the message you received, then sign in again.",
  ],
  invalid_email: [
    "Cette adresse e-mail n’est pas valide.",
    "This email address is not valid.",
  ],
  conflict_account_invited: [
    "Un compte organisateur existe déjà avec cette adresse.",
    "An organizer account already exists with this address.",
  ],
  signin_failed: [
    "Adresse ou mot de passe incorrect. Vérifiez votre saisie, ou demandez un nouveau mot de passe.",
    "Wrong address or password. Check what you typed, or ask for a new password.",
  ],
  reset_unavailable: [
    "Le lien ne peut pas partir pour le moment. Réessayez dans quelques minutes ou écrivez à l’administrateur de Joumble.",
    "The link cannot be sent right now. Try again in a few minutes or write to the Joumble administrator.",
  ],
  signup_weak_password: [
    "Choisissez un mot de passe plus long ou moins courant.",
    "Choose a longer or less common password.",
  ],
  signup_mail_unavailable: [
    "Le message de confirmation ne peut pas partir pour le moment. Réessayez plus tard ou écrivez à l’administrateur de Joumble.",
    "The confirmation message cannot be sent right now. Try again later or write to the Joumble administrator.",
  ],
  signup_failed: [
    "Le compte n’a pas pu être créé. Vérifiez l’adresse et le mot de passe, puis réessayez.",
    "The account could not be created. Check the address and password, then try again.",
  ],
  service_unconfigured: [
    "Le service n’est pas encore connecté.",
    "The service is not connected yet.",
  ],
};
export function ErrorNotice({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const { t } = useLocale();
  const code =
    error instanceof ApiError
      ? error.code
      : error instanceof Error
        ? error.message
        : "";
  const pair = errors[code];
  return (
    <div className="notice error" role="alert">
      <p>
        {pair
          ? t(...pair)
          : t(
              "Impossible de terminer cette action. Vérifiez votre connexion puis réessayez.",
              "Unable to complete this action. Check your connection and try again.",
            )}
      </p>
      {retry && (
        <Button className="secondary" onClick={retry}>
          <RefreshCw size={16} />
          {t("Réessayer", "Try again")}
        </Button>
      )}
    </div>
  );
}
export function Status({ state }: { state: SessionState }) {
  const { t } = useLocale();
  const labels: Record<SessionState, [string, string]> = {
    draft: ["Brouillon", "Draft"],
    lobby: ["Salon ouvert", "Lobby open"],
    running: ["En cours", "Running"],
    review: ["En correction", "In review"],
    finished: ["Terminée", "Finished"],
  };
  return (
    <span className={"status " + state}>
      <i aria-hidden="true" />
      {t(...labels[state])}
    </span>
  );
}

export function BonusRule() {
  const { t } = useLocale();
  return (
    <p className="help bonus-rule">
      {t(
        "Rapidité : +3, +2 et +1 aux trois premières soumissions ensuite validées à tous les points. Le classement reste provisoire pendant les corrections.",
        "Speed: +3, +2 and +1 for the earliest submissions later awarded full points. Rankings remain provisional while reviews are pending.",
      )}
    </p>
  );
}
export function Leaderboard({
  scores,
  dark = false,
  ownId,
}: {
  scores: Score[];
  dark?: boolean;
  ownId?: string;
}) {
  const { t } = useLocale();
  return (
    <ol className={"leaderboard " + (dark ? "dark" : "")}>
      {scores.length ? (
        scores.map((p) => (
          <li key={p.id} className={p.id === ownId ? "own-entry" : undefined}>
            <strong className="rank">{p.rank}</strong>
            <Avatar avatar={p.avatar} name={p.name} />
            <span className="player-name">
              <bdi>{p.name}</bdi>
            </span>
            {p.id === ownId && (
              <span className="own-tag">{t("Vous", "You")}</span>
            )}
            <strong className="points">
              {p.score}
              <small> pts</small>
            </strong>
          </li>
        ))
      ) : (
        <li className="empty-inline">
          {t(
            "Les participants apparaîtront ici.",
            "Participants will appear here.",
          )}
        </li>
      )}
    </ol>
  );
}
/** Durée au format m:ss, sans zéro de tête sur les minutes. */
export const formatDuration = (seconds: number) => {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, "0")}`;
};
export type TimerState = "waiting" | "running" | "paused" | "finished";
/** Minuteur unique des trois surfaces (DESIGN.md, « Minuteur »).
 * `seconds` est le temps restant donné par le serveur, `null` tant qu'aucune
 * échéance n'existe. À l'arrêt, la durée prévue ou le libellé remplacent la
 * valeur : jamais de tiret. Les dernières secondes changent la couleur et le
 * libellé ; rien ne s'anime. `surface` règle la taille, et rien d'autre.
 */
export function Timer({
  seconds,
  state,
  plannedSeconds,
  lastSeconds = 10,
  surface = "page",
  label,
  className = "",
}: {
  seconds: number | null;
  state?: TimerState;
  plannedSeconds?: number;
  lastSeconds?: number;
  surface?: "page" | "projection";
  label?: string;
  className?: string;
}) {
  const { t } = useLocale();
  const current: TimerState =
    state ??
    (seconds === null ? "waiting" : seconds > 0 ? "running" : "finished");
  const ending =
    current === "running" && seconds !== null && seconds <= lastSeconds;
  const shown =
    current === "waiting" ? (plannedSeconds ?? null) : (seconds ?? null);
  const value = shown === null ? undefined : formatDuration(shown);
  const text =
    label ??
    (current === "waiting"
      ? value
        ? t("Durée prévue", "Planned duration")
        : t("En attente du départ", "Waiting to start")
      : current === "paused"
        ? t("En pause", "Paused")
        : current === "finished"
          ? t("Temps écoulé", "Time is up")
          : ending
            ? t("Dernières secondes", "Last seconds")
            : t("Temps restant", "Time remaining"));
  // La largeur est réservée sur la plus longue valeur attendue : le passage de
  // 10:00 à 9:59 ne déplace rien autour du minuteur.
  const reserved = Math.max(
    value?.length ?? 0,
    formatDuration(plannedSeconds ?? 0).length,
  );
  return (
    <span
      className={[
        "timer-display",
        "timer-" + (ending ? "ending" : current),
        surface === "projection" && "timer-projection",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      role="timer"
      aria-label={value ? `${text} : ${value}` : text}
    >
      {value && (
        <span className="timer-value" style={{ minWidth: reserved + "ch" }}>
          {value}
        </span>
      )}
      <span className="timer-label">{text}</span>
    </span>
  );
}
export function LocalNotice() {
  const { t } = useLocale();
  return appConfig().mode === "local" ? (
    <div className="local-notice">
      {t(
        "Démonstration locale · Aucune donnée en ligne",
        "Local demonstration · No online data",
      )}
    </div>
  ) : null;
}
export function Back({ to = "/app" }: { to?: string }) {
  const { t } = useLocale();
  return (
    <Link className="back" to={to}>
      <ArrowLeft size={16} />
      {t("Retour", "Back")}
    </Link>
  );
}
