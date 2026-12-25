import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router";
import {
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from "lucide-react";
import {
  adminAction,
  adminOverview,
  loadProfile,
  useProfile,
  type AdminAccount,
  type AdminInvite,
  type AdminOverview,
  type AdminRequest,
} from "../lib/account.ts";
import { ApiError } from "../lib/client.ts";
import { useLocale } from "../lib/i18n.tsx";
import { Button, ErrorNotice, Field } from "../ui/components.tsx";
import { CopyValue } from "./organizer-flow/CopyValue.tsx";
import { Shell } from "./organizer-space/Shell.tsx";
import {
  ConfirmDialog,
  PageHead,
  RowMenu,
  useDateFormat,
} from "./organizer-space/ui.tsx";
import { useNotice } from "./organizer-space/Undo.tsx";
import {
  accountMail,
  accountMailLink,
  type AccountMail,
  type AccountMailKind,
} from "../../shared/account-mail.ts";
import "./organizer.css";

type View = "requests" | "accounts" | "invites" | "refused";
type AccountFilter = "all" | "active" | "suspended" | "deleted" | "admin";
type Pending =
  | { type: "refuse"; request: AdminRequest }
  | { type: "suspend"; account: AdminAccount }
  | { type: "delete"; account: AdminAccount }
  | { type: "cancel-invite"; invite: AdminInvite };

/** What the last decision left to do: nothing, or one message to send by hand. */
interface Outcome {
  kind: Exclude<AccountMailKind, "request">;
  data: {
    name: string;
    email: string | null;
    organisation?: string;
    locale: "fr" | "en";
  };
  text: string;
  mail: "sent" | "manual";
}
const preparedMail = (kind: Outcome["kind"], data: Outcome["data"]) =>
  data.email
    ? accountMail(kind, data.locale, data, location.origin)
    : undefined;

/** Gmail's compose window, filled in. A mailto link depends on a mail client the
 * administrator may not have configured, and then opens a blank window. */
const gmailLink = (to: string, mail: AccountMail) =>
  "https://mail.google.com/mail/?view=cm&fs=1&to=" +
  encodeURIComponent(to) +
  "&su=" +
  encodeURIComponent(mail.subject) +
  "&body=" +
  encodeURIComponent(mail.text);

const matches = (query: string, ...values: (string | null | undefined)[]) => {
  const q = query.trim().toLocaleLowerCase();
  return !q || values.some((value) => value?.toLocaleLowerCase().includes(q));
};

/** A deleted account is erased this long after its deletion, as on the server. */
const RETENTION_MS = 30 * 24 * 3600 * 1000;

/** Requests are checked again every minute while the page stays open. */
const REFRESH_MS = 60_000;

export default function Admin() {
  const { t } = useLocale();
  const profile = useProfile();
  const notice = useNotice();
  const date = useDateFormat();
  const [search, setSearch] = useSearchParams();
  const target = search.get("compte");
  const [data, setData] = useState<AdminOverview>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState<string>();
  const [outcome, setOutcome] = useState<Outcome>();
  const [pending, setPending] = useState<Pending>();
  const [inviting, setInviting] = useState(false);
  const [query, setQuery] = useState("");
  const [accountFilter, setAccountFilter] = useState<AccountFilter>("all");
  const admin = profile?.admin;

  const load = () =>
    adminOverview()
      .then((value) => {
        setData(value);
        setError(undefined);
      })
      .catch(setError);
  useEffect(() => {
    if (!admin) return;
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden)
        void load().then(() => loadProfile().catch(() => undefined));
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [admin]);

  const requests = data?.requests.filter((r) => r.status === "pending") ?? [];
  const refused = data?.requests.filter((r) => r.status === "refused") ?? [];
  const invites = data?.invites ?? [];
  const accounts = data?.accounts ?? [];
  const view: View =
    (search.get("vue") as View | null) ??
    (target ? "accounts" : requests.length || !data ? "requests" : "accounts");
  const choose = (next: View) => {
    const params = new URLSearchParams(search);
    params.set("vue", next);
    params.delete("compte");
    setSearch(params, { replace: true });
    setQuery("");
  };

  // A search result or notification points at one account: show it and bring it into view.
  const targetRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (target && data) targetRow.current?.scrollIntoView({ block: "center" });
  }, [target, data]);

  const shownAccounts = useMemo(
    () =>
      accounts.filter(
        (a) =>
          matches(query, a.name, a.email, a.organisation) &&
          (accountFilter === "all" ||
            (accountFilter === "admin" && a.role === "admin") ||
            (accountFilter === "active" && a.active && a.role !== "admin") ||
            (accountFilter === "suspended" && !a.active && !a.deletedAt) ||
            (accountFilter === "deleted" && Boolean(a.deletedAt))),
      ),
    [accounts, query, accountFilter],
  );
  const shownRequests = (view === "refused" ? refused : requests).filter((r) =>
    matches(query, r.name, r.email, r.organisation, r.message),
  );
  const shownInvites = invites.filter((i) =>
    matches(query, i.name, i.email, i.organisation),
  );

  if (profile && !profile.admin) return <Navigate to="/app" replace />;

  const refresh = async () => {
    await load();
    // Keeps the count beside the menu entry in step with the list.
    void loadProfile().catch(() => undefined);
  };
  const approve = async (request: AdminRequest) => {
    setBusy(request.id);
    setOutcome(undefined);
    try {
      const result = await adminAction("approve", { requestId: request.id });
      const decided = result.request ?? request;
      setOutcome({
        kind: "approved",
        data: decided,
        text: t(
          `Compte ouvert pour ${decided.name}.`,
          `Account opened for ${decided.name}.`,
        ),
        mail: result.mail ?? "manual",
      });
      await refresh();
    } catch (e) {
      notice({
        text: t(
          "La demande n’a pas pu être acceptée.",
          "The request could not be accepted.",
        ),
        tone: "error",
      });
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };
  // A pending invitation goes out again by email; without email, the prepared message shows.
  const resend = async (invite: AdminInvite) => {
    setBusy(invite.email);
    setOutcome(undefined);
    try {
      const result = await adminAction("resend_invite", {
        email: invite.email,
      });
      const mail = result.mail ?? "manual";
      setOutcome({
        kind: "invited",
        data: { ...invite, locale: "fr" },
        text:
          mail === "sent"
            ? t("Invitation renvoyée.", "Invitation sent again.")
            : t(
                `Message d’invitation pour ${invite.name}.`,
                `Invitation message for ${invite.name}.`,
              ),
        mail,
      });
    } catch (e) {
      notice({
        text: t(
          "L’invitation n’a pas pu être renvoyée.",
          "The invitation could not be sent again.",
        ),
        tone: "error",
      });
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };
  const restore = async (account: AdminAccount) => {
    setBusy(account.id);
    try {
      await adminAction("restore", { userId: account.id });
      await refresh();
      notice({
        text: account.deletedAt
          ? t(
              `Compte restauré : ${label(account)}.`,
              `Account restored: ${label(account)}.`,
            )
          : t(
              `Accès rétabli pour ${label(account)}.`,
              `Access restored for ${label(account)}.`,
            ),
        tone: "success",
      });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(undefined);
    }
  };
  const label = (account: AdminAccount) =>
    account.name ||
    account.email ||
    t("le compte sans adresse", "the account without address");

  const counts: Record<View, number> = {
    requests: requests.length,
    accounts: accounts.length,
    invites: invites.length,
    refused: refused.length,
  };
  const loading = !data && !error;

  return (
    <Shell>
      <PageHead
        title={t("Administration", "Administration")}
        intro={t(
          "Les demandes de compte, les comptes organisateurs et les comptes ajoutés qui attendent leur première connexion.",
          "Account requests, organizer accounts and added accounts waiting for their first sign-in.",
        )}
      >
        <Button
          className="secondary"
          disabled={Boolean(busy)}
          onClick={() => void refresh()}
        >
          <RefreshCw size={18} />
          {t("Actualiser", "Refresh")}
        </Button>
        <Button onClick={() => setInviting(true)}>
          <UserPlus size={18} />
          {t("Ajouter un compte", "Add an account")}
        </Button>
      </PageHead>

      <div className="org-toolbar">
        <div
          className="org-tabs"
          role="group"
          aria-label={t("Choisir la liste", "Choose the list")}
        >
          {(
            [
              ["requests", t("Demandes", "Requests")],
              ["accounts", t("Comptes", "Accounts")],
              ["invites", t("À activer", "To activate")],
              ["refused", t("Refusées", "Refused")],
            ] as [View, string][]
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => choose(value)}
            >
              {text}
              <span>{data ? counts[value] : "–"}</span>
            </button>
          ))}
        </div>
        {view === "accounts" && (
          <div
            className="org-tabs"
            role="group"
            aria-label={t("Filtrer les comptes", "Filter accounts")}
          >
            {(
              [
                ["all", t("Tous", "All")],
                ["active", t("Actifs", "Active")],
                ["suspended", t("Suspendus", "Suspended")],
                ["deleted", t("Supprimés", "Deleted")],
                ["admin", t("Administrateurs", "Administrators")],
              ] as [AccountFilter, string][]
            ).map(([value, text]) => (
              <button
                key={value}
                type="button"
                aria-pressed={accountFilter === value}
                onClick={() => setAccountFilter(value)}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <label className="org-filter">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("Rechercher dans la liste", "Search the list")}
            placeholder={t(
              "Nom, adresse, organisation",
              "Name, address, organisation",
            )}
          />
        </label>
      </div>

      {Boolean(error) && (
        <ErrorNotice error={error} retry={() => void refresh()} />
      )}
      {outcome && (
        <OutcomeNotice
          outcome={outcome}
          onClose={() => setOutcome(undefined)}
        />
      )}

      {loading ? (
        <p className="org-empty" role="status">
          {t("Chargement…", "Loading…")}
        </p>
      ) : view === "accounts" ? (
        <>
          <p className="org-admin-help">
            {t(
              "Suspendre ferme l’accès à l’espace organisateur sans limite de durée et sans rien effacer. Supprimer ferme aussi l’accès, puis efface le compte et tout son contenu 30 jours plus tard ; d’ici là, vous pouvez le restaurer depuis le filtre Supprimés.",
              "Suspending closes access to the organizer space with no time limit and erases nothing. Deleting also closes access, then erases the account and all its content 30 days later; until then, you can restore it from the Deleted filter.",
            )}
          </p>
          {!shownAccounts.length ? (
            <div className="org-panel">
              <p className="org-empty">
                {t(
                  "Aucun compte ne correspond à ces filtres.",
                  "No account matches these filters.",
                )}
              </p>
            </div>
          ) : (
            <div className="org-table-wrap">
              <table className="org-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Compte", "Account")}</th>
                    <th scope="col">{t("État", "Status")}</th>
                    <th scope="col">{t("Contenu", "Content")}</th>
                    <th scope="col">
                      {t("Dernière connexion", "Last sign-in")}
                    </th>
                    <th scope="col">
                      <span className="sr-only">{t("Actions", "Actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shownAccounts.map((account) => {
                    const isAdmin = account.role === "admin";
                    const removable =
                      !isAdmin && !account.self && !account.deletedAt;
                    return (
                      <tr
                        key={account.id}
                        ref={account.id === target ? targetRow : undefined}
                        className={
                          account.id === target ? "is-target" : undefined
                        }
                      >
                        <td>
                          <div className="org-cell-title">
                            <span className="org-kind" aria-hidden="true">
                              {isAdmin ? (
                                <ShieldCheck size={18} />
                              ) : (
                                <User size={18} />
                              )}
                            </span>
                            <div>
                              <strong>
                                <bdi>
                                  {account.name ||
                                    account.email ||
                                    t(
                                      "Compte sans adresse connue",
                                      "Account without known address",
                                    )}
                                </bdi>
                                {account.self && ` · ${t("vous", "you")}`}
                              </strong>
                              <small>
                                {[
                                  account.name ? account.email : null,
                                  account.organisation,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") ||
                                  (account.email
                                    ? ""
                                    : t(
                                        "Ni nom ni adresse enregistrés",
                                        "No name or address on record",
                                      ))}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td data-label={t("État", "Status")}>
                          <span
                            className={
                              "org-status " +
                              (isAdmin
                                ? "live"
                                : account.active
                                  ? "ready"
                                  : "archived")
                            }
                          >
                            {isAdmin
                              ? t("Super administrateur", "Super administrator")
                              : account.deletedAt
                                ? t("Supprimé", "Deleted")
                                : account.active
                                  ? t("Organisateur", "Organizer")
                                  : t("Accès suspendu", "Access suspended")}
                          </span>
                          {account.eraseAt && (
                            <small className="org-status-note">
                              {t(
                                `Effacé le ${date(account.eraseAt)}`,
                                `Erased on ${date(account.eraseAt)}`,
                              )}
                            </small>
                          )}
                        </td>
                        <td
                          data-label={t("Contenu", "Content")}
                          className="org-num"
                        >
                          {account.activities === undefined
                            ? "–"
                            : t(
                                `${account.activities} activités · ${account.games} parties · ${account.quizzes} quiz`,
                                `${account.activities} activities · ${account.games} games · ${account.quizzes} quizzes`,
                              )}
                        </td>
                        <td
                          data-label={t("Dernière connexion", "Last sign-in")}
                          className="org-num"
                        >
                          {account.lastSeenAt
                            ? date(account.lastSeenAt, true)
                            : t(
                                "Jamais depuis la mise à jour",
                                "Not since the update",
                              )}
                        </td>
                        <td>
                          <div className="org-row-actions">
                            {!account.active && !isAdmin && (
                              <Button
                                className="secondary"
                                disabled={busy === account.id}
                                onClick={() => void restore(account)}
                              >
                                {account.deletedAt
                                  ? t("Restaurer", "Restore")
                                  : t("Rétablir l’accès", "Restore access")}
                              </Button>
                            )}
                            {account.email && !account.self && (
                              <a
                                className="button secondary"
                                href={"mailto:" + account.email}
                              >
                                <Mail size={17} />
                                {t("Écrire", "Write")}
                              </a>
                            )}
                            {removable && (
                              <RowMenu
                                label={t(
                                  `Autres actions pour ${label(account)}`,
                                  `More actions for ${label(account)}`,
                                )}
                              >
                                {account.active && (
                                  <button
                                    type="button"
                                    className="org-menu-item"
                                    onClick={() =>
                                      setPending({ type: "suspend", account })
                                    }
                                  >
                                    {t("Suspendre l’accès", "Suspend access")}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="org-menu-item danger"
                                  onClick={() =>
                                    setPending({ type: "delete", account })
                                  }
                                >
                                  {t(
                                    "Supprimer le compte",
                                    "Delete the account",
                                  )}
                                </button>
                              </RowMenu>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : view === "invites" ? (
        !shownInvites.length ? (
          <div className="org-panel">
            <p className="org-empty">
              {query.trim()
                ? t(
                    "Aucun compte à activer ne correspond à cette recherche.",
                    "No account to activate matches this search.",
                  )
                : t(
                    "Aucun compte à activer. Une personne ajoutée par son adresse apparaît ici tant qu’elle ne s’est pas connectée.",
                    "No account to activate. A person added by address shows here until they sign in.",
                  )}
            </p>
          </div>
        ) : (
          <div className="org-table-wrap">
            <table className="org-table">
              <thead>
                <tr>
                  <th scope="col">{t("Personne", "Person")}</th>
                  <th scope="col">{t("Organisation", "Organisation")}</th>
                  <th scope="col">{t("Ajoutée", "Added")}</th>
                  <th scope="col">
                    <span className="sr-only">{t("Actions", "Actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownInvites.map((invite) => (
                  <tr key={invite.email}>
                    <td>
                      <div className="org-cell-title">
                        <span className="org-kind" aria-hidden="true">
                          <UserPlus size={18} />
                        </span>
                        <div>
                          <strong>{invite.name}</strong>
                          <small>
                            <bdi>{invite.email}</bdi>
                          </small>
                        </div>
                      </div>
                    </td>
                    <td data-label={t("Organisation", "Organisation")}>
                      {invite.organisation || "–"}
                    </td>
                    <td data-label={t("Ajoutée", "Added")} className="org-num">
                      {date(invite.createdAt)}
                    </td>
                    <td>
                      <div className="org-row-actions">
                        <Button
                          className="secondary"
                          disabled={busy === invite.email}
                          onClick={() => resend(invite)}
                        >
                          <Mail size={17} />
                          {t("Renvoyer le message", "Send the message again")}
                        </Button>
                        <Button
                          className="secondary"
                          onClick={() =>
                            setPending({ type: "cancel-invite", invite })
                          }
                        >
                          {t("Retirer", "Withdraw")}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : !shownRequests.length ? (
        <div className="org-panel">
          <p className="org-empty">
            {query.trim()
              ? t(
                  "Aucune demande ne correspond à cette recherche.",
                  "No request matches this search.",
                )
              : view === "refused"
                ? t("Aucune demande refusée.", "No refused request.")
                : t("Aucune demande en attente.", "No pending request.")}
          </p>
        </div>
      ) : (
        <div className="org-table-wrap">
          <table className="org-table">
            <thead>
              <tr>
                <th scope="col">{t("Demandeur", "Applicant")}</th>
                <th scope="col">
                  {view === "refused"
                    ? t("Motif transmis", "Reason given")
                    : t("Message", "Message")}
                </th>
                <th scope="col">
                  {view === "refused"
                    ? t("Refusée le", "Refused on")
                    : t("Reçue le", "Received on")}
                </th>
                <th scope="col">
                  <span className="sr-only">{t("Actions", "Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shownRequests.map((request) => {
                const refusal = view === "refused" && Boolean(request.email);
                return (
                  <tr key={request.id}>
                    <td>
                      <div className="org-cell-title">
                        <span className="org-kind" aria-hidden="true">
                          <UserPlus size={18} />
                        </span>
                        <div>
                          <strong>{request.name}</strong>
                          <small>
                            <bdi>
                              {request.email ||
                                t("Adresse inconnue", "Unknown address")}
                            </bdi>
                            {request.organisation &&
                              ` · ${request.organisation}`}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td
                      data-label={
                        view === "refused"
                          ? t("Motif transmis", "Reason given")
                          : t("Message", "Message")
                      }
                    >
                      <span className="org-admin-message">
                        {(view === "refused"
                          ? request.reason
                          : request.message) || "–"}
                      </span>
                    </td>
                    <td
                      data-label={
                        view === "refused"
                          ? t("Refusée le", "Refused on")
                          : t("Reçue le", "Received on")
                      }
                      className="org-num"
                    >
                      {date(
                        view === "refused"
                          ? (request.decidedAt ?? request.createdAt)
                          : request.createdAt,
                        true,
                      )}
                    </td>
                    <td>
                      <div className="org-row-actions">
                        <Button
                          disabled={busy === request.id}
                          onClick={() => void approve(request)}
                        >
                          {view === "refused"
                            ? t("Accepter finalement", "Accept after all")
                            : t("Accepter", "Accept")}
                        </Button>
                        {view === "requests" && (
                          <Button
                            className="secondary"
                            disabled={busy === request.id}
                            onClick={() =>
                              setPending({ type: "refuse", request })
                            }
                          >
                            {t("Refuser", "Refuse")}
                          </Button>
                        )}
                        {refusal && (
                          <Button
                            className="secondary"
                            onClick={() =>
                              setOutcome({
                                kind: "refused",
                                data: request,
                                text: t(
                                  `Message de refus pour ${request.name}.`,
                                  `Refusal message for ${request.name}.`,
                                ),
                                mail: "manual",
                              })
                            }
                          >
                            <Mail size={17} />
                            {t("Message de refus", "Refusal message")}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <RefuseDialog
        request={pending?.type === "refuse" ? pending.request : undefined}
        onClose={() => setPending(undefined)}
        onRefuse={async (request, reason) => {
          const result = await adminAction("refuse", {
            requestId: request.id,
            reason,
          });
          const decided = result.request ?? { ...request, reason };
          setOutcome({
            kind: "refused",
            data: decided,
            text: t(
              `Demande de ${decided.name} refusée.`,
              `Request from ${decided.name} refused.`,
            ),
            mail: result.mail ?? "manual",
          });
          await refresh();
        }}
      />

      <ConfirmDialog
        open={pending?.type === "suspend"}
        title={t("Suspendre l’accès ?", "Suspend access?")}
        confirm={t("Suspendre l’accès", "Suspend access")}
        onClose={() => setPending(undefined)}
        onConfirm={async () => {
          if (pending?.type !== "suspend") return;
          await adminAction("suspend", { userId: pending.account.id });
          await refresh();
          notice({
            text: t(
              `Accès suspendu pour ${label(pending.account)}.`,
              `Access suspended for ${label(pending.account)}.`,
            ),
            tone: "success",
          });
        }}
      >
        {pending?.type === "suspend" && (
          <p>
            {t(
              `${label(pending.account)} ne pourra plus ouvrir son espace organisateur et verra que son accès est suspendu. Rien n’est effacé : activités, parties et quiz restent en place, et vous pourrez rétablir l’accès à tout moment depuis cette page.`,
              `${label(pending.account)} will no longer be able to open their organizer space and will see that access is suspended. Nothing is erased: activities, games and quizzes stay in place, and you can restore access at any time from this page.`,
            )}
          </p>
        )}
      </ConfirmDialog>

      <DeleteAccountDialog
        account={pending?.type === "delete" ? pending.account : undefined}
        name={pending?.type === "delete" ? label(pending.account) : ""}
        onClose={() => setPending(undefined)}
        onDelete={async (account) => {
          const result = await adminAction("delete_account", {
            userId: account.id,
          });
          await refresh();
          const until = date(result.account?.eraseAt);
          notice({
            text: until
              ? t(
                  `Compte supprimé : ${label(account)}. Restaurable jusqu’au ${until}.`,
                  `Account deleted: ${label(account)}. Restorable until ${until}.`,
                )
              : t(
                  `Compte supprimé : ${label(account)}.`,
                  `Account deleted: ${label(account)}.`,
                ),
            tone: "success",
          });
        }}
      />

      <ConfirmDialog
        open={pending?.type === "cancel-invite"}
        title={t(
          "Annuler l’ajout de ce compte ?",
          "Cancel adding this account?",
        )}
        confirm={t("Annuler l’ajout", "Cancel the addition")}
        onClose={() => setPending(undefined)}
        onConfirm={async () => {
          if (pending?.type !== "cancel-invite") return;
          await adminAction("cancel_invite", { email: pending.invite.email });
          setOutcome(undefined);
          await refresh();
          notice({
            text: t("Ajout annulé.", "Addition cancelled."),
            tone: "info",
          });
        }}
      >
        {pending?.type === "cancel-invite" && (
          <p>
            {t(
              `${pending.invite.email} n’aura plus d’accès direct. Si cette personne crée un compte plus tard, sa demande passera par la file d’attente.`,
              `${pending.invite.email} will no longer get direct access. If this person creates an account later, their request goes through the queue.`,
            )}
          </p>
        )}
      </ConfirmDialog>

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        onInvited={async (invite, opened, mail) => {
          setOutcome({
            kind: "invited",
            data: { ...invite, locale: "fr" },
            text: opened
              ? t(
                  `Un compte existait déjà pour ${invite.email} : son espace organisateur est ouvert.`,
                  `An account already existed for ${invite.email}: its organizer space is open.`,
                )
              : t(
                  `Compte ajouté pour ${invite.name}. En se connectant avec ${invite.email}, cette personne entrera directement dans son espace, sans passer par la file d’attente.`,
                  `Account added for ${invite.name}. By signing in with ${invite.email}, this person goes straight to their space, without the queue.`,
                ),
            mail,
          });
          await refresh();
          if (!opened) choose("invites");
        }}
      />
    </Shell>
  );
}

function OutcomeNotice({
  outcome,
  onClose,
}: {
  outcome: Outcome;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const mail = preparedMail(outcome.kind, outcome.data);
  const who = outcome.data.email || outcome.data.name;
  const ref = useRef<HTMLDivElement>(null);
  // "Send the message again" sits far down the list; bring the message into view.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [outcome]);
  return (
    <div className="notice org-admin-outcome" role="status" ref={ref}>
      <p>
        {outcome.text}{" "}
        {outcome.mail === "sent"
          ? t(
              `Le message est parti vers ${who}.`,
              `The message was sent to ${who}.`,
            )
          : mail
            ? t(
                "Aucun e-mail n’est parti : la personne ne saura rien tant que vous ne lui aurez pas envoyé le message ci-dessous.",
                "No email was sent: the person will not know until you send them the message below.",
              )
            : t(
                "Aucune adresse n’est connue pour ce compte : prévenez la personne par un autre moyen.",
                "No address is known for this account: let the person know another way.",
              )}
      </p>
      <button
        type="button"
        className="org-icon-button"
        aria-label={t("Masquer ce message", "Hide this message")}
        onClick={onClose}
      >
        <X size={18} />
      </button>
      {outcome.mail === "manual" && mail && outcome.data.email && (
        <PreparedMail to={outcome.data.email} mail={mail} />
      )}
    </div>
  );
}

/** The message to send by hand: readable, copyable, and openable in Gmail or in
 * the administrator's own mail client. */
function PreparedMail({ to, mail }: { to: string; mail: AccountMail }) {
  const { t } = useLocale();
  return (
    <section
      className="org-mail"
      aria-label={t("Message préparé", "Prepared message")}
    >
      <dl className="org-mail-head">
        <div>
          <dt>{t("À", "To")}</dt>
          <dd>
            <bdi>{to}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t("Objet", "Subject")}</dt>
          <dd>{mail.subject}</dd>
        </div>
      </dl>
      <p className="org-mail-body">{mail.text}</p>
      <div className="org-row-actions">
        <a
          className="button"
          href={gmailLink(to, mail)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Mail size={17} />
          {t("Ouvrir dans Gmail", "Open in Gmail")}
        </a>
        <CopyValue
          value={mail.text}
          label={t("Copier le texte", "Copy the text")}
        />
        <a className="org-mail-other" href={accountMailLink(to, mail)}>
          {t("Autre messagerie", "Other mail app")}
        </a>
      </div>
    </section>
  );
}

/** A native dialog with a form: shows while `open`, closes on Escape unless busy. */
function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return ref;
}

function RefuseDialog({
  request,
  onClose,
  onRefuse,
}: {
  request?: AdminRequest;
  onClose: () => void;
  onRefuse: (request: AdminRequest, reason: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const dialog = useDialog(Boolean(request));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    if (request) {
      setReason("");
      setError(undefined);
    }
  }, [request]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!request || busy) return;
    setBusy(true);
    setError(undefined);
    onRefuse(request, reason.trim())
      .then(onClose)
      .catch(setError)
      .finally(() => setBusy(false));
  };
  return (
    <dialog
      ref={dialog}
      className="org-dialog small"
      aria-labelledby="refuse-title"
      onClose={() => !busy && onClose()}
      onCancel={(event) => busy && event.preventDefault()}
    >
      <form className="org-dialog-body" onSubmit={submit}>
        <header className="org-dialog-head">
          <div>
            <h2 id="refuse-title">
              {t("Refuser cette demande ?", "Refuse this request?")}
            </h2>
            <div className="org-dialog-text">
              <p>
                {t(
                  `${request?.name ?? ""} recevra un message de refus. Vous pourrez encore accepter la demande plus tard depuis l’onglet Refusées.`,
                  `${request?.name ?? ""} will receive a refusal message. You can still accept the request later from the Refused tab.`,
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="org-icon-button"
            aria-label={t("Fermer", "Close")}
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <label className="field">
          <span>
            {t(
              "Motif transmis au demandeur (facultatif)",
              "Reason given to the applicant (optional)",
            )}
          </span>
          <textarea
            rows={3}
            maxLength={300}
            value={reason}
            disabled={busy}
            placeholder={t(
              "Par exemple : Joumble est réservé pour l’instant aux formateurs du réseau.",
              "For example: Joumble is reserved for the network’s trainers for now.",
            )}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {Boolean(error) && <ErrorNotice error={error} />}
        <div className="org-dialog-actions">
          <Button className="secondary" disabled={busy} onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button type="submit" className="danger" disabled={busy}>
            {busy
              ? t("Un instant…", "One moment…")
              : t("Refuser la demande", "Refuse the request")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

function DeleteAccountDialog({
  account,
  name,
  onClose,
  onDelete,
}: {
  account?: AdminAccount;
  name: string;
  onClose: () => void;
  onDelete: (account: AdminAccount) => Promise<void>;
}) {
  const { t } = useLocale();
  const date = useDateFormat();
  const until = date(new Date(Date.now() + RETENTION_MS).toISOString());
  // The name opens the sentence; "le compte sans adresse" needs its capital there.
  const who = name.charAt(0).toLocaleUpperCase() + name.slice(1);
  const content =
    account?.activities === undefined
      ? ""
      : t(
          ` (${account.activities} activités, ${account.games} parties, ${account.quizzes} quiz)`,
          ` (${account.activities} activities, ${account.games} games, ${account.quizzes} quizzes)`,
        );
  return (
    <ConfirmDialog
      open={Boolean(account)}
      danger
      title={t("Supprimer ce compte ?", "Delete this account?")}
      confirm={t("Supprimer le compte", "Delete the account")}
      onClose={onClose}
      onConfirm={() => (account ? onDelete(account) : Promise.resolve())}
    >
      <p>
        {t(
          `${who} perd l’accès tout de suite. Le compte et son contenu${content} restent restaurables depuis le filtre Supprimés jusqu’au ${until}.`,
          `${who} loses access right away. The account and its content${content} stay restorable from the Deleted filter until ${until}.`,
        )}
      </p>
      <p>
        {t(
          "Passé cette date, tout est effacé définitivement, y compris les espaces de quiz que ce compte possède : leurs membres en perdent l’accès.",
          "After that date, everything is erased for good, including the quiz spaces this account owns: their members lose access to them.",
        )}
      </p>
    </ConfirmDialog>
  );
}

function InviteDialog({
  open,
  onClose,
  onInvited,
}: {
  open: boolean;
  onClose: () => void;
  onInvited: (
    invite: AdminInvite,
    opened: boolean,
    mail: "sent" | "manual",
  ) => Promise<void>;
}) {
  const { t } = useLocale();
  const dialog = useDialog(open);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    if (open) {
      setEmail("");
      setName("");
      setOrganisation("");
      setError(undefined);
    }
  }, [open]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(undefined);
    adminAction("invite", {
      email: email.trim(),
      name: name.trim(),
      organisation: organisation.trim(),
    })
      .then(async (result) => {
        const invite = result.invite ?? {
          email: email.trim(),
          name: name.trim(),
          organisation: organisation.trim(),
          createdAt: new Date().toISOString(),
        };
        await onInvited(
          invite,
          Boolean(result.opened),
          result.mail ?? "manual",
        );
        onClose();
      })
      .catch((e) =>
        setError(
          e instanceof ApiError && e.code === "conflict_account"
            ? new ApiError("conflict_account_invited", 409)
            : e,
        ),
      )
      .finally(() => setBusy(false));
  };
  return (
    <dialog
      ref={dialog}
      className="org-dialog small"
      aria-labelledby="invite-title"
      onClose={() => !busy && onClose()}
      onCancel={(event) => busy && event.preventDefault()}
    >
      <form className="org-dialog-body" onSubmit={submit}>
        <header className="org-dialog-head">
          <div>
            <h2 id="invite-title">
              {t("Ajouter un compte", "Add an account")}
            </h2>
            <div className="org-dialog-text">
              <p>
                {t(
                  "La personne crée son compte avec cette adresse et entre directement dans son espace, sans passer par la file d’attente. Si un compte existe déjà avec cette adresse, il est ouvert tout de suite.",
                  "The person creates an account with this address and goes straight to their space, without the queue. If an account already exists with this address, it opens right away.",
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="org-icon-button"
            aria-label={t("Fermer", "Close")}
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <Field
          label={t("Adresse e-mail", "Email address")}
          type="email"
          required
          autoComplete="off"
          placeholder={t("nom@organisation.org", "name@organisation.org")}
          value={email}
          disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label={t("Nom et prénom", "Full name")}
          required
          maxLength={80}
          autoComplete="off"
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
        <Field
          label={t("Organisation (facultatif)", "Organisation (optional)")}
          maxLength={120}
          autoComplete="off"
          value={organisation}
          disabled={busy}
          onChange={(e) => setOrganisation(e.target.value)}
        />
        {Boolean(error) && <ErrorNotice error={error} />}
        <div className="org-dialog-actions">
          <Button className="secondary" disabled={busy} onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button
            type="submit"
            disabled={busy || !email.trim() || !name.trim()}
          >
            {busy
              ? t("Un instant…", "One moment…")
              : t("Ajouter le compte", "Add the account")}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
