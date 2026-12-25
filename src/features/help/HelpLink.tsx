import { lazy, Suspense, useSyncExternalStore, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import "./help-link.css";

const HelpPanel = lazy(() => import("./HelpPanel.tsx"));

export interface HelpTarget {
  article: string;
  section?: string;
}

// One panel per page, opened from anywhere without wrapping the app in a provider.
let current: HelpTarget | undefined;
let opened = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
export function openHelp(target: HelpTarget) {
  current = target;
  opened = true;
  emit();
}
export function closeHelp() {
  current = undefined;
  emit();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Shows a help article in a side panel over the current page, so that reading
 * the help never costs a draft, a console or a seat in a game. Mounted once,
 * inside the router; the panel's code loads at the first opening.
 */
export function HelpHost() {
  const target = useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
  if (!opened) return null;
  return (
    <Suspense fallback={null}>
      <HelpPanel target={target} onNavigate={openHelp} onClose={closeHelp} />
    </Suspense>
  );
}

/**
 * Contextual link to the article that explains the control it sits next to.
 * Without `children`, it is a small round button named for screen readers.
 */
export function HelpLink({
  article,
  section,
  label,
  children,
  className = "",
}: HelpTarget & {
  /** What the article explains, for the accessible name: « Aide : jokers ». */
  label: string;
  children?: ReactNode;
  className?: string;
}) {
  const { t } = useLocale();
  const name = t("Aide : ", "Help: ") + label;
  return (
    <a
      className={(
        "help-link " +
        (children ? "" : "is-icon ") +
        className
      ).trim()}
      href={"/aide/" + article + (section ? "#" + section : "")}
      aria-label={children ? undefined : name}
      title={children ? undefined : name}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        openHelp({ article, section });
      }}
    >
      <CircleHelp size={children ? 16 : 18} aria-hidden="true" />
      {children}
    </a>
  );
}
