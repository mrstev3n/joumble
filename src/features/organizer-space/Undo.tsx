import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { playSound } from "../../lib/sound.ts";
import "./notice.css";

interface Notice {
  id: number;
  text: string;
  /** success: an action finished; info: a neutral confirmation; error: an action failed. */
  tone: "success" | "info" | "error";
  /** Frequent feedback, such as undo in an editor, shows without a sound. */
  quiet?: boolean;
  undo?: () => Promise<unknown>;
}
type Show = (notice: Omit<Notice, "id">) => void;
/**
 * The mounted provider. A page calls the hook above its own Shell, where the
 * context does not reach: without a provider around it, the notice goes here.
 */
let mounted: Show | undefined;
const Ctx = createContext<Show>((notice) => mounted?.(notice));
/** Announces a finished action; a reversible one offers its undo here instead of asking first. */
export const useNotice = () => useContext(Ctx);
/** A notice for the next page, such as "Draft saved" when an editor saves on its way out. */
let pending: Omit<Notice, "id"> | undefined;
export const announceNext = (notice: Omit<Notice, "id">) => {
  pending = notice;
};

export function NoticeProvider({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const counter = useRef(0);
  const show = useCallback((n: Omit<Notice, "id">) => {
    counter.current += 1;
    setNotice({ ...n, id: counter.current });
    if (n.quiet) return;
    playSound(
      n.tone === "success"
        ? "toastSuccess"
        : n.tone === "error"
          ? "toastError"
          : "toastInfo",
      "organizer",
    );
  }, []);
  useEffect(() => {
    mounted = show;
    if (pending) {
      show(pending);
      pending = undefined;
    }
    return () => {
      if (mounted === show) mounted = undefined;
    };
  }, [show]);
  useEffect(() => {
    if (!notice || busy) return;
    const timer = window.setTimeout(
      () => setNotice(undefined),
      notice.undo ? 8000 : 5000,
    );
    return () => window.clearTimeout(timer);
  }, [notice, busy]);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="org-toast-region" role="status" aria-live="polite">
        {notice && (
          <div className={"org-toast " + notice.tone} key={notice.id}>
            <span>{notice.text}</span>
            {notice.undo && (
              <button
                type="button"
                className="org-toast-action"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  notice.undo!()
                    .then(() =>
                      show({
                        text: t("Action annulée.", "Action undone."),
                        tone: "info",
                      }),
                    )
                    .catch(() =>
                      show({
                        text: t(
                          "L’annulation n’a pas abouti. Réessayez depuis les archives.",
                          "Undo failed. Try again from the archives.",
                        ),
                        tone: "error",
                      }),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                {t("Annuler", "Undo")}
              </button>
            )}
            <button
              type="button"
              className="org-toast-close"
              aria-label={t("Fermer", "Close")}
              onClick={() => setNotice(undefined)}
            >
              <X size={16} />
            </button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
