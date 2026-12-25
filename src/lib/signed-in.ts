import { useEffect, useState } from "react";
import { appConfig, supabase, token } from "./client.ts";

/** A stored session is enough to pick the first label; the token check
 * corrects it once the client has refreshed or dropped that session. */
function storedSession() {
  try {
    const mode = appConfig()?.mode;
    if (!mode) return false;
    if (mode === "local")
      return Boolean(sessionStorage.getItem("joumble_organizer"));
    return Boolean(localStorage.getItem("joumble_organizer"));
  } catch {
    return false;
  }
}

/** Whether this browser holds an organizer session, for public pages. */
export function useSignedIn() {
  const [signedIn, setSignedIn] = useState(storedSession);
  useEffect(() => {
    let active = true;
    const check = () =>
      token("organizer")
        .then((value) => active && setSignedIn(Boolean(value)))
        .catch(() => active && setSignedIn(false));
    void check();
    // Auth calls inside the callback can wait on the lock it holds: defer them.
    const listener = supabase()?.auth.onAuthStateChange(() => {
      setTimeout(() => void check(), 0);
    });
    return () => {
      active = false;
      listener?.data.subscription.unsubscribe();
    };
  }, []);
  return signedIn;
}
