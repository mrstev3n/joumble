import { useSyncExternalStore } from "react";

/** Microsoft Clarity project id. Empty: no script, no banner, nothing stored. */
export const CLARITY_ID = "";

/** Public pages only. Game, console, projection and organizer pages are never
 * measured: players can be minors and their screens carry their answers. */
const MEASURED = [
  /^\/$/,
  /^\/a-propos$/,
  /^\/contact$/,
  /^\/mentions-legales$/,
  /^\/confidentialite$/,
  /^\/conditions$/,
  /^\/login$/,
];
export const measuredPath = (path: string) =>
  MEASURED.some((rule) => rule.test(path));

type Choice = "granted" | "denied";
const KEY = "joumble_consent";
/** Consent lasts six months, then the banner asks again. */
const LIFETIME = 182 * 24 * 60 * 60 * 1000;
const listeners = new Set<() => void>();

function read(): Choice | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (
      saved &&
      (saved.analytics === "granted" || saved.analytics === "denied") &&
      typeof saved.at === "number" &&
      Date.now() - saved.at < LIFETIME
    )
      return saved.analytics;
  } catch {
    // An unreadable choice counts as no choice.
  }
  return undefined;
}
let current = typeof window === "undefined" ? undefined : read();
let panel = false;

type ClarityQueue = ((...args: unknown[]) => void) & { q?: unknown[][] };
declare global {
  interface Window {
    clarity?: ClarityQueue;
  }
}
let loaded = false;
function load() {
  if (loaded || !CLARITY_ID) return;
  loaded = true;
  const queue: ClarityQueue = (...args: unknown[]) => {
    (queue.q ||= []).push(args);
  };
  window.clarity ||= queue;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.clarity.ms/tag/" + encodeURIComponent(CLARITY_ID);
  document.head.appendChild(script);
}
function signal(choice: Choice) {
  window.clarity?.("consentv2", {
    ad_Storage: "denied",
    analytics_Storage: choice,
  });
}
function clearCookies() {
  for (const name of ["_clck", "_clsk", "CLID", "ANONCHK", "MR", "MUID", "SM"])
    document.cookie = `${name}=; Max-Age=0; path=/`;
}

let recording = false;
/** Load Clarity on a measured page when the visitor has accepted, and stop it
 * on every other page: the app navigates without reloading, so a script loaded
 * on the home page would otherwise follow the visitor into a game. */
export function syncAnalytics(path: string) {
  const wanted =
    Boolean(CLARITY_ID) && current === "granted" && measuredPath(path);
  if (wanted) {
    if (!loaded) load();
    else if (!recording) window.clarity?.("start");
    signal("granted");
    recording = true;
  } else if (loaded && recording) {
    window.clarity?.("stop");
    recording = false;
  }
}

export function choose(choice: Choice, path: string) {
  current = choice;
  panel = false;
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ analytics: choice, at: Date.now() }),
    );
  } catch {
    // Without storage the choice holds for this visit only.
  }
  if (choice === "granted") syncAnalytics(path);
  else {
    if (loaded) {
      signal("denied");
      window.clarity?.("stop");
      recording = false;
    }
    clearCookies();
  }
  for (const listener of listeners) listener();
}
export function openConsent() {
  panel = true;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
/** Whether the banner shows: Clarity configured, a measured page, and no
 * recent choice or a visitor who asked to review it. */
export function useConsent(path: string) {
  const state = useSyncExternalStore(
    subscribe,
    () => (panel ? "panel" : current),
    () => undefined,
  );
  return {
    enabled: Boolean(CLARITY_ID),
    visible:
      Boolean(CLARITY_ID) &&
      measuredPath(path) &&
      (state === undefined || state === "panel"),
    choice: current,
  };
}
