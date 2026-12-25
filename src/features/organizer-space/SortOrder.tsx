/**
 * Order of the Activities and Games tables. Most recent first by default; the
 * choice is kept on this device, one per table.
 */
import { useSyncExternalStore } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { Select } from "../../ui/components.tsx";

export type SortOrder = "recent" | "oldest" | "title";
const orders: SortOrder[] = ["recent", "oldest", "title"];

const listeners = new Set<() => void>();
function read(table: string): SortOrder {
  try {
    const value = localStorage.getItem("joumble.sort." + table);
    return orders.includes(value as SortOrder)
      ? (value as SortOrder)
      : "recent";
  } catch {
    return "recent";
  }
}
function write(table: string, value: SortOrder) {
  try {
    localStorage.setItem("joumble.sort." + table, value);
  } catch {
    // Private browsing: the choice holds for this page only.
  }
  for (const listener of listeners) listener();
}

export function useSortOrder(table: "activities" | "games") {
  const order = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => read(table),
    () => "recent" as SortOrder,
  );
  return [order, (value: SortOrder) => write(table, value)] as const;
}

/**
 * Sorts by date, newest or oldest first, or by title. Undated rows go last
 * in either date order.
 */
export function sortRows<T extends { title: string }>(
  rows: T[],
  order: SortOrder,
  when: (row: T) => string | null | undefined,
  locale: string,
) {
  return [...rows].sort((a, b) => {
    if (order === "title")
      return a.title.localeCompare(b.title, locale, { sensitivity: "base" });
    const x = when(a) ?? "",
      y = when(b) ?? "";
    if (!x || !y) return Number(!x) - Number(!y);
    return order === "recent" ? y.localeCompare(x) : x.localeCompare(y);
  });
}

export function SortSelect({
  order,
  onChange,
  edited,
}: {
  order: SortOrder;
  onChange: (value: SortOrder) => void;
  /** Activities sort by their last change; games by when they started. */
  edited: boolean;
}) {
  const { t } = useLocale();
  return (
    <label className="org-sort">
      <span className="visually-hidden">{t("Trier", "Sort")}</span>
      <Select
        value={order}
        onChange={(e) => onChange(e.target.value as SortOrder)}
      >
        <option value="recent">
          {edited
            ? t("Modifiées récemment", "Recently edited")
            : t("Plus récentes", "Newest first")}
        </option>
        <option value="oldest">
          {edited
            ? t("Modifiées il y a longtemps", "Least recently edited")
            : t("Plus anciennes", "Oldest first")}
        </option>
        <option value="title">{t("Nom, de A à Z", "Name, A to Z")}</option>
      </Select>
    </label>
  );
}
