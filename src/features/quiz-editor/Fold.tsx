/**
 * A section of the editor that folds under its title. Every section starts
 * open; one the author folds stays folded from one question to the next, and
 * after a reload, since the choice is kept on this device.
 */
import { ChevronDown } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";

const key = "joumble.editor.folded";
const listeners = new Set<() => void>();
let cache: string | null | undefined;
function read() {
  if (cache === undefined)
    try {
      cache = localStorage.getItem(key);
    } catch {
      cache = null;
    }
  return cache;
}
function folded(): Set<string> {
  return new Set((read() ?? "").split(",").filter(Boolean));
}
function setFolded(id: string, value: boolean) {
  const next = folded();
  if (value) next.add(id);
  else next.delete(id);
  cache = [...next].join(",");
  try {
    localStorage.setItem(key, cache);
  } catch {
    // Private browsing: the choice holds for this page only.
  }
  for (const listener of listeners) listener();
}
function useFolded(id: string) {
  const raw = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => null,
  );
  return (raw ?? "").split(",").includes(id);
}

export function Fold({
  id,
  title,
  level = 3,
  className,
  children,
}: {
  /** Stable name of the section, shared by every question. */
  id: string;
  title: ReactNode;
  /** A section of the panel is an h3; a group inside the settings, an h4. */
  level?: 3 | 4;
  className?: string;
  children: ReactNode;
}) {
  const closed = useFolded(id);
  const Heading = level === 3 ? "h3" : "h4";
  return (
    <details
      className={["quiz-fold", className].filter(Boolean).join(" ")}
      open={!closed}
      onToggle={(event) => {
        const open = event.currentTarget.open;
        if (open === closed) setFolded(id, !open);
      }}
    >
      <summary>
        <Heading>{title}</Heading>
        <ChevronDown size={18} aria-hidden="true" className="quiz-fold-icon" />
      </summary>
      <div className="quiz-fold-body">{children}</div>
    </details>
  );
}
