/** One geometric source for the app, marketing, examples and favicon.
 * Replace public/favicon.svg while retaining #joumble-symbol to change the mark.
 */
export const BRAND_NAME = "Joumble";
export const LOGO_ASSET = "/favicon.svg";
export type LogoLockup = "wordmark" | "symbol";
export type LogoTone = "inherit" | "ink" | "inverse";

export interface LogoProps {
  lockup?: LogoLockup;
  tone?: LogoTone;
  /** Intrinsic symbol size in CSS pixels; context CSS may adapt it responsively. */
  size?: number;
  decorative?: boolean;
  label?: string;
  className?: string;
}

export function Logo({
  lockup = "wordmark",
  tone = "inherit",
  size = 40,
  decorative = false,
  label = BRAND_NAME,
  className = "",
}: LogoProps) {
  return (
    <span
      className={`logo logo-lockup-${lockup} logo-tone-${tone} ${className}`.trim()}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
    >
      <svg
        className="logo-symbol"
        width={size}
        height={size}
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <use href={`${LOGO_ASSET}#joumble-symbol`} width="100" height="100" />
      </svg>
      {lockup === "wordmark" && <span className="logo-name">{BRAND_NAME}</span>}
    </span>
  );
}
