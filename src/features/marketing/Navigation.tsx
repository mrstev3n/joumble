import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { armSound, hoverSound, useFoldSound } from "../../lib/sound.ts";
import { Link, NavLink } from "react-router";
import { ChevronDown, Menu, User } from "lucide-react";
import { routes } from "./site.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { useSignedIn } from "../../lib/signed-in.ts";
import { Logo, BRAND_NAME } from "../../ui/Logo.tsx";

export function MarketingBrand({ small = false }: { small?: boolean }) {
  return (
    <Link
      className={"mk-brand" + (small ? " mk-brand-small" : "")}
      to="/"
      aria-label={BRAND_NAME}
    >
      <Logo size={28} decorative />
    </Link>
  );
}
export function followSection(event: MouseEvent<HTMLAnchorElement>) {
  const id = event.currentTarget.hash.slice(1);
  const target = document.getElementById(id);
  if (
    !target ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  history.replaceState(null, "", `#${id}`);
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: "instant", block: "start" });
}
export function MarketingLanguages() {
  const { locale, setLocale, t } = useLocale();
  return (
    <div
      className="mk-languages"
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
/** The round mark that tells a signed-in organizer the link leads to their space. */
export function AccountBadge() {
  return (
    <span className="mk-account-badge" aria-hidden="true">
      <User size={14} strokeWidth={1.75} />
    </span>
  );
}
/** « À propos » menu: the two information pages, then the language switch. */
function AboutMenu({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  useFoldSound(open);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    root.current?.addEventListener("keydown", escape);
    const node = root.current;
    return () => {
      document.removeEventListener("pointerdown", outside);
      node?.removeEventListener("keydown", escape);
    };
  }, [open]);
  const follow = () => {
    setOpen(false);
    onNavigate();
  };
  return (
    <div className="mk-about" ref={root} data-open={open || undefined}>
      <button
        ref={button}
        type="button"
        className="mk-about-toggle"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
      >
        {t("À propos", "About")}
        <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <div className="mk-about-menu" id={menuId} hidden={!open}>
        <Link to={routes.about} onClick={follow}>
          <strong>{t("À propos de Joumble", "About Joumble")}</strong>
          <span>
            {t(
              "Ce que permet Joumble et comment s’en servir",
              "What Joumble does and how to use it",
            )}
          </span>
        </Link>
        <Link to={routes.contact} onClick={follow}>
          <strong>{t("Contact", "Contact")}</strong>
          <span>
            {t(
              "Une question, un compte, une suggestion",
              "A question, an account, a suggestion",
            )}
          </span>
        </Link>
        <div className="mk-about-language">
          <strong>{t("Langue", "Language")}</strong>
          <MarketingLanguages />
        </div>
      </div>
    </div>
  );
}
export default function MarketingNavigation() {
  const { t } = useLocale();
  const signedIn = useSignedIn();
  const [menu, setMenu] = useState<"closed" | "open" | "closing">("closed");
  const open = menu === "open";
  useFoldSound(open);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const hovered = useRef<Element | null>(null);
  useEffect(() => armSound("organizer"), []);
  const clearClose = () => {
    if (closeTimer.current !== undefined) clearTimeout(closeTimer.current);
    closeTimer.current = undefined;
  };
  const closeMenu = () => {
    if (menu === "closed") return;
    clearClose();
    if (panel.current) panel.current.inert = true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMenu("closed");
      return;
    }
    setMenu("closing");
    const duration =
      parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--dropdown-close-dur",
        ),
      ) || 150;
    closeTimer.current = setTimeout(() => {
      setMenu("closed");
      closeTimer.current = undefined;
    }, duration);
  };
  const openMenu = () => {
    clearClose();
    if (panel.current) panel.current.inert = false;
    setMenu("open");
  };
  useEffect(() => () => clearClose(), []);
  useEffect(() => {
    const media = matchMedia("(min-width: 1000px)");
    if (panel.current) panel.current.inert = !media.matches && !open;
    const change = () => {
      clearClose();
      if (media.matches) {
        if (document.activeElement === toggle.current)
          panel.current?.querySelector<HTMLElement>("a")?.focus();
      } else if (panel.current?.contains(document.activeElement)) {
        toggle.current?.focus();
      }
      setMenu("closed");
      if (panel.current) panel.current.inert = !media.matches;
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [open]);
  return (
    <header
      className="mk-header"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          closeMenu();
          toggle.current?.focus();
        }
      }}
    >
      <div className="mk-nav-shell">
        <MarketingBrand />
        <button
          ref={toggle}
          className="mk-menu-toggle"
          type="button"
          aria-controls="marketing-navigation"
          aria-expanded={open}
          onClick={() => {
            if (open) closeMenu();
            else openMenu();
          }}
        >
          {open
            ? t("Fermer le menu", "Close menu")
            : t("Ouvrir le menu", "Open menu")}
          <Menu size={17} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <nav
          ref={panel}
          id="marketing-navigation"
          className={
            "mk-nav t-dropdown" +
            (menu === "open"
              ? " is-open"
              : menu === "closing"
                ? " is-closing"
                : "")
          }
          data-origin="top-right"
          aria-label={t("Navigation principale", "Main navigation")}
          onPointerOver={(event) => {
            // Text links and the About toggle sound on hover; the two buttons
            // (Rejoindre, Se connecter) sound only when pressed.
            const link = (event.target as Element).closest(
              "a:not(.mk-join-nav, .mk-organizer-nav), .mk-about-toggle",
            );
            if (link === hovered.current) return;
            hovered.current = link;
            if (link) hoverSound(event);
          }}
          onPointerLeave={() => (hovered.current = null)}
        >
          <div className="mk-page-links">
            {(
              [
                [routes.howItWorks, t("Fonctionnement", "How it works")],
                [routes.useCases, t("Cas d’utilisation", "Use cases")],
                [routes.questions, t("Questions", "Questions")],
              ] as const
            ).map(([to, label]) => (
              <NavLink key={to} to={to} onClick={closeMenu}>
                {label}
              </NavLink>
            ))}
            <AboutMenu onNavigate={closeMenu} />
          </div>
          <div className="mk-access-links">
            <Link className="mk-join-nav" to="/join" onClick={closeMenu}>
              {t("Rejoindre", "Join a game")}
            </Link>
            {signedIn ? (
              <Link
                className="mk-organizer-nav mk-account-nav"
                to="/app"
                onClick={closeMenu}
              >
                <AccountBadge />
                {t("Mon espace", "My space")}
              </Link>
            ) : (
              <Link
                className="mk-organizer-nav"
                to="/login"
                onClick={closeMenu}
              >
                {t("Se connecter", "Sign in")}
              </Link>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
