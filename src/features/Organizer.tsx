import { useEffect, useState, type ReactNode } from "react";
import { armSound, playSound } from "../lib/sound.ts";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";
import {
  appConfig,
  localIdentity,
  supabase,
  ApiError,
  claimInvitation,
  grantOrganizer,
  logout,
  organizerGranted,
  rememberSignIn,
} from "../lib/client.ts";
import {
  clearDraft,
  keepDraft,
  loadProfile,
  pendingDraft,
  rememberProfile,
  requestAccount,
  type AccountRequest,
  type Profile,
} from "../lib/account.ts";
import { useLocale } from "../lib/i18n.tsx";
import { LegalNote } from "../ui/LegalNote.tsx";
import {
  Brand,
  Button,
  ErrorNotice,
  Field,
  Languages,
  LocalNotice,
} from "../ui/components.tsx";
import "./organizer.css";
import "./workspace.css";
import { HumanCheck } from "../ui/HumanCheck.tsx";
import { AuthScene } from "./organizer-flow/AuthScene.tsx";
import { WorkspaceManager } from "./quiz-editor/Workspace.tsx";
import "./quiz-editor/editor.css";
import { listQuizWorkspaces } from "../lib/quiz-editor-client.ts";
import { preloadOrganizer } from "../lib/preload.ts";
/** When the access was last confirmed in this tab, for the quiet re-check. */
let confirmedAt = 0;

