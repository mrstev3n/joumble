import type { Snapshot } from "../../../shared/contracts.ts";

export type LookupState = {
  code: string;
  status: "idle" | "loading" | "ready" | "error";
  preview?: Snapshot;
  error?: unknown;
};

// Every edit/search invalidates earlier responses, including their errors.
export function createSessionLookup(
  load: (code: string) => Promise<Snapshot>,
  initialCode = "",
) {
  let generation = 0;
  let state: LookupState = { code: initialCode, status: "idle" };
  const listeners = new Set<() => void>();
  const publish = (next: LookupState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reset(code: string) {
      generation++;
      publish({ code, status: "idle" });
    },
    invalidate() {
      generation++;
    },
    async search(code: string) {
      const ticket = ++generation;
      code = code.trim();
      if (!code) {
        publish({ code, status: "idle" });
        return;
      }
      publish({ code, status: "loading" });
      try {
        const preview = await load(code);
        if (ticket === generation) publish({ code, status: "ready", preview });
      } catch (error) {
        if (ticket === generation) publish({ code, status: "error", error });
      }
    },
  };
}

// Locks synchronously, before React has rendered a disabled button.
export function createActionGate() {
  let busy = false;
  return {
    async run(action: () => Promise<void>) {
      if (busy) return;
      busy = true;
      try {
        await action();
      } finally {
        busy = false;
      }
    },
  };
}

export function canSubmit(
  snapshot: Snapshot | undefined,
  seconds: number | null,
) {
  return Boolean(
    snapshot?.participant &&
    snapshot.session.state === "running" &&
    seconds !== null &&
    seconds > 0,
  );
}

// The personal read still returns a seat after "leave", but the server refuses its
// presence and its submissions until the same identity joins again.
export async function reopenParticipation(
  probe: () => Promise<unknown>,
  rejoin: () => Promise<unknown>,
) {
  try {
    await probe();
  } catch (error) {
    // A finished game or a network failure stays with the game screen.
    if ((error as { code?: unknown } | null)?.code !== "forbidden") return;
    await rejoin();
  }
}
