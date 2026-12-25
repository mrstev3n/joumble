import { useEffect, useRef, useState } from "react";
import { appConfig } from "../lib/client.ts";
import { useLocale } from "../lib/i18n.tsx";

interface Turnstile {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widget: string) => void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}
let loading: Promise<Turnstile> | undefined;
function load() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () =>
      window.turnstile
        ? resolve(window.turnstile)
        : reject(new Error("unavailable"));
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("unavailable"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Supabase Auth validates the returned token; no secret belongs in this component. */
export function HumanCheck({ onToken }: { onToken: (value: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { locale, t } = useLocale();
  const sitekey = appConfig().turnstileSiteKey;
  useEffect(() => {
    if (!sitekey) return;
    let alive = true;
    let widget: string | undefined;
    let api: Turnstile | undefined;
    void load()
      .then((loaded) => {
        if (!alive || !container.current) return;
        api = loaded;
        widget = loaded.render(container.current, {
          sitekey,
          language: locale,
          theme: "light",
          callback: (value: string) => {
            setFailed(false);
            onToken(value);
          },
          "expired-callback": () => onToken(""),
          "error-callback": () => {
            onToken("");
            setFailed(true);
          },
        });
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
      onToken("");
      if (widget) api?.remove(widget);
    };
  }, [sitekey, locale, onToken]);
  if (!sitekey) return null;
  return (
    <div className="human-check">
      <div ref={container} />
      {failed && (
        <p className="help" role="alert">
          {t(
            "La vérification n’a pas chargé. Rechargez la page pour réessayer.",
            "The verification could not load. Reload the page to try again.",
          )}
        </p>
      )}
    </div>
  );
}
