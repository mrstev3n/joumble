import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { reloadForNewBuild } from "./lib/stale-build.ts";
import { preloadOnIntent } from "./lib/preload.ts";
import "./styles.css";

// Vite reports a screen file missing after a release before React sees it.
window.addEventListener("vite:preloadError", (event) => {
  if (reloadForNewBuild()) event.preventDefault();
});
preloadOnIntent();
createRoot(document.getElementById("root")!).render(<App />);
