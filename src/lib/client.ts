import {
  createRealtimeClient,
  type RealtimeClient,
  type SealedLiveQuery,
  type MaterializedLiveQuerySubscription,
} from "@neon/realtime/client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AppConfig, Command } from "../../shared/contracts.ts";
let config: AppConfig;
let host: SupabaseClient | undefined;
let guest: SupabaseClient | undefined;

/** « Se souvenir de moi ». Ticked, the organizer session stays across visits.
 * Unticked, it lasts until the browser closes: a cookie without an expiry date
 * marks the open browser, shared by every tab, and a session found without it
 * is dropped. */
const REMEMBER = "joumble_remember";
const ALIVE = "joumble_alive";
const ORGANIZER_SESSION = "joumble_organizer";
export function rememberSignIn(remember: boolean) {
  try {
    if (remember) localStorage.setItem(REMEMBER, "1");
    else localStorage.removeItem(REMEMBER);
  } catch {
    // Without storage the session cannot outlive the visit anyway.
  }
  markAlive();
}
function markAlive() {
  if (typeof document === "undefined") return;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ALIVE}=1; path=/; SameSite=Lax${secure}`;
}
/**
 * Where the organizer's last lists are kept between visits: they last as long
 * as the session itself, so a forgotten session takes them along.
 */
export const ORGANIZER_LISTS = "joumble_organizer_lists";
export function organizerStorage(): Storage | undefined {
  try {
    return localStorage.getItem(REMEMBER) === "1"
      ? localStorage
      : sessionStorage;
  } catch {
    return undefined;
  }
}
export function forgetOrganizerLists() {
  try {
    localStorage.removeItem(ORGANIZER_LISTS);
    sessionStorage.removeItem(ORGANIZER_LISTS);
  } catch {
    // Nothing was kept.
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("joumble:signed-out"));
}
function dropForgottenSession() {
  try {
    const alive = document.cookie
      .split("; ")
      .some((part) => part === `${ALIVE}=1`);
    if (!alive && localStorage.getItem(REMEMBER) !== "1") {
      localStorage.removeItem(ORGANIZER_SESSION);
      localStorage.removeItem(ORGANIZER_LISTS);
    }
  } catch {
    // Unreadable storage holds no session to drop.
  }
}
if (typeof window !== "undefined") dropForgottenSession();

/**
 * The public configuration is kept on the device: the next visit starts
 * without waiting for the server, and the fresh copy is stored for the visit
 * after. The first visit, or a change of mode, still waits for the server.
 */
const configKey = "joumble.config";
async function fetchConfig() {
  const fresh: AppConfig = await fetch("/api/v1/config").then((r) => {
    if (!r.ok) throw new Error("config_unavailable");
    return r.json();
  });
  try {
    localStorage.setItem(configKey, JSON.stringify(fresh));
  } catch {
    // Private browsing: the next visit waits for the server again.
  }
  return fresh;
}
function keptConfig(): AppConfig | undefined {
  try {
    const kept = localStorage.getItem(configKey);
    return kept ? (JSON.parse(kept) as AppConfig) : undefined;
  } catch {
    return undefined;
  }
}
export async function initialize() {
  const kept = keptConfig();
  const fresh = fetchConfig();
  config = kept ?? (await fresh);
  if (kept)
    void fresh
      .then((next) => {
        // Another mode or project: reload once with the right settings.
        if (
          next.mode !== kept.mode ||
          next.supabaseUrl !== kept.supabaseUrl ||
          next.publishableKey !== kept.publishableKey
        )
          location.reload();
        // Same project: the other settings take effect at once.
        else config = next;
      })
      .catch(() => {});
  if (config.configured && config.mode !== "local") {
    host = createClient(config.supabaseUrl!, config.publishableKey!, {
      auth: { storageKey: ORGANIZER_SESSION },
    });
    // A session opened by a link (password reset) also lasts the visit.
    host.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") markAlive();
    });
    if (config.mode === "supabase")
      guest = createClient(config.supabaseUrl!, config.publishableKey!, {
        auth: { storageKey: "joumble_participant" },
      });
  }
  return config;
}
export const appConfig = () => config;
export const supabase = (actor: "organizer" | "participant" = "organizer") =>
  actor === "organizer" ? host : guest;
export async function token(actor: "organizer" | "participant" = "organizer") {
  if (config.mode === "local")
    return actor === "participant"
      ? (sessionStorage.getItem("joumble_participant") ??
          localStorage.getItem("joumble_participant"))
      : sessionStorage.getItem("joumble_organizer");
  if (config.mode === "neon" && actor === "participant") {
    const value = localStorage.getItem("joumble_guest_" + config.environment);
    if (!value) return null;
    try {
      const exp = JSON.parse(
        atob(value.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")),
      ).exp;
      if (typeof exp !== "number" || exp * 1000 <= Date.now()) return null;
    } catch {
      return null;
    }
    return value;
  }
  return (
    (await supabase(actor)?.auth.getSession())?.data.session?.access_token ||
    null
  );
}
export async function localIdentity(
  role: "organizer" | "other" | "guest" | "applicant",
) {
  const response = await fetch("/api/v1/local/identity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!response.ok) throw new Error("service_unavailable");
  const data = (await response.json()) as { token: string };
  if (role === "guest") localStorage.setItem("joumble_participant", data.token);
  else sessionStorage.setItem("joumble_organizer", data.token);
}
let participantCreation: Promise<void> | undefined;
export async function ensureParticipant(captchaToken?: string, code?: string) {
  const existing = await token("participant");
  if (existing) {
    if (config.mode !== "local") return;
    // Only an explicit Join revalidates a local identity after a server restart.
    try {
      await api("/profile", {}, "participant");
      return;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      for (const storage of [sessionStorage, localStorage]) {
        if (storage.getItem("joumble_participant") === existing)
          storage.removeItem("joumble_participant");
      }
    }
  }
  if (participantCreation) return participantCreation;
  participantCreation = (async () => {
    // Concurrent route changes share this creation; a late response cannot replace it.
    if (await token("participant")) return;
    if (config.mode === "local") return localIdentity("guest");
    if (config.mode === "neon") {
      const data = await api<{ token: string }>(
        "/guest",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, captchaToken }),
        },
        "participant",
      );
      localStorage.setItem("joumble_guest_" + config.environment, data.token);
      return;
    }
    const { error } = await guest!.auth.signInAnonymously({
      options: { captchaToken },
    });
    if (error) throw new Error("guest_unavailable");
  })().finally(() => {
    participantCreation = undefined;
  });
  return participantCreation;
}
export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}
let lastWrite = 0;
/** When this tab last changed something on the server; lists older than that reload. */
export const lastWriteAt = () => lastWrite;
export async function api<T>(
  path: string,
  options: RequestInit = {},
  actor: "organizer" | "participant" = "organizer",
): Promise<T> {
  const access = await token(actor);
  const headers = new Headers(options.headers);
  if (access) headers.set("Authorization", "Bearer " + access);
  const response = await fetch("/api/v1" + path, { ...options, headers });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new ApiError(data.error || "service_unavailable", response.status);
  // Marking a notification read changes no list: the lists need not reload.
  if (
    (options.method ?? "GET").toUpperCase() !== "GET" &&
    !path.startsWith("/notifications/")
  )
    lastWrite = Date.now();
  return data;
}
export async function command<T = Record<string, string>>(
  action: Command,
  payload: Record<string, unknown>,
  actor: "organizer" | "participant" = "organizer",
) {
  const id = crypto.randomUUID();
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": id },
    body: JSON.stringify(payload),
  };
  // Replay only transport failures with the SAME id; business errors are never retried.
  try {
    return await api<T>("/commands/" + action, options, actor);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return api<T>("/commands/" + action, options, actor);
  }
}
/**
 * Whether this tab already opened the organizer space. Pages then show at
 * once while the access is checked again in the background; the server
 * refuses the data anyway if the access was withdrawn.
 */
const grantKey = "joumble_organizer_granted";
export function organizerGranted() {
  try {
    return sessionStorage.getItem(grantKey) === "1";
  } catch {
    return false;
  }
}
export function grantOrganizer(value: boolean) {
  try {
    if (value) sessionStorage.setItem(grantKey, "1");
    else sessionStorage.removeItem(grantKey);
  } catch {
    // Private browsing: the check simply runs before each visit.
  }
}
export async function logout() {
  grantOrganizer(false);
  forgetOrganizerLists();
  if (config.mode === "local") sessionStorage.removeItem("joumble_organizer");
  else await host?.auth.signOut({ scope: "local" });
}
let liveClient: RealtimeClient | undefined;
export function subscribe(
  sessionId: string,
  channel: "screen" | "organizer" | "participant",
  onChange: () => void,
  onStatus: (v: boolean) => void,
) {
  if (config.mode === "local") {
    const events = new EventSource("/api/v1/local/events/" + sessionId);
    events.addEventListener("changed", () => {
      onStatus(true);
      onChange();
    });
    events.onerror = () => onStatus(false);
    return () => events.close();
  }
  if (config.mode === "neon") {
    liveClient ||= createRealtimeClient({ url: config.realtimeUrl! });
    let stopped = false,
      failures = 0,
      sub: MaterializedLiveQuerySubscription<{ revision: number }> | undefined,
      timer: ReturnType<typeof setTimeout> | undefined;
    const renew = async () => {
      try {
        const query = await api<SealedLiveQuery<{ revision: number }>>(
          `/live/${channel}/${sessionId}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          },
          channel === "participant" ? "participant" : "organizer",
        );
        if (stopped) return;
        if (sub) await sub.renew(query);
        else {
          sub = liveClient!.subscribe(query);
          sub.onChange(({ status, data }) => {
            onStatus(status === "live");
            if (status === "live" && data) onChange();
          });
        }
        if (stopped) return;
        failures = 0;
        timer = setTimeout(
          () => void renew(),
          Math.max(1000, query.expiresAt - Date.now() - 30000),
        );
      } catch (e) {
        if (stopped) return;
        onStatus(false);
        // A rejected subscription fails the same way every time and each attempt
        // reads the whole game: retry a few times, slower each time, then leave
        // the screen to its periodic refresh.
        failures += 1;
        if ((!(e instanceof ApiError) || e.status >= 500) && failures <= 3)
          timer = setTimeout(() => void renew(), 5000 * 3 ** (failures - 1));
      }
    };
    void renew();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sub?.unsubscribe();
    };
  }
  const client = channel === "organizer" ? host : guest;
  if (!client) return () => {};
  const sub = client
    .channel(`joumble:${channel}:${sessionId}`, { config: { private: true } })
    .on("broadcast", { event: "changed" }, onChange)
    .subscribe((status) => {
      onStatus(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") onChange();
    });
  return () => {
    void client.removeChannel(sub);
  };
}

export async function claimInvitation(code: string) {
  return api<{ organizer: boolean }>("/invitations/claim", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify({ code: code.trim() }),
  });
}
