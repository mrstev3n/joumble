import { useEffect, useId, useRef, useState } from "react";
import { typeset } from "./markup.ts";
import { X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import {
  closeGuide,
  useGuideStates,
  type GuideDefinition,
  type GuideState,
} from "./guides.ts";
import { guides } from "./guide-catalogue.ts";
import type { GuideId } from "./guides.ts";
import "./help.css";

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A first-use guide: one step at a time, never modal, never in the way of the
 * main action. It puts itself away once finished or skipped, and shows nothing
 * while `active` is false (for instance as soon as a game starts).
 */
export function Guide({
  id,
  active = true,
  placement = "floating",
  remote = false,
}: {
  id: GuideId;
  active?: boolean;
  /** "inline" sits in the page flow, for the phone, where nothing may be covered. */
  placement?: "floating" | "inline";
  /** A game played remotely, without a room screen: steps use their remote words. */
  remote?: boolean;
}) {
  const states = useGuideStates();
  const definition = guides[id];
  if (!active || states[id] || !definition) return null;
  return (
    <GuideCard
      key={remote ? "remote" : "room"}
      definition={remote ? remoteGuide(definition) : definition}
      placement={placement}
    />
  );
}

function remoteGuide(definition: GuideDefinition): GuideDefinition {
  return {
    ...definition,
    steps: definition.steps.flatMap((step) =>
      step.remote === "skip"
        ? []
        : [step.remote ? { ...step, ...step.remote } : step],
    ),
  };
}

function GuideCard({
  definition,
  placement,
}: {
  definition: GuideDefinition;
  placement: "floating" | "inline";
}) {
  const { t, locale } = useLocale();
  const titleId = useId();
  const [index, setIndex] = useState(0);
  const card = useRef<HTMLElement>(null);
  const step = definition.steps[index];
  const last = index === definition.steps.length - 1;
  const total = definition.steps.length;

  // Point at the element the step speaks of, if it is on the page.
  useEffect(() => {
    if (!step.target) return;
    const target = document.querySelector<HTMLElement>(
      `[data-guide="${step.target}"]`,
    );
    if (!target) return;
    // A whole column (list, stage, panel) is named by the text alone: an outline
    // cut by the screen edge would read as a stripe on one side.
    const box = target.getBoundingClientRect();
    const large =
      box.width * box.height > 0.2 * window.innerWidth * window.innerHeight;
    if (large) return;
    target.classList.add("guide-target");
    // "nearest" also scrolls an inner container, such as the side menu, and
    // leaves an element already in view where it is.
    target.scrollIntoView({
      block: "nearest",
      behavior: reducedMotion() ? "auto" : "smooth",
    });
    return () => target.classList.remove("guide-target");
  }, [step.target]);

  const close = (state: GuideState) => {
    const target = step.target
      ? document.querySelector<HTMLElement>(`[data-guide="${step.target}"]`)
      : null;
    closeGuide(definition.id, state);
    // The card disappears with the focus in it: hand the focus to what the step showed.
    if (!card.current?.contains(document.activeElement)) return;
    if (target?.matches("a, button, input, select, textarea, [tabindex]"))
      return target.focus();
    const main =
      document.getElementById("contenu") ?? document.querySelector("main");
    if (!main) return;
    if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
    main.focus({ preventScroll: true });
  };

  return (
    <section
      ref={card}
      className="guide"
      data-placement={placement}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close("skipped");
        }
      }}
    >
      <div className="guide-head">
        <p className="guide-count">
          {t("Guide", "Guide")} · {definition.name[locale]}
          <span>
            {t(`${index + 1} sur ${total}`, `${index + 1} of ${total}`)}
          </span>
        </p>
        <Button
          className="text-button icon-button guide-close"
          aria-label={t("Passer le guide", "Skip the guide")}
          onClick={() => close("skipped")}
        >
          <X size={18} aria-hidden="true" />
        </Button>
      </div>
      <div aria-live="polite">
        <h2 id={titleId} className="guide-title">
          {locale === "fr" ? typeset(step.title.fr) : step.title.en}
        </h2>
        <p className="guide-text">
          {locale === "fr" ? typeset(step.text.fr) : step.text.en}
        </p>
      </div>
      <div className="guide-actions">
        {index > 0 ? (
          <Button
            className="text-button"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            {t("Précédent", "Back")}
          </Button>
        ) : (
          <Button className="text-button" onClick={() => close("skipped")}>
            {t("Passer le guide", "Skip the guide")}
          </Button>
        )}
        <Button
          className="secondary"
          onClick={() =>
            last ? close("done") : setIndex((i) => Math.min(total - 1, i + 1))
          }
        >
          {last
            ? t("Terminer le guide", "Finish the guide")
            : t("Suivant", "Next")}
        </Button>
      </div>
    </section>
  );
}
