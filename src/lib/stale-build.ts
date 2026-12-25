/**
 * After a release, a page opened earlier still asks for the previous build's
 * files, which no longer exist. A failed screen import is that case: the page
 * reloads once to pick up the new build instead of showing an error.
 */
const key = "joumble.stale-reload";

export function isStaleBuild(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|module script|Unable to preload/i.test(
    message,
  );
}

/** Reloads unless it already did so in the last minute, so it never loops. */
export function reloadForNewBuild() {
  try {
    const last = Number(sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}
