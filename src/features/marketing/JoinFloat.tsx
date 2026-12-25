import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, ChartNoAxesColumn, X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";

/** Entry for participants, floating above the page. Open at the top of the
 * page, it folds into a round button once the visitor scrolls, and opens
 * again on demand. */
export function JoinFloat() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const panelId = useId();
  const [code, setCode] = useState("");
  const [scrolled, setScrolled] = useState(false);
  // null: follows the scroll; true or false: the visitor decided.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  // On a phone the open card would hide the page: it starts folded there.
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 760px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const change = () => setNarrow(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 96);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  // Scrolling back to the top hands the decision back to the page.
  useEffect(() => {
    if (!scrolled) setChosen(null);
  }, [scrolled]);
  const folds = scrolled || narrow;
  const open = chosen ?? !folds;
  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (code.trim())
      navigate("/join/" + encodeURIComponent(code.trim().toUpperCase()));
  };
  return (
    <div
      className={"mk-join-float" + (open ? " is-open" : " is-folded")}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open && folds) {
          setChosen(false);
          toggle.current?.focus();
        }
      }}
    >
      {open ? (
        <aside
          className="mk-join-card"
          id={panelId}
          aria-labelledby={panelId + "-title"}
        >
          <img
            className="mk-join-accent"
            src="/images/marketing/raspberry-accent.webp"
            alt=""
            width="60"
            height="60"
          />
          {folds && (
            <button
              type="button"
              className="mk-join-close"
              aria-label={t("Réduire", "Fold")}
              onClick={() => {
                setChosen(false);
                requestAnimationFrame(() => toggle.current?.focus());
              }}
            >
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <h2 id={panelId + "-title"}>
            {t("Vous avez un code ?", "Have a game code?")}
          </h2>
          <form onSubmit={join}>
            <div className="mk-code-field">
              <label className="mk-field-label" htmlFor={panelId + "-code"}>
                {t("Code de la partie", "Game code")}
              </label>
              <input
                ref={input}
                id={panelId + "-code"}
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder={t("Ex. ABC123", "e.g. ABC123")}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={40}
                pattern={".*\\S.*"}
                title={t(
                  "Saisissez un code de la partie.",
                  "Enter a game code.",
                )}
                required
              />
            </div>
            <button className="mk-button" type="submit">
              {t("Rejoindre une partie", "Join a game")}
              <ArrowRight size={17} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </form>
        </aside>
      ) : (
        <button
          ref={toggle}
          type="button"
          className="mk-join-fab"
          aria-expanded={false}
          aria-controls={panelId}
          onClick={() => {
            setChosen(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <ChartNoAxesColumn size={24} strokeWidth={1.75} aria-hidden="true" />
          <span className="mk-join-fab-label">
            {t("Rejoindre une partie", "Join a game")}
          </span>
        </button>
      )}
    </div>
  );
}
