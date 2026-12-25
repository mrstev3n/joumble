import { api, appConfig } from "./client.ts";
import type { QuizRole } from "./quiz-session.ts";
import { QUIZ_SYNC } from "../../shared/quiz-sync.ts";

interface WatchCallbacks {
  connected(value: boolean): void;
  invalidate(revision: number): void;
}
export function quizLiveEnabled() {
  return typeof appConfig === "function" && appConfig()?.quizLive === true;
}
/** Notification-only channel. Commands continue through authenticated HTTP. */
export function watchQuizSession(
  key: string,
  role: QuizRole,
  callbacks: WatchCallbacks,
): () => void {
  let stopped = false;
  let socket: WebSocket | undefined;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  let attempts = 0;
  let request: AbortController | undefined;
  let handshake: ReturnType<typeof setTimeout> | undefined;
  let reportedConnected = false;
  const report = (value: boolean) => {
    if (value === reportedConnected || stopped) return;
    reportedConnected = value;
    callbacks.connected(value);
  };
  const clearPing = () => {
    if (ping) clearInterval(ping);
    ping = undefined;
  };
  const retry = () => {
    if (stopped) return;
    attempts = Math.min(attempts + 1, 6);
    reconnect = setTimeout(
      () => void connect(),
      Math.min(60000, 1000 * 2 ** attempts),
    );
  };
  const connect = async () => {
    if (stopped) return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const path = "/quiz/live/" + encodeURIComponent(key);
      const options = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projection: role === "projection" }),
        signal: controller.signal,
      };
      let ticket: { ticket: string; sessionId: string };
      if (role === "projection") {
        const response = await fetch("/api/v1" + path, options);
        if (!response.ok) throw new Error("service_unavailable");
        ticket = await response.json();
      } else ticket = await api(path, options, role);
      if (stopped) return;
      const scheme = location.protocol === "https:" ? "wss:" : "ws:";
      const current = new WebSocket(
        scheme +
          "//" +
          location.host +
          "/api/v1/quiz/live/" +
          encodeURIComponent(ticket.sessionId),
        ["joumble-quiz-v1", "ticket." + ticket.ticket],
      );
      socket = current;
      let lastAliveAt = Date.now();
      const disconnect = () => {
        if (socket !== current || stopped) return;
        report(false);
        clearPing();
        current.close();
      };
      handshake = setTimeout(disconnect, 10000);
      current.onopen = () => {
        if (stopped || socket !== current) return;
        if (handshake) clearTimeout(handshake);
        handshake = undefined;
        lastAliveAt = Date.now();
        attempts = 0;
        report(true);
        clearPing();
        ping = setInterval(() => {
          if (Date.now() - lastAliveAt > 45000) {
            disconnect();
            return;
          }
          if (current.readyState === WebSocket.OPEN) current.send("ping");
        }, QUIZ_SYNC.pingMs);
      };
      current.onmessage = (message) => {
        if (stopped || socket !== current) return;
        lastAliveAt = Date.now();
        if (message.data === "pong") return;
        try {
          const value = JSON.parse(String(message.data));
          if (
            ["ready", "invalidate"].includes(value.type) &&
            Number.isSafeInteger(value.revision) &&
            value.revision >= 0
          )
            callbacks.invalidate(value.revision);
        } catch {
          current.close(1008, "Invalid notification");
        }
      };
      current.onerror = () => current.close();
      current.onclose = () => {
        if (stopped || socket !== current) return;
        socket = undefined;
        if (handshake) clearTimeout(handshake);
        handshake = undefined;
        clearPing();
        report(false);
        retry();
      };
    } catch {
      if (!stopped) {
        report(false);
        retry();
      }
    } finally {
      clearTimeout(timeout);
      if (request === controller) request = undefined;
    }
  };
  void connect();
  return () => {
    stopped = true;
    if (reconnect) clearTimeout(reconnect);
    request?.abort();
    if (handshake) clearTimeout(handshake);
    clearPing();
    socket?.close(1000, "View closed");
  };
}
