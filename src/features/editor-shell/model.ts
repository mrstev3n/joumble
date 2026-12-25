/**
 * Pure rules of the editor shell, shared by the quiz and challenge editors.
 * Kept free of React so the tests can run them directly.
 */
export type Locale = "fr" | "en";

export type SaveState =
  /** Nothing changed since the page opened, and nothing saved yet. */
  | { kind: "idle" }
  | { kind: "saved"; at?: Date }
  /** Kept as a draft: the activity itself is not saved yet. */
  | { kind: "draft"; at?: Date }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "error"; message?: string };

/** Moves one item to another position; out-of-range moves leave the list as it was. */
export function moveItem<T>(
  items: readonly T[],
  from: number,
  to: number,
): T[] {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length
  )
    return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** "14 h 32" in French, "2:32 PM" in English: the language chosen in Joumble, not the browser's. */
export function formatClock(at: Date, locale: Locale) {
  if (locale === "fr")
    return `${at.getHours()} h ${String(at.getMinutes()).padStart(2, "0")}`;
  return at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function saveStateLabel(state: SaveState, locale: Locale) {
  const fr = locale === "fr";
  switch (state.kind) {
    case "idle":
      return fr ? "Aucune modification" : "No changes";
    case "draft":
      return state.at
        ? (fr ? "Brouillon enregistré à " : "Draft saved at ") +
            formatClock(state.at, locale)
        : fr
          ? "Brouillon enregistré"
          : "Draft saved";
    case "saved":
      return state.at
        ? (fr ? "Enregistré à " : "Saved at ") + formatClock(state.at, locale)
        : fr
          ? "Enregistré"
          : "Saved";
    case "dirty":
      return fr ? "Modifications non enregistrées" : "Unsaved changes";
    case "saving":
      return fr ? "Enregistrement…" : "Saving…";
    case "error":
      return (
        state.message ?? (fr ? "Échec de l’enregistrement" : "Saving failed")
      );
  }
}

/** Which side columns are open; each folds and reopens on its own. */
export interface Columns {
  rail: boolean;
  panel: boolean;
}
export const openColumns: Columns = { rail: true, panel: true };

const storageKey = "joumble.editor.columns";
export function readColumns(
  storage: Pick<Storage, "getItem"> | undefined,
): Columns {
  try {
    const raw = storage?.getItem(storageKey);
    if (!raw) return openColumns;
    const value = JSON.parse(raw) as Partial<Columns>;
    return { rail: value.rail !== false, panel: value.panel !== false };
  } catch {
    return openColumns;
  }
}
export function writeColumns(
  storage: Pick<Storage, "setItem"> | undefined,
  c: Columns,
) {
  try {
    storage?.setItem(storageKey, JSON.stringify(c));
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
}

/** Widths of the side columns in pixels, chosen by dragging their edge. */
export interface ColumnWidths {
  rail: number;
  panel: number;
}
export const defaultWidths: ColumnWidths = { rail: 248, panel: 320 };
export const widthLimits: Record<keyof ColumnWidths, [number, number]> = {
  rail: [200, 420],
  panel: [280, 560],
};
export const clampWidth = (side: keyof ColumnWidths, value: number) => {
  const [min, max] = widthLimits[side];
  return Math.round(Math.min(max, Math.max(min, value)));
};
const widthsKey = "joumble.editor.widths";
export function readWidths(
  storage: Pick<Storage, "getItem"> | undefined,
): ColumnWidths {
  try {
    const value = JSON.parse(storage?.getItem(widthsKey) ?? "{}") as Partial<
      Record<keyof ColumnWidths, unknown>
    >;
    const read = (side: keyof ColumnWidths) =>
      typeof value[side] === "number" && Number.isFinite(value[side])
        ? clampWidth(side, value[side] as number)
        : defaultWidths[side];
    return { rail: read("rail"), panel: read("panel") };
  } catch {
    return defaultWidths;
  }
}
export function writeWidths(
  storage: Pick<Storage, "setItem"> | undefined,
  w: ColumnWidths,
) {
  try {
    storage?.setItem(widthsKey, JSON.stringify(w));
  } catch {
    // Private browsing: the widths last for this page only.
  }
}

/**
 * Keys of the preview: left and right arrows go to the previous and next
 * item, Escape leaves. Ignored while typing, and with a modifier held.
 */
export function previewKeyAction(event: {
  /** Absent on the keydown Chrome sends when it autofills a field. */
  key?: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  target: { tagName?: string; isContentEditable?: boolean } | null;
}): "previous" | "next" | "exit" | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const tag = event.target?.tagName?.toLowerCase();
  if (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    event.target?.isContentEditable
  )
    return null;
  if (event.key === "ArrowLeft") return "previous";
  if (event.key === "ArrowRight") return "next";
  if (event.key === "Escape") return "exit";
  return null;
}

/** Keyboard in the item list: arrows move the selection, Alt + arrows move the item. */
export function listKeyAction(
  key: string,
  alt: boolean,
  index: number,
  count: number,
): { kind: "select" | "move"; to: number } | null {
  const step = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  if (key === "Home" && !alt) return { kind: "select", to: 0 };
  if (key === "End" && !alt) return { kind: "select", to: count - 1 };
  if (!step) return null;
  const to = index + step;
  if (to < 0 || to >= count) return null;
  return { kind: alt ? "move" : "select", to };
}
