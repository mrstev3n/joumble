import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import {
  ChartNoAxesColumn,
  Cloud,
  FileQuestion,
  MoreHorizontal,
  Swords,
  X,
} from "lucide-react";
import { useFoldSound } from "../../lib/sound.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, ErrorNotice } from "../../ui/components.tsx";
import { useKeepInView } from "../../ui/keep-in-view.ts";
import type { ItemKind, ItemStatus } from "./data.ts";

export function PageHead({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children?: ReactNode;
}) {
  return (
    <header className="org-page-head">
      <div>
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </div>
      {children && <div className="org-page-actions">{children}</div>}
    </header>
  );
}

export function StatusChip({ status }: { status: ItemStatus }) {
  const { t } = useLocale();
  const label = {
    live: t("En cours", "Live"),
    ready: t("Prête", "Ready"),
    draft: t("Brouillon", "Draft"),
    archived: t("Archivée", "Archived"),
  }[status];
  return <span className={"org-status " + status}>{label}</span>;
}

export function KindIcon({ kind }: { kind: ItemKind }) {
  return (
    <span className={"org-kind " + kind} aria-hidden="true">
      {kind === "quiz" ? (
        <FileQuestion size={18} />
      ) : kind === "wordcloud" ? (
        <Cloud size={18} />
      ) : kind === "poll" ? (
        <ChartNoAxesColumn size={18} />
      ) : (
        <Swords size={18} />
      )}
    </span>
  );
}

/** The name of each format, as the lists and filters write it. */
export function kindName(
  kind: ItemKind,
  t: (fr: string, en: string) => string,
) {
  return {
    challenge: t("Défis", "Challenges"),
    quiz: t("Quiz", "Quiz"),
    wordcloud: t("Nuage de mots", "Word cloud"),
    poll: t("Sondage", "Poll"),
  }[kind];
}
export function useKindLabel() {
  const { t } = useLocale();
  return (kind: ItemKind) => kindName(kind, t);
}

export function useDateFormat() {
  const { locale } = useLocale();
  return (iso: string | null | undefined, withTime = false) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-GB", {
      day: "numeric",
      month: "short",
      ...(date.getFullYear() !== new Date().getFullYear()
        ? { year: "numeric" }
        : {}),
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    }).format(date);
  };
}

/** Secondary row actions, behind one button so the row stays readable. */
export function RowMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useFoldSound(open);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useKeepInView(menu, open);
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div className="org-more" ref={box}>
      <button
        type="button"
        className="org-icon-button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreHorizontal size={19} />
      </button>
      {open && (
        <div ref={menu} className="org-popover" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * Rows standing in for a list that has never loaded on this device: the page
 * keeps its shape instead of a bare "Loading…".
 */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  const { t } = useLocale();
  return (
    <div className="org-table-wrap org-skeleton" aria-busy="true">
      <span className="sr-only" role="status">
        {t("Chargement…", "Loading…")}
      </span>
      {Array.from({ length: rows }, (_, i) => (
        <div className="org-skeleton-row" key={i} aria-hidden="true">
          <span className="org-skeleton-icon" />
          <span className="org-skeleton-lines">
            <span style={{ width: `${48 - ((i * 7) % 20)}%` }} />
            <span style={{ width: "22%" }} />
          </span>
          <span className="org-skeleton-tail" />
        </div>
      ))}
    </div>
  );
}

/**
 * A row action reduced to its icon: the name stays readable on hover and focus,
 * and is what assistive technology announces.
 */
export function IconAction({
  label,
  to,
  primary,
  disabled,
  onClick,
  children,
}: {
  label: string;
  to?: string;
  primary?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const className = "org-row-icon" + (primary ? " primary" : "");
  return to ? (
    <Link className={className} to={to} aria-label={label} data-tip={label}>
      {children}
    </Link>
  ) : (
    <button
      type="button"
      className={className}
      aria-label={label}
      data-tip={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** A confirmation that names what changes and whether it can be undone. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirm,
  danger,
  disabled,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirm: string;
  danger?: boolean;
  /** Holds the confirm button until the dialog's own condition is met. */
  disabled?: boolean;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      setError(undefined);
      node.showModal();
    }
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="org-dialog small"
      aria-labelledby="confirm-title"
      onClose={() => !busy && onClose()}
      onCancel={(event) => busy && event.preventDefault()}
    >
      <div className="org-dialog-body">
        <header className="org-dialog-head">
          <div>
            <h2 id="confirm-title">{title}</h2>
            <div className="org-dialog-text">{children}</div>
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
        {Boolean(error) && <ErrorNotice error={error} />}
        <div className="org-dialog-actions">
          <Button className="secondary" disabled={busy} onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button
            className={danger ? "danger" : ""}
            disabled={busy || disabled}
            onClick={() => {
              setBusy(true);
              setError(undefined);
              onConfirm()
                .then(() => {
                  setBusy(false);
                  onClose();
                })
                .catch((e) => {
                  setBusy(false);
                  setError(e);
                });
            }}
          >
            {busy ? t("Un instant…", "One moment…") : confirm}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
