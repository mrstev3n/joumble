import { useEffect, useLayoutEffect, type RefObject } from "react";

// The server has no layout to measure; this keeps its render quiet.
const useBrowserLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const margin = 8;

/** The visible area: the window, narrowed by any scrolling or clipping box. */
function visibleArea(node: HTMLElement) {
  let left = 0;
  let top = 0;
  let right = innerWidth;
  let bottom = innerHeight;
  for (let box = node.parentElement; box; box = box.parentElement) {
    const style = getComputedStyle(box);
    if (style.overflowX === "visible" && style.overflowY === "visible")
      continue;
    const rect = box.getBoundingClientRect();
    left = Math.max(left, rect.left);
    top = Math.max(top, rect.top);
    right = Math.min(right, rect.right);
    bottom = Math.min(bottom, rect.bottom);
  }
  return { left, top, right, bottom };
}

/**
 * Keeps an open menu or tooltip inside what can be seen: it slides sideways
 * when it would spill over an edge of the window or of a scrolling panel, and
 * opens upwards when there is no room below. The element keeps its own CSS
 * position; only a translation is added.
 */
export function useKeepInView(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
) {
  useBrowserLayoutEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const place = () => {
      node.style.translate = "";
      const box = node.getBoundingClientRect();
      if (!box.width) return;
      const area = visibleArea(node);
      let x = 0;
      if (box.right > area.right - margin) x = area.right - margin - box.right;
      if (box.left + x < area.left + margin) x = area.left + margin - box.left;
      let y = 0;
      const anchor = node.parentElement?.getBoundingClientRect();
      if (anchor && box.bottom > area.bottom - margin && box.top > anchor.top) {
        const above = anchor.top - (box.top - anchor.bottom) - box.height;
        if (above >= area.top + margin) y = above - box.top;
      }
      if (x || y)
        node.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [ref, open]);
}
