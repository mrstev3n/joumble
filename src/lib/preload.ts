/**
 * Fetches a screen's code before it is opened, so moving from one page to the
 * next shows the page at once instead of a loading screen. A link pointed at
 * or focused starts its screen; the organizer space also fetches its usual
 * screens in the background once it is open. Nothing is fetched when the
 * device asks to save data.
 */
const screens: [RegExp, () => Promise<unknown>][] = [
  [
    /^\/app\/quiz\/session\//,
    () => import("../features/quiz-control/QuizControl.tsx"),
  ],
  [/^\/app\/quiz\//, () => import("../features/QuizEditor.tsx")],
  [/^\/app\/(new|edit\/)/, () => import("../features/ActivityEditor.tsx")],
  [/^\/app\/session\//, () => import("../features/SessionControl.tsx")],
  [/^\/app\/admin/, () => import("../features/Admin.tsx")],
  [/^\/app/, () => import("../features/organizer-space/pages.ts")],
  [/^\/login/, () => import("../features/Organizer.tsx")],
  [/^\/aide/, () => import("../features/help/HelpCenter.tsx")],
  [
    /^\/(fonctionnement|cas-d-utilisation|questions)/,
    () => import("../features/marketing/ProductPages.tsx"),
  ],
  [
    /^\/(a-propos|contact|mentions-legales|confidentialite|conditions)/,
    () => import("../features/marketing/InfoPages.tsx"),
  ],
  [/^\/(join|quiz\/join)/, () => import("../features/Participant.tsx")],
  [/^\/$/, () => import("../features/Landing.tsx")],
];

const started = new Set<() => Promise<unknown>>();
const saving = () =>
  Boolean(
    (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection?.saveData,
  );

export function preloadScreen(path: string) {
  const load = screens.find(([pattern]) => pattern.test(path))?.[1];
  if (!load || started.has(load) || saving()) return;
  started.add(load);
  // A failed fetch is retried when the page is really opened.
  load().catch(() => started.delete(load));
}

const idle = (run: () => void) => {
  if (typeof requestIdleCallback === "function")
    requestIdleCallback(run, { timeout: 3000 });
  else setTimeout(run, 1500);
};

/** The screens an organizer opens most, fetched one by one when the page is idle. */
export function preloadOrganizer() {
  const queue = [
    "/app",
    "/app/quiz/edit/",
    "/app/quiz/session/",
    "/app/edit/",
    "/app/session/",
  ];
  const next = () => {
    const path = queue.shift();
    if (!path) return;
    preloadScreen(path);
    idle(next);
  };
  idle(next);
}

/** Starts a screen as soon as a link to it is pointed at, touched or focused. */
export function preloadOnIntent() {
  const intent = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.("a[href^='/']");
    if (link) preloadScreen(new URL((link as HTMLAnchorElement).href).pathname);
  };
  for (const type of ["pointerover", "touchstart", "focusin"])
    document.addEventListener(type, intent, { passive: true });
}
