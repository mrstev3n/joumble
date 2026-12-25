export const projectionReady = "joumble:quiz:projection:ready";
export const projectionLease = "joumble:quiz:projection:lease";
export const projectionReceived = "joumble:quiz:projection:received";
export function isProjectionMessage(
  event: Pick<MessageEvent, "origin" | "source" | "data">,
  source: MessageEventSource | null,
  origin: string,
  sessionId: string,
  type: string,
) {
  return Boolean(
    source &&
    event.source === source &&
    event.origin === origin &&
    event.data &&
    typeof event.data === "object" &&
    event.data.type === type &&
    event.data.sessionId === sessionId,
  );
}
/** The lease is carried only in an origin/source/session-checked message, never in a URL. */
export function pairProjectionWindow(
  projection: Window,
  sessionId: string,
  claim: () => Promise<string>,
  signal?: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    let ready = false;
    let lease: string | undefined;
    let done = false;
    const cleanup = () => {
      done = true;
      clearTimeout(timeout);
      clearInterval(closed);
      window.removeEventListener("message", receive);
      signal?.removeEventListener("abort", abort);
      lease = undefined;
    };
    const fail = (error: unknown) => {
      if (done) return;
      cleanup();
      reject(error);
    };
    const send = () => {
      if (!done && ready && lease)
        projection.postMessage(
          { type: projectionLease, sessionId, lease },
          location.origin,
        );
    };
    const receive = (event: MessageEvent) => {
      if (
        isProjectionMessage(
          event,
          projection,
          location.origin,
          sessionId,
          projectionReady,
        )
      ) {
        ready = true;
        send();
      }
      if (
        lease &&
        isProjectionMessage(
          event,
          projection,
          location.origin,
          sessionId,
          projectionReceived,
        )
      ) {
        cleanup();
        resolve();
      }
    };
    const abort = () => fail(new Error("projection_pairing_cancelled"));
    const timeout = setTimeout(
      () => fail(new Error("projection_pairing_timeout")),
      35000,
    );
    const closed = setInterval(() => {
      if (projection.closed) fail(new Error("projection_window_closed"));
    }, 500);
    window.addEventListener("message", receive);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    void claim()
      .then((value) => {
        if (!done) {
          lease = value;
          send();
        }
      })
      .catch(fail);
  });
}
