import { useCallback, useEffect, useRef, useState } from "react";
import type { QuizExpected, QuizSnapshot } from "../../shared/quiz.ts";
import { quizCommand, quizPresence, quizSnapshot } from "./quiz-client.ts";
import { ApiError } from "./client.ts";
import { quizLiveEnabled, watchQuizSession } from "./quiz-live-client.ts";
import { QUIZ_SYNC } from "../../shared/quiz-sync.ts";
import { watchRankingCorrections } from "./ranking-corrections.ts";
export type QuizRole = QuizSnapshot["role"];
const isTerminal = (data: QuizSnapshot) =>
  data.session.phase === "finished" || Boolean(data.session.archivedAt);
export function quizExpected(data: QuizSnapshot): QuizExpected {
  return {
    sessionId: data.session.id,
    phaseRevision: data.session.phaseRevision,
    driverEpoch: data.session.driverEpoch,
    questionId: data.session.currentQuestionId,
  };
}
export function quizRemaining(data: QuizSnapshot, elapsedMs = 0) {
  if (data.session.paused)
    return data.session.remainingMs === null
      ? null
      : Math.ceil(data.session.remainingMs / 1000);
  return data.session.deadline
    ? Math.max(
        0,
        Math.ceil(
          (Date.parse(data.session.deadline) -
            Date.parse(data.serverNow) -
            Math.max(0, elapsedMs)) /
            1000,
        ),
      )
    : null;
}
/** Sequential snapshot recovery. This deliberately makes no live/Realtime guarantee. */
export function useQuizSession(
  key: string | undefined,
  role: QuizRole,
  projectionLease?: string,
) {
  const [data, setData] = useState<QuizSnapshot>();
  const [error, setError] = useState<unknown>();
  const [presenceError, setPresenceError] = useState<unknown>();
  const [presenceConfirmed, setPresenceConfirmed] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [now, setNow] = useState(Date.now());
  const invoke = useRef<() => Promise<QuizSnapshot | undefined>>(
    async () => undefined,
  );
  const refresh = useCallback(() => invoke.current(), []);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight: Promise<QuizSnapshot | undefined> | undefined;
    let presenceAt = 0;
    let driving = false;
    let acceptedRevision = -1;
    let terminal = false;
    let automaticStopped = false;
    let failures = 0;
    let nextAttemptAt = 0;
    const liveMode = quizLiveEnabled();
    let connected = false;
    let stopWatch: (() => void) | undefined;
    let stopRankingWatch: (() => void) | undefined;
    let rankingChanged = false;
    let notificationRevision = -1;
    let lastReadAt = 0;
    setData(undefined);
    setError(undefined);
    setUpdatedAt(0);
    setPresenceError(undefined);
    setPresenceConfirmed(false);
    setLiveConnected(false);
    const accept = (value: QuizSnapshot) => {
      if (stopped || value.session.revision < acceptedRevision) return false;
      acceptedRevision = value.session.revision;
      terminal = isTerminal(value);
      driving =
        !terminal && role === "organizer" && Boolean(value.control?.canDrive);
      setData(value);
      setError(undefined);
      setUpdatedAt(Date.now());
      if (role === "projection" && !stopRankingWatch)
        stopRankingWatch = watchRankingCorrections(value.session.id, () => {
          rankingChanged = true;
          rereadRanking();
        });
      if (terminal) {
        setPresenceError(undefined);
        setPresenceConfirmed(false);
        stopWatch?.();
        stopWatch = undefined;
        connected = false;
        setLiveConnected(false);
      }
      return true;
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      if (stopped || terminal || automaticStopped || !key) return;
      const maintainsPresence =
        (role === "organizer" && driving) ||
        (role === "projection" && Boolean(projectionLease));
      if (!navigator.onLine || (document.hidden && !maintainsPresence)) return;
      timer = setTimeout(
        () => {
          timer = undefined;
          void read();
        },
        nextAttemptAt > Date.now()
          ? nextAttemptAt - Date.now()
          : liveMode && notificationRevision > acceptedRevision
            ? Math.max(
                0,
                lastReadAt +
                  (role === "participant"
                    ? QUIZ_SYNC.participantDebounceMs
                    : QUIZ_SYNC.staffDebounceMs) -
                  Date.now(),
              )
            : liveMode
              ? role !== "participant"
                ? QUIZ_SYNC.staffPresenceMs
                : connected
                  ? QUIZ_SYNC.recoveryMs
                  : QUIZ_SYNC.degradedMs
              : 1500,
      );
    };
    const failed = (error: unknown, snapshotFailure = false) => {
      failures = Math.min(failures + 1, 6);
      nextAttemptAt = Date.now() + Math.min(60000, 1500 * 2 ** failures);
      // An expired identity or a removed session requires an explicit user retry.
      if (
        snapshotFailure &&
        error instanceof ApiError &&
        [401, 403, 404].includes(error.status)
      ) {
        automaticStopped = true;
        if (role === "participant") setData(undefined);
        stopWatch?.();
        stopWatch = undefined;
        connected = false;
        setLiveConnected(false);
      }
    };
    const recovered = () => {
      failures = 0;
      nextAttemptAt = 0;
      automaticStopped = false;
      if (liveMode && !terminal && !stopWatch && key)
        stopWatch = watchQuizSession(key, role, {
          connected: (value) => {
            if (stopped) return;
            connected = value;
            setLiveConnected(value);
            schedule();
          },
          invalidate: (revision) => {
            if (stopped) return;
            notificationRevision = Math.max(notificationRevision, revision);
            schedule();
          },
        });
    };
    const read = (explicit = false): Promise<QuizSnapshot | undefined> => {
      if (inFlight) return inFlight;
      const maintainsPresence =
        !terminal &&
        ((role === "projection" && Boolean(projectionLease)) ||
          (role === "organizer" && driving));
      if (
        !key ||
        stopped ||
        !navigator.onLine ||
        (document.hidden && !maintainsPresence)
      ) {
        schedule();
        return Promise.resolve(undefined);
      }
      if (
        !explicit &&
        (terminal || automaticStopped || Date.now() < nextAttemptAt)
      ) {
        schedule();
        return Promise.resolve(undefined);
      }
      inFlight = (async () => {
        lastReadAt = Date.now();
        try {
          const value = await quizSnapshot(key, role);
          if (!accept(value)) return;
          if (!terminal && Date.now() - presenceAt >= 3000) {
            presenceAt = Date.now();
            try {
              if (role === "projection" && projectionLease)
                await quizPresence(key, projectionLease);
              else if (role === "organizer" && value.control?.canDrive)
                await quizCommand("heartbeat", quizExpected(value));
              if (!stopped) {
                setPresenceError(undefined);
                setPresenceConfirmed(
                  role === "projection" && Boolean(projectionLease),
                );
              }
            } catch (e) {
              if (
                !stopped &&
                role === "organizer" &&
                e instanceof ApiError &&
                e.status === 409 &&
                ["conflict_revision", "conflict_driver"].includes(e.code)
              ) {
                // A control command may advance the phase between the read and this automatic heartbeat.
                // Recover once, sequentially, without replaying the stale heartbeat or hiding user-command errors.
                const fresh = await quizSnapshot(key, role);
                if (accept(fresh)) {
                  setPresenceError(undefined);
                  setPresenceConfirmed(false);
                  recovered();
                  return fresh;
                }
                return;
              }
              if (!stopped) {
                setPresenceError(e);
                setPresenceConfirmed(false);
                failed(e);
              }
              return value;
            }
          }
          recovered();
          return value;
        } catch (e) {
          if (!stopped) {
            setError(e);
            failed(e, true);
          }
        }
      })().finally(() => {
        inFlight = undefined;
        schedule();
        rereadRanking();
      });
      return inFlight;
    };
    const rereadRanking = () => {
      if (
        stopped ||
        !rankingChanged ||
        inFlight ||
        document.hidden ||
        !navigator.onLine
      )
        return;
      rankingChanged = false;
      void read(true);
    };
    const explicitRead = () => read(true);
    invoke.current = explicitRead;
    const wake = () => {
      setOnline(navigator.onLine);
      if (rankingChanged) rereadRanking();
      else if (navigator.onLine) void read();
    };
    window.addEventListener("online", wake);
    window.addEventListener("offline", wake);
    document.addEventListener("visibilitychange", wake);
    void read();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stopWatch?.();
      stopRankingWatch?.();
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", wake);
      document.removeEventListener("visibilitychange", wake);
      if (invoke.current === explicitRead)
        invoke.current = async () => undefined;
    };
  }, [key, role, projectionLease]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return {
    data,
    error,
    presenceError,
    presenceConfirmed,
    degraded: Boolean(
      quizLiveEnabled() && data && !isTerminal(data) && !liveConnected,
    ),
    refresh,
    online,
    updatedAt,
    stale:
      !online ||
      Boolean(error) ||
      Boolean(
        updatedAt &&
        now - updatedAt >
          (quizLiveEnabled() ? QUIZ_SYNC.recoveryMs + 15000 : 6000) &&
        data &&
        !isTerminal(data),
      ),
    seconds: data ? quizRemaining(data, now - updatedAt) : null,
  };
}
