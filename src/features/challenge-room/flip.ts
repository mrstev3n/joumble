import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Rows that change place glide to their new position instead of jumping.
 * Children opt in with data-flip-id. Reduced motion keeps the instant swap.
 */
export function useFlip(container: RefObject<HTMLElement>, signature: string) {
  const previous = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const next = new Map<string, DOMRect>();
    root.querySelectorAll<HTMLElement>("[data-flip-id]").forEach((el) => {
      const id = el.dataset.flipId!;
      const rect = el.getBoundingClientRect();
      next.set(id, rect);
      const before = previous.current.get(id);
      if (reduce || !before || !el.animate) return;
      const dx = before.left - rect.left;
      const dy = before.top - rect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
        { duration: 620, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    });
    previous.current = next;
  }, [container, signature]);
}
