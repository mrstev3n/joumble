import { useEffect, useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";

const quick = [5, 10, 15];

/**
 * Add time to the running game in two steps: pick an amount, then confirm.
 * The confirmation names the new end time; every screen updates live.
 */
export function ExtendTime({
  disabled,
  endsAt,
  onExtend,
}: {
  disabled: boolean;
  endsAt: string | null;
  onExtend: (minutes: number) => Promise<unknown>;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<number | "custom">();
  const [custom, setCustom] = useState("");
  const [done, setDone] = useState<number>();
  const [sending, setSending] = useState(false);
  const panel = useId();
  const customId = useId();
  const root = useRef<HTMLDivElement>(null);
  const reset = () => {
    setChoice(undefined);
    setCustom("");
  };
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !root.current?.contains(event.target as Node)
      ) {
        setOpen(false);
        reset();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  useEffect(() => {
    if (done === undefined) return;
    const timer = window.setTimeout(() => setDone(undefined), 3500);
    return () => window.clearTimeout(timer);
  }, [done]);

  const minutes =
    choice === "custom" ? Number(custom) : choice === undefined ? NaN : choice;
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= 60;
  const time = (ms: number) =>
    new Date(ms).toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
    });
  const end = endsAt ? Date.parse(endsAt) : NaN;
  const confirm = async () => {
    if (!valid || sending) return;
    setSending(true);
    try {
      const result = await onExtend(minutes);
      if (result !== false) {
        setDone(minutes);
        setOpen(false);
        reset();
      }
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="extend-time" ref={root}>
      <Button
        className="secondary"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => {
          setOpen(!open);
          reset();
        }}
      >
        <Plus size={16} aria-hidden="true" />
        {t("Ajouter du temps", "Add time")}
      </Button>
      {done !== undefined && (
        <span className="extend-time-done" role="status">
          {t(`+${done} min ajoutées`, `+${done} min added`)}
        </span>
      )}
      {open && (
        <form
          className="extend-time-panel"
          id={panel}
          aria-label={t("Ajouter du temps", "Add time")}
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          <fieldset className="extend-time-choices">
            <legend>{t("Combien de temps ?", "How much time?")}</legend>
            <div className="extend-time-quick">
              {quick.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={choice === value}
                  onClick={() => setChoice(value)}
                >
                  +{value} min
                </button>
              ))}
            </div>
            <label className="extend-time-custom" htmlFor={customId}>
              <span>{t("Autre durée", "Other amount")}</span>
              <span
                className="extend-time-input"
                data-active={choice === "custom" || undefined}
              >
                <input
                  id={customId}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  placeholder="20"
                  value={custom}
                  onFocus={() => setChoice("custom")}
                  onChange={(e) => {
                    setChoice("custom");
                    setCustom(e.target.value);
                  }}
                />
                <span className="extend-time-unit">min</span>
              </span>
            </label>
            {choice === "custom" && custom !== "" && !valid && (
              <p className="extend-time-error" role="alert">
                {t(
                  "Entre 1 et 60 minutes à la fois.",
                  "Between 1 and 60 minutes at a time.",
                )}
              </p>
            )}
          </fieldset>
          <p className="extend-time-summary" aria-live="polite">
            {valid && Number.isFinite(end)
              ? t(
                  `La partie finira à ${time(end + minutes * 60_000)} au lieu de ${time(end)}.`,
                  `The game will end at ${time(end + minutes * 60_000)} instead of ${time(end)}.`,
                )
              : t(
                  "Choisissez une durée. Les téléphones et la projection se mettront à jour aussitôt.",
                  "Pick an amount. Phones and the projection will update at once.",
                )}
          </p>
          <div className="extend-time-actions">
            <Button type="submit" disabled={disabled || !valid || sending}>
              {sending
                ? t("Ajout…", "Adding…")
                : valid
                  ? t(`Ajouter ${minutes} min`, `Add ${minutes} min`)
                  : t("Ajouter", "Add")}
            </Button>
            <Button
              className="text-button"
              onClick={() => {
                setOpen(false);
                reset();
              }}
            >
              {t("Annuler", "Cancel")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
