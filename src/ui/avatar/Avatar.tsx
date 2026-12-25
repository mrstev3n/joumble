import { Check, Dices } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import {
  avatarColors,
  avatarEmojis,
  isAvatar,
  randomAvatar,
  type AvatarColor,
  type AvatarEmoji,
  type AvatarValue,
} from "../../../shared/avatar.ts";
import "./avatar.css";

const animals: Record<AvatarEmoji, readonly [string, string, string]> = {
  fox: ["🦊", "Renard", "Fox"],
  bear: ["🐻", "Ours", "Bear"],
  panda: ["🐼", "Panda", "Panda"],
  koala: ["🐨", "Koala", "Koala"],
  lion: ["🦁", "Lion", "Lion"],
  tiger: ["🐯", "Tigre", "Tiger"],
  frog: ["🐸", "Grenouille", "Frog"],
  owl: ["🦉", "Hibou", "Owl"],
  octopus: ["🐙", "Pieuvre", "Octopus"],
  unicorn: ["🦄", "Licorne", "Unicorn"],
  whale: ["🐳", "Baleine", "Whale"],
  turtle: ["🐢", "Tortue", "Turtle"],
};
const colors: Record<AvatarColor, readonly [string, string]> = {
  sun: ["Soleil", "Sun"],
  coral: ["Corail", "Coral"],
  sky: ["Ciel", "Sky"],
  mint: ["Menthe", "Mint"],
  violet: ["Violet", "Violet"],
  rose: ["Rose", "Pink"],
};

/** The emoji drawn for an avatar, or null for older rows without one. */
export function avatarGlyph(avatar: unknown) {
  return isAvatar(avatar) ? animals[avatar.emoji][0] : null;
}

/** Emoji on a solid disc; falls back to the first letter for older rows. */
export function Avatar({
  avatar,
  name,
  className = "",
  size,
}: {
  avatar?: unknown;
  name: string;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const valid = isAvatar(avatar);
  return (
    <span
      className={`avatar ${className}`}
      data-color={valid ? avatar.color : undefined}
      data-size={size}
      aria-hidden="true"
    >
      {valid
        ? animals[avatar.emoji][0]
        : Array.from(name.trim())[0]?.toLocaleUpperCase()}
    </span>
  );
}

export function avatarLabel(
  avatar: AvatarValue,
  t: (fr: string, en: string) => string,
) {
  const [, fr, en] = animals[avatar.emoji];
  return `${t(fr, en)}, ${t(colors[avatar.color][0], colors[avatar.color][1])}`;
}

function reducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function tap() {
  if (!reducedMotion()) navigator.vibrate?.(8);
}

/**
 * The step where a participant picks what represents them for the whole game.
 * The preview reacts to every choice so the decision feels physical.
 */
export function AvatarPicker({
  value,
  onChange,
  name,
  disabled,
  compact = false,
  children,
}: {
  value: AvatarValue;
  onChange: (next: AvatarValue) => void;
  name: string;
  disabled?: boolean;
  /** One-screen entry: the disc sits beside `children` (the name field) and rolls on tap. */
  compact?: boolean;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const [pop, setPop] = useState(0);
  const [wash, setWash] = useState(0);
  const [rolling, setRolling] = useState(false);
  const rollTimer = useRef<number>();
  useEffect(() => () => window.clearInterval(rollTimer.current), []);

  function chooseEmoji(emoji: AvatarEmoji) {
    if (emoji === value.emoji) return;
    tap();
    setPop((n) => n + 1);
    onChange({ ...value, emoji });
  }
  function chooseColor(color: AvatarColor) {
    if (color === value.color) return;
    tap();
    setWash((n) => n + 1);
    onChange({ ...value, color });
  }
  function roll() {
    if (rolling) return;
    if (reducedMotion()) {
      setPop((n) => n + 1);
      onChange(randomAvatar());
      return;
    }
    setRolling(true);
    let steps = 0;
    let current = value;
    rollTimer.current = window.setInterval(() => {
      steps++;
      let next = randomAvatar();
      while (next.emoji === current.emoji) next = randomAvatar();
      current = next;
      onChange(next);
      setWash((n) => n + 1);
      if (steps >= 7) {
        window.clearInterval(rollTimer.current);
        setRolling(false);
        setPop((n) => n + 1);
        navigator.vibrate?.([10, 40, 18]);
      }
    }, 70);
  }

  const shown = name.trim() || t("Vous", "You");
  const disc = (
    <span className="avatar-preview-disc" data-color={value.color}>
      <span
        key={`w${wash}`}
        className="avatar-preview-wash"
        data-color={value.color}
        aria-hidden="true"
      />
      <span key={`p${pop}`} className="avatar-preview-emoji" aria-hidden="true">
        {animals[value.emoji][0]}
      </span>
    </span>
  );
  return (
    <div
      className="avatar-picker"
      data-compact={compact || undefined}
      data-rolling={rolling || undefined}
    >
      {compact ? (
        <div className="avatar-identity">
          <button
            type="button"
            className="avatar-identity-disc"
            onClick={roll}
            disabled={disabled || rolling}
            aria-label={`${avatarLabel(value, t)}. ${t("Tirer un autre avatar au hasard", "Pick another random avatar")}`}
          >
            {disc}
            <span className="avatar-identity-dice" aria-hidden="true">
              <Dices />
            </span>
          </button>
          <div className="avatar-identity-field">{children}</div>
        </div>
      ) : (
        <div className="avatar-preview" aria-live="polite">
          {disc}
          <span className="avatar-preview-name">
            <bdi>{shown}</bdi>
          </span>
          <span className="visually-hidden">{avatarLabel(value, t)}</span>
        </div>
      )}

      <fieldset className="avatar-field" disabled={disabled}>
        <legend>
          {compact
            ? t("Votre animal", "Your animal")
            : t("Choisissez votre animal", "Choose your animal")}
        </legend>
        <div className="avatar-grid">
          {avatarEmojis.map((emoji, index) => (
            <label
              key={emoji}
              className="avatar-tile"
              style={{ "--avatar-index": index } as React.CSSProperties}
            >
              <input
                type="radio"
                name="avatar-emoji"
                value={emoji}
                aria-label={t(animals[emoji][1], animals[emoji][2])}
                checked={value.emoji === emoji}
                onChange={() => chooseEmoji(emoji)}
              />
              <span
                className="avatar-tile-face"
                data-color={value.emoji === emoji ? value.color : undefined}
                aria-hidden="true"
              >
                {animals[emoji][0]}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="avatar-field" disabled={disabled}>
        <legend>
          {t("Couleur", "Color")}
          <span className="avatar-field-value">
            {t(colors[value.color][0], colors[value.color][1])}
          </span>
        </legend>
        <div className="avatar-swatches">
          {avatarColors.map((color) => (
            <label key={color} className="avatar-swatch">
              <input
                type="radio"
                name="avatar-color"
                value={color}
                aria-label={t(colors[color][0], colors[color][1])}
                checked={value.color === color}
                onChange={() => chooseColor(color)}
              />
              <span data-color={color} aria-hidden="true">
                <Check />
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {!compact && (
        <button
          type="button"
          className="avatar-roll"
          onClick={roll}
          disabled={disabled || rolling}
        >
          <Dices aria-hidden="true" />
          {t("Au hasard", "Surprise me")}
        </button>
      )}
    </div>
  );
}
