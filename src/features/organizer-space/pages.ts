import Activities from "./Activities.tsx";
import { createElement } from "react";

export { default as Overview } from "./Overview.tsx";
export { default as Games } from "./Games.tsx";
export { default as Templates } from "./Templates.tsx";
export { default as MediaLibrary } from "./MediaLibrary.tsx";
export { default as Journal } from "./Journal.tsx";
export { default as Profile, Team } from "./Profile.tsx";
export { Activities };
export const Archives = () => createElement(Activities, { archived: true });

/**
 * The editors and the game screens are separate files. Once the space is
 * shown, they load while nothing else happens, so opening one does not wait.
 */
if (typeof window !== "undefined") {
  const load = () => {
    void import("../QuizEditor.tsx");
    void import("../ActivityEditor.tsx");
    void import("../SessionControl.tsx");
  };
  if ("requestIdleCallback" in window)
    window.requestIdleCallback(load, { timeout: 4000 });
  else setTimeout(load, 1500);
}
