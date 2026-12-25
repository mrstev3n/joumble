import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { organizerStorage } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { useFoldSound } from "../../lib/sound.ts";

/** "⌘" on a Mac, "Ctrl" elsewhere: how the shortcuts are written. */
export const modKey = () =>
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
    ? "⌘"
    : "Ctrl+";

/**
 * Undo and redo over whole snapshots of the editor. Typing in one field is
 * one step: changes of the same group within a second join the last step.
 */
export function useEditHistory<S>(limit = 100) {
  const past = useRef<S[]>([]);
  const future = useRef<S[]>([]);
  const last = useRef<{ group?: string; at: number }>({ at: 0 });
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  /** Called with the state as it was, just before a change. */
  const record = useCallback(
    (before: S, group?: string) => {
      const now = Date.now();
      const joins =
        group !== undefined &&
        last.current.group === group &&
        now - last.current.at < 1000;
      last.current = { group, at: now };
      if (joins && past.current.length) return;
      past.current = [...past.current, before].slice(-limit);
      future.current = [];
      bump();
    },
    [limit],
  );
  const step = (from: S[], to: S[], current: S) => {
    const target = from.pop();
    if (target === undefined) return undefined;
    to.push(current);
    last.current = { at: 0 };
    bump();
    return target;
  };
  return {
    record,
    /** Returns the state to restore, or nothing when there is no step. */
    undo: (current: S) => step(past.current, future.current, current),
    redo: (current: S) => step(future.current, past.current, current),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    clear: () => {
      past.current = [];
      future.current = [];
      bump();
    },
  };
}

const RECOVERY = "joumble_recovery:";
interface RecoveryCopy<T> {
  at: string;
  value: T;
}
/**
 * A copy of unsaved work kept on this device, in case the page closes before
 * the organizer saves: like the recovery of a desktop application. It never
 * replaces saving; it is offered back when the same editor opens again.
 */
export function useRecoveryCopy<T>(key: string, value: T, dirty: boolean) {
  const serialized = JSON.stringify(value);
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => {
      try {
        organizerStorage()?.setItem(
          RECOVERY + key,
          JSON.stringify({ at: new Date().toISOString(), value }),
        );
      } catch {
        // A full storage keeps the page as the only copy.
      }
    }, 800);
    return () => window.clearTimeout(timer);
    // value is part of serialized.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, serialized, dirty]);
  return {
    read: (): RecoveryCopy<T> | undefined => {
      try {
        const raw = organizerStorage()?.getItem(RECOVERY + key);
        return raw ? (JSON.parse(raw) as RecoveryCopy<T>) : undefined;
      } catch {
        return undefined;
      }
    },
    clear: () => {
      try {
        organizerStorage()?.removeItem(RECOVERY + key);
      } catch {
        // Nothing was kept.
      }
    },
  };
}
// Signing out takes the recovery copies along, like the lists.
if (typeof window !== "undefined")
  window.addEventListener("joumble:signed-out", () => {
    for (const storage of [localStorage, sessionStorage])
      try {
        for (const name of Object.keys(storage))
          if (name.startsWith(RECOVERY)) storage.removeItem(name);
      } catch {
        // Unreadable storage holds no copy.
      }
  });

/** ⌘S or Ctrl+S saves; ⌘Z undoes; ⇧⌘Z or Ctrl+Y redoes. */
export function useEditorShortcuts(actions: {
  save: () => void;
  undo: () => void;
  redo: () => void;
}) {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const name = event.key.toLowerCase();
      if (name === "s") {
        event.preventDefault();
        latest.current.save();
      } else if (name === "z" || name === "y") {
        // A dialog over the editor keeps its own fields.
        if (document.querySelector("dialog[open]")) return;
        event.preventDefault();
        if (name === "y" || event.shiftKey) latest.current.redo();
        else latest.current.undo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
}

/** Warns before the browser closes or reloads a page with unsaved work. */
export function useUnloadWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [active]);
}

/**
 * Asked when the organizer leaves an editor with unsaved work: save the
 * activity, keep it as a draft, or leave without saving.
 */
export function LeaveDialog({
  open,
  busy,
  saveLabel,
  saveHint,
  onSave,
  onDraft,
  onDiscard,
  onCancel,
}: {
  open: boolean;
  busy?: boolean;
  /** "Enregistrer l'activité", or absent when the activity cannot be saved yet. */
  saveLabel?: string;
  /** Why the activity itself cannot be saved yet. */
  saveHint?: string;
  onSave: () => void;
  /** Absent where a draft makes no sense, such as a game's own copy. */
  onDraft?: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useFoldSound(open);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="editor-leave"
      aria-labelledby="editor-leave-title"
      onClose={onCancel}
      onClick={(event) => {
        if (event.target === dialog.current) onCancel();
      }}
    >
      <div className="editor-leave-body">
        <header>
          <h2 id="editor-leave-title">
            {t("Enregistrer avant de quitter ?", "Save before leaving?")}
          </h2>
          <button
            type="button"
            className="button text-button icon-button"
            aria-label={t("Continuer l’édition", "Keep editing")}
            onClick={onCancel}
          >
            <X size={20} />
          </button>
        </header>
        <p>
          {t(
            "Vos dernières modifications ne sont pas enregistrées. Sans enregistrement, elles seront perdues.",
            "Your latest changes are not saved. Without saving, they will be lost.",
          )}
        </p>
        {!saveLabel && saveHint && (
          <p className="editor-leave-hint">{saveHint}</p>
        )}
        <div className="editor-leave-actions">
          <button
            type="button"
            className="button text-button danger"
            disabled={busy}
            onClick={onDiscard}
          >
            {t("Quitter sans enregistrer", "Leave without saving")}
          </button>
          <span />
          {onDraft && (
            <button
              type="button"
              className={"button " + (saveLabel ? "secondary" : "")}
              disabled={busy}
              onClick={onDraft}
            >
              {t("Enregistrer en brouillon", "Save as draft")}
            </button>
          )}
          {saveLabel && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={onSave}
            >
              {saveLabel}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
