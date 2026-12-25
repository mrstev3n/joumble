import { useEffect, useRef } from "react";

// Rendered sections stay visible before this hook runs or without Observer support.
export function useSectionReveals() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scope = root.current;
    if (!scope) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | undefined;
    const settleOnFocus = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      const section = event.target.closest(".mk-hero-actions, [data-reveal]");
      if (!section) return;
      section.classList.add("mk-motion-settled");
      observer?.unobserve(section);
    };
    scope.addEventListener("focusin", settleOnFocus);
    const start = () => {
      observer?.disconnect();
      if (media.matches || typeof IntersectionObserver === "undefined") return;
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("mk-section-enter");
            observer?.unobserve(entry.target);
          }
        },
        { threshold: 0.12 },
      );
      root.current?.querySelectorAll("[data-reveal]").forEach((section) => {
        if (
          !section.classList.contains("mk-section-enter") &&
          !section.classList.contains("mk-motion-settled") &&
          section.getBoundingClientRect().top >= innerHeight
        )
          observer?.observe(section);
      });
    };
    start();
    media.addEventListener("change", start);
    return () => {
      observer?.disconnect();
      media.removeEventListener("change", start);
      scope.removeEventListener("focusin", settleOnFocus);
    };
  }, []);
  return root;
}