export function OrganizerGate({ children }: { children: ReactNode }) {
  const route = useLocation();
  // A tab that already entered the space opens the page at once; the access
  // is confirmed in the background, at most once a minute.
  const [state, setState] = useState<
    "loading" | "allowed" | "login" | "denied"
  >(() => (organizerGranted() ? "allowed" : "loading"));
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState<unknown>();
  const { t, locale } = useLocale();
  useEffect(() => {
    if (state === "allowed") preloadOrganizer();
  }, [state === "allowed"]);
  useEffect(() => {
    if (state === "allowed" && Date.now() - confirmedAt < 60_000) return;
    let active = true;
    const optimistic = state === "allowed";
    const allow = () => {
      confirmedAt = Date.now();
      grantOrganizer(true);
      if (active) setState("allowed");
    };
    loadProfile()
      .then(async (p) => {
        if (p.organizer) return allow();
        try {
          const quiz = await listQuizWorkspaces();
          if (quiz.workspaces.length || quiz.invitations.length) return allow();
        } catch (e) {
          if (!(
            e instanceof ApiError &&
            (e.status === 403 || e.status === 404)
          ))
            throw e;
        }
        grantOrganizer(false);
        let next = p;
        // A request written at sign-up leaves as soon as the confirmed account signs in.
        if (!p.request && !p.suspended) {
          const draft = await pendingDraft();
          if (draft)
            try {
              next = { ...p, request: (await requestAccount(draft)).request };
              rememberProfile(next);
              clearDraft();
            } catch {
              // The form below lets the person send it by hand.
            }
        }
        if (active) {
          setProfile(next);
          setState("denied");
        }
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError && e.status === 401) {
          grantOrganizer(false);
          setState("login");
        }
        // A network hiccup during the quiet check leaves the page as it is.
        else if (!optimistic) setError(e);
      });
    return () => {
      active = false;
    };
  }, []);
  if (state === "login")
    return (
      <Navigate
        to="/login"
        state={{ returnTo: route.pathname + route.search }}
        replace
      />
    );
  if (state === "allowed") return children;
  const request = profile?.request;
  return (
    <div className="organizer organizer-access center-page">
      <Brand />
      <span className="organizer-eyebrow">
        {t("Accès organisateur", "Organizer access")}
      </span>
      {error ? (
        <>
          <h1>
            {t("Un espace pour votre collectif.", "A space for your group.")}
          </h1>
          <ErrorNotice error={error} retry={() => location.reload()} />
        </>
      ) : state === "loading" ? (
        <>
          <h1>
            {t("Un espace pour votre collectif.", "A space for your group.")}
          </h1>
          <p role="status">
            {t("Ouverture de votre espace…", "Opening your workspace…")}
          </p>
        </>
      ) : profile?.deleted ? (
        <>
          <h1>
            {t("Ce compte a été supprimé.", "This account has been deleted.")}
          </h1>
          <p role="status">
            {profile.eraseAt
              ? t(
                  `Il sera effacé définitivement le ${new Date(profile.eraseAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}. D’ici là, l’administrateur de Joumble peut le restaurer avec tout son contenu.`,
                  `It will be erased for good on ${new Date(profile.eraseAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Until then, the Joumble administrator can restore it with all its content.`,
                )
              : t(
                  "L’administrateur de Joumble peut encore le restaurer avec tout son contenu.",
                  "The Joumble administrator can still restore it with all its content.",
                )}
          </p>
        </>
      ) : profile?.suspended ? (
        <>
          <h1>{t("Votre accès est suspendu.", "Your access is suspended.")}</h1>
          <p role="status">
            {t(
              "Votre compte et vos activités sont conservés. Écrivez à l’administrateur de Joumble pour rétablir l’accès.",
              "Your account and activities are kept. Write to the Joumble administrator to restore access.",
            )}
          </p>
        </>
      ) : request?.status === "pending" ? (
        <>
          <h1>
            {t(
              "Votre demande est en cours d’examen.",
              "Your request is being reviewed.",
            )}
          </h1>
          <p role="status">
            {t(
              `Demande envoyée le ${new Date(request.createdAt).toLocaleDateString(locale)}. La réponse vous sera adressée par e-mail ; cette page s’ouvrira sur votre espace dès l’accord donné.`,
              `Request sent on ${new Date(request.createdAt).toLocaleDateString(locale)}. The answer will reach you by email; this page will open your workspace once access is granted.`,
            )}
          </p>
          <Button className="secondary" onClick={() => location.reload()}>
            {t("Vérifier à nouveau", "Check again")}
          </Button>
        </>
      ) : (
        <>
          <h1>
            {request?.status === "refused"
              ? t(
                  "Votre demande n’a pas été retenue.",
                  "Your request was not accepted.",
                )
              : t(
                  "Demandez votre espace organisateur.",
                  "Ask for your organizer space.",
                )}
          </h1>
          <p role="status">
            {request?.status === "refused"
              ? request.reason
                ? t(`Motif : ${request.reason}`, `Reason: ${request.reason}`)
                : t(
                    "Vous pouvez compléter votre demande et l’envoyer à nouveau.",
                    "You can complete your request and send it again.",
                  )
              : t(
                  "Votre compte est créé. Dites-nous qui vous êtes : l’administrateur ouvre les espaces un à un.",
                  "Your account exists. Tell us who you are: the administrator opens each space individually.",
                )}
          </p>
          <AccountRequestForm
            initial={request}
            onSent={(sent) =>
              setProfile((value) => ({
                ...(value ?? { organizer: false }),
                request: sent,
              }))
            }
          />
        </>
      )}
      {state === "denied" && !profile?.suspended && (
        <details className="organizer-access-more">
          <summary>
            {t(
              "Rejoindre un espace quiz sur invitation",
              "Join a quiz workspace by invitation",
            )}
          </summary>
          <WorkspaceManager
            onChanged={() => {
              void listQuizWorkspaces()
                .then((quiz) => {
                  if (quiz.workspaces.length || quiz.invitations.length)
                    setState("allowed");
                })
                .catch(setError);
            }}
          />
        </details>
      )}
      <div className="organizer-access-exits">
        {state === "denied" && (
          <Button
            className="secondary"
            onClick={() => void logout().then(() => location.assign("/login"))}
          >
            {t("Se déconnecter", "Sign out")}
          </Button>
        )}
        <Link to="/">{t("Retour à l’accueil", "Back to home")}</Link>
      </div>
    </div>
  );
}
/** Who is asking, sent by a signed-in account that has no organizer space yet. */
function AccountRequestForm({
  initial,
  onSent,
}: {
  initial?: AccountRequest | null;
  onSent: (request: AccountRequest) => void;
}) {
  const { t, locale } = useLocale();
  const [name, setName] = useState(initial?.name ?? "");
  const [organisation, setOrganisation] = useState(initial?.organisation ?? "");
  const [message, setMessage] = useState(initial?.message ?? "");
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="organizer-invitation"
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(undefined);
        void requestAccount({ name, organisation, message, locale })
          .then((result) => onSent(result.request))
          .catch(setError)
          .finally(() => setBusy(false));
      }}
    >
      <RequestFields
        name={name}
        organisation={organisation}
        message={message}
        disabled={busy}
        onName={setName}
        onOrganisation={setOrganisation}
        onMessage={setMessage}
      />
      {Boolean(error) && <ErrorNotice error={error} />}
      <Button type="submit" disabled={busy || !name.trim()}>
        {busy
          ? t("Envoi…", "Sending…")
          : t("Envoyer ma demande", "Send my request")}
      </Button>
    </form>
  );
}
function RequestFields({
  name,
  organisation,
  message,
  disabled,
  onName,
  onOrganisation,
  onMessage,
}: {
  name: string;
  organisation: string;
  message: string;
  disabled: boolean;
  onName: (value: string) => void;
  onOrganisation: (value: string) => void;
  onMessage: (value: string) => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <Field
        label={t("Nom et prénom", "Full name")}
        value={name}
        disabled={disabled}
        required
        maxLength={80}
        autoComplete="name"
        onChange={(e) => onName(e.target.value)}
      />
      <Field
        label={t("Organisation ou collectif", "Organisation or group")}
        value={organisation}
        disabled={disabled}
        maxLength={120}
        autoComplete="organization"
        onChange={(e) => onOrganisation(e.target.value)}
      />
      <label className="field">
        <span>
          {t(
            "Ce que vous souhaitez animer (facultatif)",
            "What you plan to run (optional)",
          )}
        </span>
        <textarea
          maxLength={600}
          rows={2}
          value={message}
          disabled={disabled}
          onChange={(e) => onMessage(e.target.value)}
        />
      </label>
    </>
  );
}
export function Login() {
  const returnTo: unknown = useLocation().state?.returnTo;
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const asking = search.get("mode") === "request";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  // Sign-in asks for the address first, then the password on its own screen.
  const [step, setStep] = useState<"email" | "password">("email");
  const [resetSent, setResetSent] = useState("");
  const [name, setName] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState("");
  // Older invitation links still work, without a field to fill.
  const [invitation] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get("invite") || "",
  );
  useEffect(() => {
    if (location.hash.startsWith("#invite="))
      history.replaceState(null, "", location.pathname + location.search);
  }, []);
  // A password reset link opens a session here: the profile page lets the person choose a new one.
  useEffect(() => {
    const client = supabase();
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY")
        navigate("/app/profil#mot-de-passe", { replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);
  const [captcha, setCaptcha] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const enter = () =>
    navigate(
      typeof returnTo === "string" && /^\/app(?:[/?]|$)/.test(returnTo)
        ? returnTo
        : "/app",
      { replace: true },
    );
  useEffect(() => armSound("organizer"), []);
  const failed = (e: unknown) => {
    setError(e);
    playSound("error", "organizer");
    setCaptcha("");
    setCaptchaAttempt((value) => value + 1);
  };
  const run = async (role?: "organizer" | "other") => {
    setBusy(true);
    setError(undefined);
    try {
      if (appConfig().mode === "local")
        await localIdentity(role || "organizer");
      else {
        rememberSignIn(remember);
        const result = await supabase()!.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken: captcha || undefined },
        });
        if (result.error)
          throw new Error(
            result.error.code === "email_not_confirmed"
              ? "signup_unconfirmed"
              : result.error.code === "captcha_failed"
                ? "invalid_captcha"
                : "signin_failed",
          );
      }
      if (appConfig().mode === "neon" && invitation.trim())
        await claimInvitation(invitation).catch(() => undefined);
      enter();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const result = await supabase()!.auth.resetPasswordForEmail(email, {
        redirectTo: location.origin + "/login",
        captchaToken: captcha || undefined,
      });
      if (result.error)
        throw new Error(
          result.error.code === "captcha_failed"
            ? "invalid_captcha"
            : "reset_unavailable",
        );
      setResetSent(email);
      setCaptcha("");
      setCaptchaAttempt((value) => value + 1);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  const ask = async () => {
    setBusy(true);
    setError(undefined);
    const draft = { name, organisation, message, locale };
    try {
      if (appConfig().mode === "local") {
        await localIdentity("applicant");
        await requestAccount(draft);
        enter();
        return;
      }
      const result = await supabase()!.auth.signUp({
        email,
        password,
        options: {
          data: { joumble_request: draft },
          emailRedirectTo: location.origin + "/login",
          captchaToken: captcha || undefined,
        },
      });
      if (result.error)
        throw new Error(
          result.error.code === "weak_password"
            ? "signup_weak_password"
            : [
                  "over_email_send_rate_limit",
                  "email_address_not_authorized",
                  "over_request_rate_limit",
                ].includes(result.error.code ?? "")
              ? "signup_mail_unavailable"
              : "signup_failed",
        );
      keepDraft(draft, email);
      // A project that confirms addresses on its own opens the session at once.
      if (result.data.session) enter();
      else setConfirmation(email);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  const local = appConfig().mode === "local";
  const blocked = busy || (Boolean(appConfig().turnstileSiteKey) && !captcha);
  const switchTo = (target: string) => () => {
    setError(undefined);
    setStep("email");
    navigate(target, { replace: true, state: { returnTo } });
  };
  const submit = () => {
    if (asking) return void ask();
    if (!local && step === "email") {
      setError(undefined);
      setResetSent("");
      return setStep("password");
    }
    void run();
  };
  return (
    <div className="organizer organizer-auth">
      <LocalNotice />
      <header className="simple-header">
        <Brand />
        <Languages />
      </header>
      <main className="auth-page">
        <div className="auth-column">
          <form
            className="auth-form"
            aria-busy={busy}
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <h1>
              {asking
                ? t("Demander un compte", "Ask for an account")
                : step === "password"
                  ? t("Votre mot de passe", "Your password")
                  : t("Se connecter", "Sign in")}
            </h1>
            <p className="auth-lead">
              {asking
                ? local
                  ? t(
                      "Démonstration locale : la demande est déposée par un compte fictif.",
                      "Local demonstration: the request is filed by a synthetic account.",
                    )
                  : t(
                      "Dites-nous qui vous êtes. L’administrateur vous répond par e-mail.",
                      "Tell us who you are. The administrator answers by email.",
                    )
                : t(
                    "Votre espace pour préparer et animer les parties.",
                    "Your space to prepare and run games.",
                  )}
            </p>
            {Boolean(error) && <ErrorNotice error={error} />}
            {!appConfig().configured ? (
              <ErrorNotice error={new ApiError("service_unconfigured", 503)} />
            ) : asking && confirmation ? (
              <div className="notice" role="status">
                <p>
                  {t(
                    `Un message de confirmation part vers ${confirmation}. Ouvrez-le pour valider votre adresse, puis revenez vous connecter ici : votre demande sera transmise à ce moment-là.`,
                    `A confirmation message is on its way to ${confirmation}. Open it to validate your address, then come back and sign in here: your request is sent at that moment.`,
                  )}
                </p>
                <p>
                  {t(
                    "Si un compte existe déjà avec cette adresse, connectez-vous directement.",
                    "If an account already exists with this address, sign in directly.",
                  )}
                </p>
              </div>
            ) : asking ? (
              <>
                <RequestFields
                  name={name}
                  organisation={organisation}
                  message={message}
                  disabled={busy}
                  onName={setName}
                  onOrganisation={setOrganisation}
                  onMessage={setMessage}
                />
                {!local && (
                  <>
                    <Field
                      label={t("Adresse e-mail", "Email address")}
                      type="email"
                      autoComplete="username"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <Field
                      label={t("Mot de passe", "Password")}
                      hint={t(
                        "8 caractères au minimum.",
                        "At least 8 characters.",
                      )}
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <HumanCheck key={captchaAttempt} onToken={setCaptcha} />
                  </>
                )}
                <LegalNote kind="request" />
                <Button type="submit" disabled={local ? busy : blocked}>
                  {busy
                    ? t("Envoi…", "Sending…")
                    : t("Envoyer ma demande", "Send my request")}
                </Button>
              </>
            ) : local ? (
              <>
                <Button disabled={busy} onClick={() => void run("organizer")}>
                  {busy
                    ? t("Ouverture…", "Opening…")
                    : t(
                        "Ouvrir la démonstration (administrateur)",
                        "Open the demonstration (administrator)",
                      )}
                </Button>
                <Button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void run("other")}
                >
                  {t("Autre organisateur de test", "Other test organizer")}
                </Button>
                <p className="auth-aside">
                  {t(
                    "Ces comptes ne donnent accès qu’aux données locales de démonstration.",
                    "These accounts access local demonstration data only.",
                  )}
                </p>
              </>
            ) : step === "email" ? (
              <>
                <Field
                  label={t("Adresse e-mail", "Email address")}
                  type="email"
                  autoComplete="username"
                  placeholder={t(
                    "nom@organisation.org",
                    "name@organisation.org",
                  )}
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button type="submit" disabled={busy}>
                  {t("Continuer", "Continue")}
                </Button>
              </>
            ) : (
              <>
                <div className="auth-identity">
                  <span>{email}</span>
                  <button
                    type="button"
                    className="organizer-inline-link"
                    onClick={() => {
                      setStep("email");
                      setPassword("");
                      setError(undefined);
                      setResetSent("");
                    }}
                  >
                    {t("Modifier", "Change")}
                  </button>
                </div>
                {/* Kept for password managers, which pair the address with the password. */}
                <input
                  type="email"
                  name="username"
                  autoComplete="username"
                  value={email}
                  readOnly
                  hidden
                />
                <Field
                  label={t("Mot de passe", "Password")}
                  type="password"
                  autoComplete="current-password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className="auth-options">
                  <label className="checkbox auth-remember">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                    />
                    {t("Se souvenir de moi", "Remember me")}
                  </label>
                  {!resetSent && (
                    <button
                      type="button"
                      className="organizer-inline-link auth-forgot"
                      disabled={blocked}
                      onClick={() => void reset()}
                    >
                      {t("Mot de passe oublié ?", "Forgot your password?")}
                    </button>
                  )}
                </div>
                {resetSent && (
                  <div className="notice" role="status">
                    <p>
                      {t(
                        `Si un compte existe pour ${resetSent}, un lien pour choisir un nouveau mot de passe vient de partir. Il s’ouvre sur cette page.`,
                        `If an account exists for ${resetSent}, a link to choose a new password is on its way. It opens on this page.`,
                      )}
                    </p>
                  </div>
                )}
                <HumanCheck key={captchaAttempt} onToken={setCaptcha} />
                <LegalNote kind="sign-in" />
                <Button type="submit" disabled={blocked}>
                  {busy
                    ? t("Connexion…", "Signing in…")
                    : t("Se connecter", "Sign in")}
                </Button>
              </>
            )}
            <p className="auth-switch">
              {asking
                ? t("Déjà un compte ?", "Already have an account?")
                : t("Pas encore de compte ?", "No account yet?")}{" "}
              <button
                type="button"
                className="organizer-inline-link"
                onClick={switchTo(asking ? "/login" : "/login?mode=request")}
              >
                {asking
                  ? t("Se connecter", "Sign in")
                  : t("Demander un compte", "Ask for an account")}
              </button>
            </p>
            <div className="auth-divider" role="separator">
              <span>{t("ou", "or")}</span>
            </div>
            <Link className="button secondary auth-join" to="/join">
              {t("Rejoindre une partie", "Join a game")}
            </Link>
          </form>
        </div>
        <AuthScene />
      </main>
    </div>
  );
}
