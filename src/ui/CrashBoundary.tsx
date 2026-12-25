import { Component, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { useLocale } from "../lib/i18n.tsx";
import { isStaleBuild, reloadForNewBuild } from "../lib/stale-build.ts";
import { Brand, Button } from "./components.tsx";

/**
 * Catches a screen that fails to load or to draw, so the page says so instead
 * of turning white. Leaving the page clears the failure. It stays mounted
 * from one page to the next, so the page being left remains on screen while
 * the next one loads.
 */
export class CrashBoundary extends Component<
  { children: ReactNode; address: string },
  { error?: unknown; address: string }
> {
  state: { error?: unknown; address: string } = { address: this.props.address };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  static getDerivedStateFromProps(
    props: { address: string },
    state: { error?: unknown; address: string },
  ) {
    return props.address === state.address
      ? null
      : { error: undefined, address: props.address };
  }
  componentDidCatch(error: unknown) {
    // The detail stays in the console; the page speaks plainly.
    console.error("[joumble] screen failed", error);
    if (isStaleBuild(error)) reloadForNewBuild();
  }
  render() {
    return this.state.error === undefined ? (
      this.props.children
    ) : (
      <Crash error={this.state.error} />
    );
  }
}

function Crash({ error }: { error: unknown }) {
  const { t } = useLocale();
  const stale = isStaleBuild(error);
  return (
    <div className="center-page">
      <Brand />
      <div className="notice error" role="alert">
        <p>
          {stale
            ? t(
                "Joumble vient d’être mis à jour. Rechargez la page pour continuer ; votre travail enregistré est conservé.",
                "Joumble has just been updated. Reload the page to continue; your saved work is kept.",
              )
            : t(
                "Cette page n’a pas pu s’afficher. Rechargez-la ; votre travail enregistré est conservé.",
                "This page could not be displayed. Reload it; your saved work is kept.",
              )}
        </p>
        <Button className="secondary" onClick={() => location.reload()}>
          <RefreshCw size={16} aria-hidden="true" />
          {t("Recharger la page", "Reload the page")}
        </Button>
      </div>
    </div>
  );
}
