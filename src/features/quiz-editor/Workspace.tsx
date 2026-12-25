import { useEffect, useRef, useState } from "react";
import type {
  QuizInvitation,
  QuizMember,
  QuizPermissions,
  QuizSpace,
} from "../../../shared/quiz-access.ts";
import {
  createQuizAccessCommands,
  getQuizWorkspace,
  listQuizWorkspaces,
  type QuizWorkspaceDetail,
  type QuizWorkspaceListing,
} from "../../lib/quiz-editor-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Field } from "../../ui/components.tsx";
import { createOperationScope } from "../organizer-flow/operation.ts";
import { QuizError } from "./Feedback.tsx";
import { CopyValue } from "../organizer-flow/CopyValue.tsx";
const emptyPermissions = (): QuizPermissions => ({
  prepare: false,
  animate: false,
  results: false,
});
export function PermissionFields({
  value,
  onChange,
  disabled = false,
}: {
  value: QuizPermissions;
  onChange: (p: QuizPermissions) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const labels = {
    prepare: t(
      "Préparer les questionnaires et médias",
      "Prepare questionnaires and media",
    ),
    animate: t("Animer et conduire les parties", "Host and drive games"),
    results: t("Consulter les résultats privés", "View private results"),
  };
  return (
    <div>
      {(Object.keys(labels) as (keyof QuizPermissions)[]).map((key) => (
        <label className="checkbox" key={key}>
          <input
            type="checkbox"
            disabled={disabled}
            checked={value[key]}
            onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
          />
          {labels[key]}
        </label>
      ))}
    </div>
  );
}
function PermissionsText({ value }: { value: QuizPermissions }) {
  const { t } = useLocale();
  return (
    <p className="help">
      {[
        value.prepare && t("Préparation", "Preparation"),
        value.animate && t("Animation", "Hosting"),
        value.results && t("Résultats", "Results"),
      ]
        .filter(Boolean)
        .join(" · ") || t("Aucun droit actif", "No active permissions")}
    </p>
  );
}
function MemberRow({
  member,
  busy,
  save,
  revoke,
}: {
  member: QuizMember;
  busy: boolean;
  save: (permissions: QuizPermissions) => void;
  revoke: () => void;
}) {
  const { t } = useLocale();
  const [permissions, setPermissions] = useState(member.permissions);
  useEffect(() => setPermissions(member.permissions), [member.permissions]);
  return (
    <article className="quiz-member">
      <strong>
        <bdi>{member.userId}</bdi>
      </strong>
      {member.revoked ? (
        <p>
          {t(
            "Accès révoqué. Une nouvelle invitation est nécessaire pour rétablir l’accès.",
            "Access revoked. A new invitation is required to restore access.",
          )}
        </p>
      ) : (
        <>
          <PermissionFields
            value={permissions}
            onChange={setPermissions}
            disabled={busy}
          />
          <div className="quiz-actions">
            <Button
              className="secondary"
              disabled={busy}
              onClick={() => save(permissions)}
            >
              {t("Enregistrer les droits", "Save permissions")}
            </Button>
            <Button
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    t(
                      "Révoquer cet accès ? Ce compte ne pourra plus agir dans l’espace ; ses invitations en attente seront révoquées.",
                      "Revoke access? This account will no longer be able to act in the workspace; pending invitations will be revoked.",
                    ),
                  )
                )
                  revoke();
              }}
            >
              {t("Révoquer l’accès", "Revoke access")}
            </Button>
          </div>
        </>
      )}
    </article>
  );
}
export function WorkspaceManager({ onChanged }: { onChanged?: () => void }) {
  const { t, locale } = useLocale();
  const [listing, setListing] = useState<QuizWorkspaceListing>();
  const [detail, setDetail] = useState<QuizWorkspaceDetail>();
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [permissions, setPermissions] = useState(emptyPermissions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [refreshFailure, setRefreshFailure] = useState<unknown>();
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const scope = useRef(createOperationScope());
  const send = useRef(createQuizAccessCommands());
  useEffect(() => {
    const current = createOperationScope();
    scope.current = current;
    void current.run(listQuizWorkspaces, {
      success: setListing,
      error: setError,
    });
    return () => current.dispose();
  }, [attempt]);
  const act = (operation: () => Promise<void>) =>
    scope.current.run(
      async () => {
        setBusy(true);
        setError(undefined);
        setMessage("");
        await operation();
      },
      { error: setError, settled: () => setBusy(false) },
    );
  const refresh = async (id?: string) => {
    try {
      const fresh = await listQuizWorkspaces();
      const d = id ? await getQuizWorkspace(id) : undefined;
      if (scope.current.active) {
        setListing(fresh);
        if (d) setDetail(d);
        setRefreshFailure(undefined);
        onChanged?.();
      }
    } catch (error) {
      if (scope.current.active) setRefreshFailure(error);
    }
  };
  const select = (id: string) => {
    setSelected(id);
    setDetail(undefined);
    if (id)
      void act(async () => {
        const d = await getQuizWorkspace(id);
        if (scope.current.active) setDetail(d);
      });
  };
  const invite = () =>
    void act(async () => {
      await send.current<QuizInvitation>("/access/invite", {
        workspaceId: selected,
        userId: target.trim(),
        permissions,
      });
      await refresh(selected);
      if (scope.current.active) {
        setTarget("");
        setPermissions(emptyPermissions());
        setMessage(
          t(
            "Invitation créée. Le destinataire la verra en se connectant avec son compte. Aucun e-mail n’a été envoyé.",
            "Invitation created. The recipient will see it when signing in with their account. No email was sent.",
          ),
        );
      }
    });
  return (
    <section className="quiz-workspace">
      <div>
        <span className="organizer-eyebrow">
          {t("Gestion partagée", "Shared management")}
        </span>
        <h2>
          {t("Vos espaces et accès quiz", "Your quiz workspaces and access")}
        </h2>
        <p>
          {t(
            "Les droits sont indépendants : préparation, animation et résultats. Le propriétaire peut les modifier ou les révoquer. Ils ne donnent pas d’accès global aux autres espaces ni aux défis historiques.",
            "Permissions are independent: preparation, hosting and results. The owner can change or revoke them. They do not grant global access to other workspaces or historical challenges.",
          )}
        </p>
      </div>
      {Boolean(error) && <QuizError error={error} readOnly={!listing} />}
      {Boolean(refreshFailure) && (
        <div className="notice error" role="alert">
          <p>
            {t(
              "L’action a été confirmée, mais l’affichage n’a pas pu être actualisé. Actualisez avant une nouvelle modification.",
              "The action was confirmed, but the display could not be refreshed. Refresh before making another change.",
            )}
          </p>
          <Button
            className="secondary"
            disabled={busy}
            onClick={() => void act(() => refresh(selected || undefined))}
          >
            {t("Actualiser uniquement", "Refresh only")}
          </Button>
        </div>
      )}
      <div className="quiz-actions">
        <Button
          className="secondary"
          disabled={busy || Boolean(refreshFailure)}
          onClick={() => {
            setError(undefined);
            setDetail(undefined);
            setSelected("");
            setAttempt((a) => a + 1);
          }}
        >
          {t(
            "Actualiser les espaces et droits",
            "Refresh workspaces and permissions",
          )}
        </Button>
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {!listing && !error && (
        <p role="status">
          {t("Chargement des espaces…", "Loading workspaces…")}
        </p>
      )}
      {listing && (
        <>
          <div>
            <h3>{t("Votre identifiant de compte", "Your account ID")}</h3>
            <p>
              <bdi>{listing.userId}</bdi>
            </p>
            <p className="help">
              {t(
                "Transmettez cet identifiant au propriétaire de l’espace pour recevoir une invitation nominative.",
                "Share this ID with the workspace owner to receive a named invitation.",
              )}
            </p>
            <CopyValue
              value={listing.userId}
              label={t("Copier mon identifiant", "Copy my ID")}
            />
          </div>
          {listing.invitations.length > 0 && (
            <div>
              <h3>{t("Invitations reçues", "Received invitations")}</h3>
              {listing.invitations.map((i) => (
                <article className="quiz-member" key={i.id}>
                  <strong>
                    {t("Espace", "Workspace")} <bdi>{i.workspaceId}</bdi>
                  </strong>
                  <PermissionsText value={i.permissions} />
                  <p>
                    {t("Expiration", "Expires")} :{" "}
                    {new Date(i.expiresAt).toLocaleString(locale)}
                  </p>
                  <Button
                    disabled={busy || Boolean(refreshFailure)}
                    onClick={() =>
                      void act(async () => {
                        await send.current<QuizSpace>(
                          "/access/accept_invitation",
                          { invitationId: i.id },
                        );
                        await refresh();
                        if (scope.current.active)
                          setMessage(
                            t(
                              "Invitation acceptée. Vos droits sont actifs pour cet espace.",
                              "Invitation accepted. Your permissions are active for this workspace.",
                            ),
                          );
                      })
                    }
                  >
                    {t("Accepter ces droits", "Accept these permissions")}
                  </Button>
                </article>
              ))}
            </div>
          )}
          <div className="quiz-workspace-list">
            <h3>{t("Espaces accessibles", "Available workspaces")}</h3>
            {listing.workspaces.length === 0 ? (
              <p>
                {t(
                  "Vous n’avez pas encore d’espace quiz. Créez-en un ou acceptez une invitation nominative.",
                  "You do not have a quiz workspace yet. Create one or accept a named invitation.",
                )}
              </p>
            ) : (
              listing.workspaces.map((s) => (
                <article className="quiz-member" key={s.id}>
                  <strong>{s.name}</strong>
                  <PermissionsText value={s.permissions} />
                  <p className="help">
                    {t("Propriétaire", "Owner")} : <bdi>{s.ownerId}</bdi>
                  </p>
                  <Button
                    className="secondary"
                    disabled={busy || Boolean(refreshFailure)}
                    onClick={() => select(s.id)}
                  >
                    {t(
                      "Gérer les membres (propriétaire)",
                      "Manage members (owner)",
                    )}
                  </Button>
                </article>
              ))
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const created = await send.current<QuizSpace>("/workspaces", {
                  name: name.trim(),
                });
                await refresh(created.id);
                if (scope.current.active) {
                  setName("");
                  setSelected(created.id);
                  setMessage(
                    t(
                      "Espace créé. Vous pouvez y préparer votre quiz.",
                      "Workspace created. You can prepare your quiz there.",
                    ),
                  );
                }
              });
            }}
          >
            <h3>{t("Créer un espace", "Create a workspace")}</h3>
            <p className="help">
              {t(
                "Réservé aux organisateurs habilités de la plateforme. Accepter une invitation quiz ne donne pas ce droit global.",
                "Reserved for authorized platform organizers. Accepting a quiz invitation does not grant this global permission.",
              )}
            </p>
            <Field
              label={t("Nom de l’espace", "Workspace name")}
              required
              maxLength={100}
              value={name}
              disabled={busy || Boolean(refreshFailure)}
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              type="submit"
              disabled={busy || Boolean(refreshFailure) || !name.trim()}
            >
              {t("Créer l’espace", "Create workspace")}
            </Button>
          </form>
        </>
      )}
      {detail && selected && (
        <div>
          <h3>
            {detail.workspace.name} ·{" "}
            {t("Gestion des accès", "Access management")}
          </h3>
          <p className="help">
            {t(
              "Le propriétaire conserve tous les droits. Les invitations sont réservées à un compte identifié, expirent sous 7 jours et peuvent être révoquées avant acceptation.",
              "The owner retains all permissions. Invitations target one account, expire within 7 days and can be revoked before acceptance.",
            )}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              invite();
            }}
          >
            <Field
              label={t(
                "Identifiant de compte du destinataire",
                "Recipient account ID",
              )}
              hint={t(
                "Utilisez l’identifiant de compte transmis par le destinataire. Vérifiez-le avant de confirmer.",
                "Use the account ID shared by the recipient. Check it before confirming.",
              )}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              required
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
              disabled={busy || Boolean(refreshFailure)}
            />
            <PermissionFields
              value={permissions}
              onChange={setPermissions}
              disabled={busy || Boolean(refreshFailure)}
            />
            <Button
              type="submit"
              disabled={
                busy ||
                Boolean(refreshFailure) ||
                !target.trim() ||
                !Object.values(permissions).some(Boolean)
              }
            >
              {t("Créer l’invitation nominative", "Create named invitation")}
            </Button>
          </form>
          <h3>{t("Membres", "Members")}</h3>
          {detail.members.length ? (
            detail.members.map((m) => (
              <MemberRow
                key={m.userId}
                member={m}
                busy={busy || Boolean(refreshFailure)}
                save={(p) =>
                  void act(async () => {
                    await send.current("/access/set_member", {
                      workspaceId: selected,
                      userId: m.userId,
                      permissions: p,
                    });
                    await refresh(selected);
                    if (scope.current.active)
                      setMessage(
                        t("Droits enregistrés.", "Permissions saved."),
                      );
                  })
                }
                revoke={() =>
                  void act(async () => {
                    await send.current("/access/revoke_member", {
                      workspaceId: selected,
                      userId: m.userId,
                    });
                    await refresh(selected);
                    if (scope.current.active)
                      setMessage(t("Accès révoqué.", "Access revoked."));
                  })
                }
              />
            ))
          ) : (
            <p>{t("Aucun autre membre.", "No other members.")}</p>
          )}
          <h3>{t("Invitations de cet espace", "Workspace invitations")}</h3>
          {detail.invitations.map((i) => (
            <article className="quiz-member" key={i.id}>
              <strong>
                <bdi>{i.userId}</bdi>
              </strong>
              <PermissionsText value={i.permissions} />
              <p>
                {i.revoked
                  ? t("Révoquée", "Revoked")
                  : i.accepted
                    ? t("Acceptée", "Accepted")
                    : new Date(i.expiresAt).getTime() <= Date.now()
                      ? t("Expirée", "Expired")
                      : t("En attente", "Pending")}{" "}
                · {new Date(i.expiresAt).toLocaleString(locale)}
              </p>
              {!i.revoked &&
                !i.accepted &&
                new Date(i.expiresAt).getTime() > Date.now() && (
                  <>
                    <p className="help">
                      {t(
                        "Lien pour le compte invité :",
                        "Link for the invited account:",
                      )}
                    </p>
                    <p className="help">{`${location.origin}/app?quizInvite=${encodeURIComponent(i.id)}`}</p>
                    <CopyValue
                      value={`${location.origin}/app?quizInvite=${encodeURIComponent(i.id)}`}
                      label={t(
                        "Copier le lien d’invitation",
                        "Copy invitation link",
                      )}
                    />
                  </>
                )}
              {!i.revoked && !i.accepted && (
                <Button
                  className="secondary"
                  disabled={busy || Boolean(refreshFailure)}
                  onClick={() =>
                    void act(async () => {
                      await send.current("/access/revoke_invitation", {
                        workspaceId: selected,
                        invitationId: i.id,
                      });
                      await refresh(selected);
                      if (scope.current.active)
                        setMessage(
                          t("Invitation révoquée.", "Invitation revoked."),
                        );
                    })
                  }
                >
                  {t("Révoquer l’invitation", "Revoke invitation")}
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
