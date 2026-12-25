import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import {
  Archive,
  Bell,
  ClipboardCheck,
  Inbox,
  Trophy,
  UserPlus,
  CircleHelp,
  History,
  LayoutDashboard,
  LayoutTemplate,
  Images,
  Library,
  LogOut,
  Menu,
  Play,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { logout } from "../../lib/client.ts";
import {
  adminOverview,
  useProfile,
  type AdminAccount,
} from "../../lib/account.ts";
import { Brand, Button, Languages, LocalNotice } from "../../ui/components.tsx";
import { matchesCatalogue } from "../organizer-flow/catalogue.ts";
import {
  catalog,
  editUrl,
  gameList,
  gameUrl,
  useOrganizerData,
} from "./data.ts";
import { templates } from "./templates.ts";
import { NewActivityDialog } from "./NewActivity.tsx";
import { kindName } from "./ui.tsx";
import { NoticeProvider } from "./Undo.tsx";
import {
  armSound,
  hoverSound,
  playSound,
  useFoldSound,
} from "../../lib/sound.ts";
import {
  markAllRead,
  markRead,
  noticeUrl,
  refreshNotifications,
  useNotifications,
  type Notice,
} from "./notifications.ts";
import "./space.css";

const NewActivity = createContext<() => void>(() => {});
/** Opens the format choice from anywhere inside the organizer space. */
export const useNewActivity = () => useContext(NewActivity);
/**
 * The « Nouvelle activité » button of a page. It reads the opener where it is
 * rendered, inside the Shell; a page that read it above the Shell would get
 * the empty default and the button would do nothing.
 */
export function NewActivityButton() {
  const { t } = useLocale();
  const create = useNewActivity();
  return (
    <Button onClick={create}>
      <Plus size={18} />
      {t("Nouvelle activité", "New activity")}
    </Button>
  );
}

function useDismiss(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [open, close, ref]);
}

export function Shell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  useFoldSound(menu);
  const [creating, setCreating] = useState(false);
  const route = useLocation();
  const profile = useProfile();
  useEffect(() => setMenu(false), [route.pathname, route.search]);
  useEffect(() => armSound("organizer"), []);
  // A new account request arriving while the page is open: one cue per batch, never on first load.
  const requests = useRef<number>();
  useEffect(() => {
    const count = profile?.pendingRequests;
    if (!profile?.admin || count === undefined) return;
    if (requests.current !== undefined && count > requests.current)
      playSound("request", "organizer");
    requests.current = count;
  }, [profile?.admin, profile?.pendingRequests]);
  // A new page starts at its top, unless the address points to an anchor.
  useEffect(() => {
    if (!route.hash) window.scrollTo(0, 0);
  }, [route.pathname, route.hash]);
  useEffect(() => {
    if (!menu) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [menu]);
  return (
    <NewActivity.Provider value={() => setCreating(true)}>
      <NoticeProvider>
        <LocalNotice />
        <div className={"org-shell" + (menu ? " menu-open" : "")}>
          <Sidebar
            onCreate={() => setCreating(true)}
            onClose={() => setMenu(false)}
          />
          {menu && (
            <div
              className="org-scrim"
              aria-hidden="true"
              onClick={() => setMenu(false)}
            />
          )}
          <div className="org-main">
            <TopBar onMenu={() => setMenu(true)} />
            <main className="org-content workspace" id="contenu" tabIndex={-1}>
              {children}
            </main>
          </div>
        </div>
        <NewActivityDialog open={creating} onClose={() => setCreating(false)} />
      </NoticeProvider>
    </NewActivity.Provider>
  );
}

