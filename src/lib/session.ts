import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, subscribe } from "./client.ts";
import { recoverSnapshots } from "./recovery.ts";
import { watchRankingCorrections } from "./ranking-corrections.ts";
import type { Snapshot } from "../../shared/contracts.ts";
export function useSession(
  key: string | undefined,
  kind: "organizer" | "participant" | "screen",
) {
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState<unknown>();
  const [connected, setConnected] = useState(false);
  const alive = useRef(true);
  const generation = useRef(0);
  const recoveryWake = useRef<(() => void) | undefined>();
  const refresh = useCallback(async () => {
    if (!key) return;
    const ticket = ++generation.current;
    try {
      const value = await api<Snapshot>(
        (kind === "screen" ? "/projection/" : "/sessions/") +
          encodeURIComponent(key),
        {},
        kind === "participant" ? "participant" : "organizer",
      );
      if (alive.current && ticket === generation.current) {
        setData(value);
        setError(undefined);
      }
    } catch (e) {
      if (alive.current && ticket === generation.current) {
        if (
          kind === "participant" &&
          e instanceof ApiError &&
          [401, 403, 404].includes(e.status)
        )
          setData(undefined);
        setError(e);
      }
    }
  }, [key, kind]);
  useEffect(() => {
    alive.current = true;
    setData(undefined);
    void refresh();
    const online = () => {
      if (recoveryWake.current) recoveryWake.current();
      else void refresh();
    };
    window.addEventListener("online", online);
    return () => {
      alive.current = false;
      window.removeEventListener("online", online);
    };
  }, [refresh]);
  useEffect(() => {
    if (!data?.session.id) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changed = () => {
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined;
          void refresh();
        }, 120);
    };
    const stop = subscribe(data.session.id, kind, changed, setConnected);
    return () => {
      stop();
      if (timer) clearTimeout(timer);
    };
  }, [data?.session.id, data?.session.state, kind, refresh]);
  useEffect(() => {
    if (kind !== "screen" || !data?.session.id) return;
    return watchRankingCorrections(data.session.id, () => void refresh());
  }, [kind, data?.session.id, refresh]);
  useEffect(() => {
    if (
      connected ||
      !data ||
      !["lobby", "running", "review"].includes(data.session.state)
    )
      return;
    // Degraded only: sequential reads, paused in hidden/offline tabs; live stops recovery.
    // Phones are most of the room, so they read less often than the console and the screen.
    const recovery = recoverSnapshots(
      refresh,
      () => navigator.onLine && !document.hidden,
      kind === "participant" ? 20_000 : 12_000,
    );
    recoveryWake.current = recovery.wake;
    document.addEventListener("visibilitychange", recovery.wake);
    window.addEventListener("offline", recovery.wake);
    return () => {
      recovery.stop();
      if (recoveryWake.current === recovery.wake)
        recoveryWake.current = undefined;
      document.removeEventListener("visibilitychange", recovery.wake);
      window.removeEventListener("offline", recovery.wake);
    };
  }, [connected, data?.session.id, data?.session.state, refresh]);
  useEffect(() => {
    if (
      kind !== "organizer" ||
      !connected ||
      !data ||
      !["lobby", "running", "review"].includes(data.session.state)
    )
      return;
    const timer = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) void refresh();
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [kind, connected, data?.session.id, data?.session.state, refresh]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  // Each server snapshot corrects the local countdown; the server still enforces expiry.
  const clock = useRef({ server: Date.now(), local: Date.now() });
  useEffect(() => {
    if (data)
      clock.current = {
        server: Date.parse(data.serverNow || new Date().toISOString()),
        local: Date.now(),
      };
    setNow(Date.now());
  }, [data]);
  const seconds = data?.session.endsAt
    ? Math.max(
        0,
        Math.ceil(
          (Date.parse(data.session.endsAt) -
            (clock.current.server + Math.max(0, now - clock.current.local))) /
            1000,
        ),
      )
    : null;
  const expired = useRef(false);
  useEffect(() => {
    if (
      seconds === 0 &&
      data?.session.state === "running" &&
      !expired.current
    ) {
      expired.current = true;
      void refresh();
    }
    if (seconds !== 0) expired.current = false;
  }, [seconds, data?.session.state, refresh]);
  return { data, error, connected, refresh, seconds };
}
