import type { CatalogItem } from "./data.ts";

/**
 * "To pick up" on the overview: drafts first, then recent activities. An
 * incomplete saved quiz is both, and is listed once.
 */
export function pickUpList(items: CatalogItem[]): CatalogItem[] {
  const drafts = items.filter((i) => i.status === "draft");
  const recent = items
    .filter((i) => i.status !== "archived" && !i.draftId)
    .slice(0, 5);
  return [...drafts, ...recent].filter(
    (item, i, all) => all.findIndex((x) => x.key === item.key) === i,
  );
}
