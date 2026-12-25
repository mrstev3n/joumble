import { useEffect, useState, type FormEvent } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { useProfile } from "../../lib/account.ts";
import { appConfig, supabase } from "../../lib/client.ts";
import { saveSettings } from "../../lib/workspace.ts";
import { setSoundAllowed, useSoundAllowed } from "../../lib/sound.ts";
import { Button, ErrorNotice, Field, Languages } from "../../ui/components.tsx";
import { WorkspaceManager } from "../quiz-editor/Workspace.tsx";
import { Shell } from "./Shell.tsx";
import { refreshOrganizerData, useOrganizerData } from "./data.ts";
import { PageHead } from "./ui.tsx";
import { useNotice } from "./Undo.tsx";
import { GuideRelaunch } from "../help/GuideRelaunch.tsx";

export function Team() {
  const { t } = useLocale();
  return (
    <Shell>
      <PageHead
        title={t("Équipe quiz", "Quiz team")}
        intro={t(
          "Les espaces de quiz que vous partagez, leurs membres et leurs droits.",
          "The quiz spaces you share, their members and their permissions.",
        )}
      />
      <WorkspaceManager onChanged={() => void refreshOrganizerData()} />
    </Shell>
  );
}

export default function Profile() {
  const { t } = useLocale();
  const profile = useProfile();
  const data = useOrganizerData();
  const notice = useNotice();
  const sound = useSoundAllowed("organizer");
  const settings = data.workspace?.settings;
  const [notifyEmail, setNotifyEmail] = useState("");
  const [notifyRequests, setNotifyRequests] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordError, setPasswordError] = useState<string>();
  const [passwordBusy, setPasswordBusy] = useState(false);
  useEffect(() => {
    if (!settings) return;
    setNotifyEmail(settings.notifyEmail ?? "");
    setNotifyRequests(settings.notifyRequests);
  }, [settings]);
  const canChangePassword =
    appConfig()?.mode !== "local" && Boolean(supabase());
  // Arriving from a password reset link: bring the form into view and ready to type.
  useEffect(() => {
    if (location.hash !== "#mot-de-passe" || !canChangePassword) return;
    const section = document.getElementById("mot-de-passe");
    section?.scrollIntoView({ block: "start" });
    section?.querySelector("input")?.focus();
  }, [canChangePassword]);

  const submitSettings = (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    saveSettings({ notifyEmail: notifyEmail.trim() || null, notifyRequests })
      .then(() => refreshOrganizerData())
      .then(() =>
        notice({
          text: t("Préférences enregistrées.", "Preferences saved."),
          tone: "success",
        }),
      )
      .catch(setError)
      .finally(() => setBusy(false));
  };
  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(undefined);
    if (password.length < 8)
      return setPasswordError(
        t("Choisissez au moins 8 caractères.", "Use at least 8 characters."),
      );
    if (password !== confirm)
      return setPasswordError(
        t(
          "Les deux saisies ne correspondent pas.",
          "The two entries do not match.",
        ),
      );
    setPasswordBusy(true);
    void supabase()!
      .auth.updateUser({ password })
      .then(({ error }) => {
        if (error) throw error;
        setPassword("");
        setConfirm("");
        notice({
          text: t("Mot de passe modifié.", "Password changed."),
          tone: "success",
        });
      })
      .catch(() =>
        setPasswordError(
          t(
            "Le mot de passe n’a pas pu être modifié. Il est peut-être trop simple, ou votre session est trop ancienne : reconnectez-vous puis réessayez.",
            "The password could not be changed. It may be too simple, or your session too old: sign in again and retry.",
          ),
        ),
      )
      .finally(() => setPasswordBusy(false));
  };

  return (
    <Shell>
      <PageHead
        title={t("Profil et préférences", "Profile and preferences")}
        intro={t(
          "Votre compte, vos notifications et les réglages de cet appareil.",
          "Your account, your notifications and this device’s settings.",
        )}
      />
      <div className="org-settings">
        <section className="org-panel">
          <h2>{t("Compte", "Account")}</h2>
          <p>
            {t("Vous êtes connecté avec ", "You are signed in as ")}
            <strong>
              {settings?.accountEmail ??
                t("une adresse inconnue", "an unknown address")}
            </strong>
            {profile?.request?.name ? ` · ${profile.request.name}` : ""}
            {profile?.request?.organisation
              ? ` · ${profile.request.organisation}`
              : ""}
          </p>
        </section>

        {profile?.admin && (
          <section className="org-panel">
            <h2>
              {t(
                "Notifications d’administration",
                "Administration notifications",
              )}
            </h2>
            <p>
              {t(
                "Recevez un e-mail quand une personne demande un compte. Sans adresse précisée, nous utilisons celle de votre compte.",
                "Get an email when someone requests an account. Without a specific address, we use your account address.",
              )}
            </p>
            <form onSubmit={submitSettings}>
              <label className="org-switch">
                <span>
                  {t(
                    "Me prévenir des nouvelles demandes",
                    "Notify me of new requests",
                  )}
                  <small>
                    {t(
                      "Un e-mail par demande reçue.",
                      "One email per request received.",
                    )}
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={notifyRequests}
                  onChange={(e) => setNotifyRequests(e.target.checked)}
                />
              </label>
              <Field
                label={t("Adresse de notification", "Notification address")}
                type="email"
                autoComplete="email"
                value={notifyEmail}
                placeholder={
                  settings?.accountEmail ??
                  t("nom@organisation.org", "name@organisation.org")
                }
                hint={t(
                  "Laissez vide pour utiliser l’adresse de votre compte.",
                  "Leave empty to use your account address.",
                )}
                onChange={(e) => setNotifyEmail(e.target.value)}
              />
              {Boolean(error) && <ErrorNotice error={error} />}
              <div>
                <Button type="submit" disabled={busy || !settings}>
                  {busy
                    ? t("Enregistrement…", "Saving…")
                    : t("Enregistrer", "Save")}
                </Button>
              </div>
            </form>
          </section>
        )}

        <section className="org-panel">
          <h2>{t("Cet appareil", "This device")}</h2>
          <p>
            {t(
              "Ces réglages ne valent que pour ce navigateur : la salle où vous animez n’est pas toujours la même.",
              "These settings apply to this browser only: the room you host in is not always the same.",
            )}
          </p>
          <label className="org-switch">
            <span>
              {t("Sons", "Sounds")}
              <small>
                {t(
                  "Sons discrets de l’espace organisateur : survol du menu, ouverture des menus, confirmations et erreurs, nouvelles demandes de compte, corrections.",
                  "Quiet cues in the organizer space: menu hover, opening menus, confirmations and errors, new account requests, reviews.",
                )}
              </small>
            </span>
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => setSoundAllowed("organizer", e.target.checked)}
            />
          </label>
          <div
            className="org-switch"
            role="group"
            aria-label={t("Langue", "Language")}
          >
            <span>
              {t("Langue", "Language")}
              <small>
                {t(
                  "Langue de l’interface organisateur.",
                  "Language of the organizer interface.",
                )}
              </small>
            </span>
            <Languages />
          </div>
        </section>

        <GuideRelaunch audience="organizer" className="org-panel" />

        {canChangePassword && (
          <section className="org-panel" id="mot-de-passe">
            <h2>{t("Mot de passe", "Password")}</h2>
            <p>
              {t(
                "Choisissez un nouveau mot de passe d’au moins 8 caractères.",
                "Choose a new password of at least 8 characters.",
              )}
            </p>
            <form onSubmit={submitPassword}>
              <Field
                label={t("Nouveau mot de passe", "New password")}
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Field
                label={t("Confirmer le mot de passe", "Confirm the password")}
                type="password"
                autoComplete="new-password"
                value={confirm}
                error={passwordError}
                onChange={(e) => setConfirm(e.target.value)}
              />
              <div>
                <Button type="submit" disabled={passwordBusy || !password}>
                  {passwordBusy
                    ? t("Modification…", "Changing…")
                    : t("Changer le mot de passe", "Change password")}
                </Button>
              </div>
            </form>
          </section>
        )}
      </div>
    </Shell>
  );
}