function Sidebar({
  onCreate,
  onClose,
}: {
  onCreate: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const { pathname, search } = useLocation();
  const profile = useProfile();
  const pending = profile?.pendingRequests ?? 0;
  const legacyArchive = new URLSearchParams(search).get("archive") === "1";
  const hovered = useRef<Element | null>(null);
  const current = (path: string, exact = false) =>
    (exact ? pathname === path && !legacyArchive : pathname.startsWith(path))
      ? ("page" as const)
      : undefined;
  const editing =
    pathname.startsWith("/app/new") ||
    pathname.startsWith("/app/edit") ||
    pathname.startsWith("/app/quiz/new") ||
    pathname.startsWith("/app/quiz/edit");
  return (
    <aside
      className="org-sidebar"
      aria-label={t("Menu principal", "Main menu")}
    >
      <div className="org-sidebar-head">
        <Brand />
        <button
          type="button"
          className="org-icon-button org-sidebar-close"
          aria-label={t("Fermer le menu", "Close the menu")}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {profile && (
        <p className="org-sidebar-role">
          {profile.admin
            ? t("Espace super administrateur", "Super administrator space")
            : t("Espace organisateur", "Organizer space")}
        </p>
      )}
      <button
        type="button"
        className="button org-create"
        data-guide="new-activity"
        onClick={onCreate}
      >
        <Plus size={18} />
        {t("Nouvelle activité", "New activity")}
      </button>
      <nav
        className="org-nav"
        aria-label={t("Navigation organisateur", "Organizer navigation")}
        onPointerOver={(event) => {
          const link = (event.target as Element).closest("a");
          if (link && link !== hovered.current) {
            hovered.current = link;
            hoverSound(event);
          }
        }}
        onPointerLeave={() => (hovered.current = null)}
      >
        <Link to="/app" aria-current={current("/app", true)}>
          <LayoutDashboard size={18} />
          {t("Vue d’ensemble", "Overview")}
        </Link>
        <p className="org-nav-group">{t("Préparer", "Prepare")}</p>
        <Link
          to="/app/activites"
          aria-current={
            current("/app/activites") ?? (editing ? "page" : undefined)
          }
        >
          <Library size={18} />
          {t("Activités", "Activities")}
        </Link>
        <Link to="/app/modeles" aria-current={current("/app/modeles")}>
          <LayoutTemplate size={18} />
          {t("Modèles", "Templates")}
        </Link>
        <Link to="/app/mediatheque" aria-current={current("/app/mediatheque")}>
          <Images size={18} />
          {t("Médiathèque", "Media library")}
        </Link>
        <p className="org-nav-group">{t("Animer", "Run")}</p>
        <Link
          to="/app/parties"
          data-guide="nav-games"
          aria-current={
            current("/app/parties") ??
            current("/app/session") ??
            current("/app/quiz/prepare") ??
            current("/app/quiz/session")
          }
        >
          <Play size={18} />
          {t("Parties", "Games")}
        </Link>
        <p className="org-nav-group">{t("Suivre", "Follow up")}</p>
        <Link to="/app/journal" aria-current={current("/app/journal")}>
          <History size={18} />
          {t("Journal", "Log")}
        </Link>
        <Link
          to="/app/archives"
          aria-current={
            current("/app/archives") ?? (legacyArchive ? "page" : undefined)
          }
        >
          <Archive size={18} />
          {t("Archives", "Archives")}
        </Link>
        <Link to="/aide" data-guide="nav-help">
          <CircleHelp size={18} />
          {t("Aide", "Help")}
        </Link>
        {/* Team, profile, language and sign-out live in the profile menu. */}
        {profile?.admin && (
          <p className="org-nav-group">{t("Compte", "Account")}</p>
        )}
        {profile?.admin && (
          <Link to="/app/admin" aria-current={current("/app/admin")}>
            <ShieldCheck size={18} />
            {t("Administration", "Administration")}
            {pending > 0 && (
              <span
                className="org-count"
                aria-label={t(
                  `${pending} ${pending === 1 ? "demande" : "demandes"} en attente`,
                  `${pending} pending ${pending === 1 ? "request" : "requests"}`,
                )}
              >
                {pending}
              </span>
            )}
          </Link>
        )}
      </nav>
    </aside>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { t } = useLocale();
  return (
    <header className="org-topbar">
      <button
        type="button"
        className="org-icon-button org-menu-button"
        aria-label={t("Ouvrir le menu", "Open the menu")}
        onClick={onMenu}
      >
        <Menu size={20} />
      </button>
      <GlobalSearch />
      <div className="org-topbar-tools">
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  );
}

interface Result {
  key: string;
  group: string;
  label: string;
  detail: string;
  to: string;
}

function GlobalSearch() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const data = useOrganizerData();
  const profile = useProfile();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [accounts, setAccounts] = useState<AdminAccount[]>();
  const [help, setHelp] = useState<typeof import("../help/articles.ts")>();
  useDismiss(box, open, () => setOpen(false));
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing =
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (
        ((event.key === "k" || event.key === "K") &&
          (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !typing)
      ) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    if (!q) return [];
    const found: Result[] = [];
    const add = (items: Result[]) => found.push(...items.slice(0, 6));
    const status = {
      live: t("En cours", "Live"),
      ready: t("Prête", "Ready"),
      draft: t("Brouillon", "Draft"),
      archived: t("Archivée", "Archived"),
    };
    add(
      catalog(data)
        .filter((item) =>
          matchesCatalogue(q, item.title || "Sans nom", item.description),
        )
        .map((item) => ({
          key: item.key,
          group: t("Activités", "Activities"),
          label: item.title || t("Sans nom", "Untitled"),
          detail: kindName(item.kind, t) + " · " + status[item.status],
          to: item.status === "archived" ? "/app/archives" : editUrl(item),
        })),
    );
    add(
      gameList(data)
        .filter((game) => matchesCatalogue(q, game.title, game.code))
        .map((game) => ({
          key: "game:" + game.key,
          group: t("Parties", "Games"),
          label: game.title || t("Partie sans titre", "Untitled game"),
          detail: game.code + (game.live ? " · " + t("en cours", "live") : ""),
          to: game.archived ? "/app/archives" : gameUrl(game),
        })),
    );
    add(
      templates
        .filter((tpl) =>
          matchesCatalogue(q, tpl.title[locale], tpl.summary[locale]),
        )
        .map((tpl) => ({
          key: "template:" + tpl.id,
          group: t("Modèles", "Templates"),
          label: tpl.title[locale],
          detail:
            tpl.kind === "quiz"
              ? t("Modèle de quiz", "Quiz template")
              : t("Modèle de défis", "Challenge template"),
          to: "/app/modeles?modele=" + tpl.id,
        })),
    );
    if (accounts)
      add(
        accounts
          .filter((a) =>
            matchesCatalogue(
              q,
              a.name ?? "",
              a.email ?? "",
              a.organisation ?? "",
            ),
          )
          .map((a) => ({
            key: "account:" + a.id,
            group: t("Comptes", "Accounts"),
            label: a.name || a.email || t("Compte sans nom", "Unnamed account"),
            detail: a.email ?? t("Adresse inconnue", "Unknown address"),
            to: "/app/admin?compte=" + a.id,
          })),
      );
    const pages: [string, string, string][] = [
      [t("Vue d’ensemble", "Overview"), "/app", ""],
      [t("Activités", "Activities"), "/app/activites", ""],
      [t("Modèles", "Templates"), "/app/modeles", ""],
      [t("Médiathèque", "Media library"), "/app/mediatheque", ""],
      [t("Parties", "Games"), "/app/parties", ""],
      [t("Journal", "Log"), "/app/journal", ""],
      [t("Archives", "Archives"), "/app/archives", ""],
      [t("Équipe quiz", "Quiz team"), "/app/equipe", ""],
      [
        t("Centre d’aide", "Help center"),
        "/aide",
        t("aide, guides, mode d’emploi", "help, guides, how to"),
      ],
      [
        t("Profil et préférences", "Profile and preferences"),
        "/app/profil",
        t(
          "e-mail, sons, langue, mot de passe",
          "email, sounds, language, password",
        ),
      ],
      ...(profile?.admin
        ? [
            [
              t("Administration", "Administration"),
              "/app/admin",
              t("comptes, demandes", "accounts, requests"),
            ] as [string, string, string],
          ]
        : []),
    ];
    if (help)
      add(
        help.articles
          .filter((article) => help.matchesArticle(q, article, locale))
          .map((article) => ({
            key: "help:" + article.slug,
            group: t("Aide", "Help"),
            label: article.title[locale],
            detail: article.summary[locale],
            to: "/aide/" + article.slug,
          })),
      );
    add(
      pages
        .filter(([label, , keywords]) => matchesCatalogue(q, label, keywords))
        .map(([label, to]) => ({
          key: "page:" + to,
          group: t("Pages", "Pages"),
          label,
          detail: "",
          to,
        })),
    );
    return found;
  }, [query, data, accounts, help, locale, profile?.admin, t]);
  useEffect(() => setActive(0), [query]);
  const go = (result: Result) => {
    setOpen(false);
    setQuery("");
    input.current?.blur();
    navigate(result.to);
  };
  const shown = open && query.trim().length > 0;
  return (
    <div className="org-search" ref={box}>
      <Search size={18} aria-hidden="true" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={
          shown && results[active] ? listId + "-" + active : undefined
        }
        aria-label={t("Rechercher dans Joumble", "Search Joumble")}
        placeholder={t(
          "Rechercher une activité, une partie, un code, un modèle…",
          "Search an activity, a game, a code, a template…",
        )}
        value={query}
        onFocus={() => {
          setOpen(true);
          if (!help)
            void import("../help/articles.ts").then(setHelp, () => undefined);
          if (profile?.admin && !accounts)
            void adminOverview()
              .then((o) => setAccounts(o.accounts))
              .catch(() => setAccounts([]));
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault();
            go(results[active]);
          } else if (e.key === "Escape") {
            setQuery("");
            setOpen(false);
          }
        }}
      />
      <kbd className="org-search-key" aria-hidden="true">
        /
      </kbd>
      {shown && (
        <div className="org-popover org-search-results">
          {results.length ? (
            <ul
              id={listId}
              role="listbox"
              aria-label={t("Résultats", "Results")}
            >
              {results.map((result, index) => (
                <li key={result.key} role="presentation">
                  {(index === 0 ||
                    results[index - 1].group !== result.group) && (
                    <span className="org-search-group" aria-hidden="true">
                      {result.group}
                    </span>
                  )}
                  <button
                    type="button"
                    role="option"
                    id={listId + "-" + index}
                    aria-selected={index === active}
                    tabIndex={-1}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(result)}
                  >
                    <span>{result.label}</span>
                    {result.detail && <small>{result.detail}</small>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="org-search-empty" id={listId} role="status">
              {t(
                "Aucun résultat pour cette recherche.",
                "No results for this search.",
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

type NoticeFilter = "all" | "unread" | "requests";
const noticeIcons = {
  account: ShieldCheck,
  invite: UserPlus,
  member: Users,
  review: ClipboardCheck,
  proofs: Inbox,
  finished: Trophy,
};

function Notifications() {
  const { t, locale } = useLocale();
  const { items, failed } = useNotifications();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<NoticeFilter>("all");
  useFoldSound(open);
  useDismiss(box, open, () => setOpen(false));
  const all = items ?? [];
  const unread = all.filter((n) => !n.read);
  const shown =
    filter === "unread"
      ? unread
      : filter === "requests"
        ? all.filter((n) => n.request)
        : all;
  const count = unread.length;
  const proofs = (n: number) =>
    t(
      `${n} ${n === 1 ? "preuve" : "preuves"}`,
      `${n} ${n === 1 ? "proof" : "proofs"}`,
    );
  const label = (n: Notice) => {
    switch (n.kind) {
      case "account":
        return t(
          `${n.title}${n.detail ? ` (${n.detail})` : ""} demande un compte organisateur`,
          `${n.title}${n.detail ? ` (${n.detail})` : ""} asks for an organizer account`,
        );
      case "invite":
        return t(
          `Invitation à rejoindre l’espace quiz « ${n.title} »`,
          `Invitation to join the quiz space “${n.title}”`,
        );
      case "member":
        return t(
          `${n.detail || "Un membre"} a rejoint l’espace « ${n.title} »`,
          `${n.detail || "Someone"} joined the space “${n.title}”`,
        );
      case "review":
        return n.count
          ? t(
              `« ${n.title} » : temps écoulé, ${proofs(n.count)} à corriger`,
              `“${n.title}”: time is up, ${proofs(n.count)} to review`,
            )
          : t(
              `« ${n.title} » : temps écoulé, la partie peut être close`,
              `“${n.title}”: time is up, the game can be closed`,
            );
      case "proofs":
        return t(
          `« ${n.title} » : ${proofs(n.count ?? 0)} en attente de correction`,
          `“${n.title}”: ${proofs(n.count ?? 0)} waiting for review`,
        );
      default:
        return t(
          `« ${n.title} » est terminée, les résultats sont prêts`,
          `“${n.title}” is over, the results are ready`,
        );
    }
  };
  const ago = (at: string) => {
    const minutes = Math.round((Date.parse(at) - Date.now()) / 60000);
    if (!Number.isFinite(minutes)) return "";
    if (minutes > -1) return t("À l’instant", "Just now");
    const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    if (minutes > -60) return format.format(minutes, "minute");
    if (minutes > -1440) return format.format(Math.round(minutes / 60), "hour");
    return format.format(Math.round(minutes / 1440), "day");
  };
  return (
    <div className="org-tool" ref={box}>
      <button
        type="button"
        className="org-icon-button"
        aria-expanded={open}
        aria-label={
          count
            ? t(
                `Notifications, ${count} non ${count === 1 ? "lue" : "lues"}`,
                `Notifications, ${count} unread`,
              )
            : t("Notifications", "Notifications")
        }
        onClick={() => {
          if (!open) void refreshNotifications(true);
          setOpen(!open);
        }}
      >
        <Bell size={19} />
        {count > 0 && <span className="org-dot">{count}</span>}
      </button>
      {open && (
        <div
          className="org-popover org-notifications"
          role="region"
          aria-label={t("Notifications", "Notifications")}
        >
          <div className="org-notifications-head">
            <p className="org-popover-title">
              {t("Notifications", "Notifications")}
            </p>
            <button
              type="button"
              className="org-text-button"
              disabled={!count}
              onClick={() => void markAllRead()}
            >
              {t("Tout marquer comme lu", "Mark all as read")}
            </button>
          </div>
          <div
            className="org-tabs"
            role="group"
            aria-label={t("Filtrer les notifications", "Filter notifications")}
          >
            {(
              [
                ["all", t("Toutes", "All")],
                ["unread", t("Non lues", "Unread")],
                ["requests", t("Demandes", "Requests")],
              ] as [NoticeFilter, string][]
            ).map(([value, text]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {text}
                {value === "unread" && count > 0 && <span>{count}</span>}
              </button>
            ))}
          </div>
          {items === undefined ? (
            <p className="org-popover-empty" role="status">
              {failed
                ? t(
                    "Les notifications n’ont pas pu être lues. Rouvrez ce menu pour réessayer.",
                    "Notifications could not be loaded. Open this menu again to retry.",
                  )
                : t("Chargement…", "Loading…")}
            </p>
          ) : !shown.length ? (
            <p className="org-popover-empty">
              {filter === "unread"
                ? t("Tout est lu.", "Everything is read.")
                : filter === "requests"
                  ? t("Aucune demande en attente.", "No request waiting.")
                  : t(
                      "Rien à signaler pour le moment.",
                      "Nothing to report for now.",
                    )}
            </p>
          ) : (
            <ul>
              {shown.map((n) => {
                const Icon = noticeIcons[n.kind] ?? Bell;
                return (
                  <li key={n.key}>
                    <Link
                      to={noticeUrl(n)}
                      className={n.read ? undefined : "is-unread"}
                      onClick={() => {
                        void markRead(n.key);
                        setOpen(false);
                      }}
                    >
                      <Icon size={17} />
                      <span>
                        {label(n)}
                        <small>
                          {ago(n.at)}
                          {n.code ? " · " + n.code : ""}
                        </small>
                      </span>
                      {!n.read && (
                        <span className="org-unread">
                          <span className="sr-only">
                            {t("Non lue", "Unread")}
                          </span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { t } = useLocale();
  const profile = useProfile();
  const data = useOrganizerData();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useFoldSound(open);
  useDismiss(box, open, () => setOpen(false));
  const email = data.workspace?.settings.accountEmail ?? "";
  const name =
    profile?.request?.name ||
    email.split("@")[0] ||
    t("Mon compte", "My account");
  const initials =
    name
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "J";
  return (
    <div className="org-tool" ref={box}>
      <button
        type="button"
        className="org-avatar-button"
        aria-expanded={open}
        aria-label={t("Mon compte", "My account")}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span className="org-initials" aria-hidden="true">
          {initials}
        </span>
      </button>
      {open && (
        <div className="org-popover org-profile-menu">
          <div className="org-profile-id">
            <strong>{name}</strong>
            {email && <span>{email}</span>}
          </div>
          <Link to="/app/profil" onClick={() => setOpen(false)}>
            <Settings size={17} />
            {t("Profil et préférences", "Profile and preferences")}
          </Link>
          <Link to="/app/equipe" onClick={() => setOpen(false)}>
            <Users size={17} />
            {t("Équipe quiz", "Quiz team")}
          </Link>
          <Link to="/aide" onClick={() => setOpen(false)}>
            <CircleHelp size={17} />
            {t("Aide", "Help")}
          </Link>
          <div className="org-profile-language">
            <span>{t("Langue", "Language")}</span>
            <Languages />
          </div>
          <button
            type="button"
            onClick={() => void logout().then(() => location.assign("/login"))}
          >
            <LogOut size={17} />
            {t("Se déconnecter", "Sign out")}
          </button>
        </div>
      )}
    </div>
  );
}
