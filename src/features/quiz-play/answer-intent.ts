/** UI intent coordination only. The server owns acceptance, deadlines and revision checks. */
export interface AnswerContext {
  scope: string;
  roundId: string;
  phaseRevision: number;
  editable: boolean;
  multiple: boolean;
  choiceIds: string[];
  answerRevision: number;
}
export interface AnswerRequest {
  requestId: string;
  roundId: string;
  phaseRevision: number;
  expectedAnswerRevision: number;
  choiceIds: string[];
  multiple: boolean;
}
export interface AnswerReceipt {
  choiceIds: string[];
  answerRevision: number;
}
export interface AnswerIntentState {
  desired: string[];
  confirmed: string[];
  revision: number;
  receiptCount: number;
  showReceipt: boolean;
  pending: AnswerRequest | null;
  status: "idle" | "sending" | "uncertain" | "failed";
  error?: unknown;
}
/** Choice order can differ between a local toggle sequence and a server receipt. */
export function sameChoices(a: string[], b: string[]) {
  return a.length === b.length && a.every((id) => b.includes(id));
}
export function createAnswerIntent(
  send: (request: AnswerRequest) => Promise<AnswerReceipt>,
  requestId: () => string = () => crypto.randomUUID(),
  afterSend: () => void = () => {},
) {
  let context: AnswerContext | undefined;
  let state: AnswerIntentState = {
    desired: [],
    confirmed: [],
    revision: 0,
    receiptCount: 0,
    showReceipt: false,
    pending: null,
    status: "idle",
  };
  let generation = 0;
  let inFlight = false;
  let disposed = false;
  const listeners = new Set<() => void>();
  const publish = (next: AnswerIntentState) => {
    state = next;
    if (!disposed) listeners.forEach((listener) => listener());
  };
  const pump = () => {
    if (
      disposed ||
      inFlight ||
      !context?.editable ||
      (!context.multiple && state.desired.length === 0) ||
      state.status === "uncertain" ||
      state.status === "failed" ||
      sameChoices(state.desired, state.confirmed)
    )
      return;
    const pending: AnswerRequest = {
      requestId: requestId(),
      roundId: context.roundId,
      phaseRevision: context.phaseRevision,
      expectedAnswerRevision: state.revision,
      choiceIds: state.desired,
      multiple: context.multiple,
    };
    void execute(pending);
  };
  const execute = async (pending: AnswerRequest) => {
    const ticket = generation;
    inFlight = true;
    publish({ ...state, pending, status: "sending", error: undefined });
    try {
      const receipt = await send(pending);
      if (disposed || ticket !== generation || state.pending !== pending)
        return;
      // Another tab or a recovery read may already have confirmed a newer revision.
      const newer = receipt.answerRevision >= state.revision;
      const latest =
        newer &&
        sameChoices(receipt.choiceIds, state.desired) &&
        sameChoices(receipt.choiceIds, pending.choiceIds);
      publish({
        ...state,
        receiptCount: state.receiptCount + (latest ? 1 : 0),
        showReceipt: latest,
        confirmed: newer ? receipt.choiceIds : state.confirmed,
        revision: Math.max(state.revision, receipt.answerRevision),
        pending: null,
        status: "idle",
        error: undefined,
      });
    } catch (error) {
      if (disposed || ticket !== generation || state.pending !== pending)
        return;
      // A structured rejection cannot be retried as a transport failure.
      const rejected = error instanceof Error && "status" in error;
      publish({
        ...state,
        pending: rejected ? null : pending,
        status: rejected ? "failed" : "uncertain",
        error,
      });
    } finally {
      inFlight = false;
      if (!disposed) {
        afterSend();
        pump();
      }
    }
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sync(next: AnswerContext) {
      if (disposed) return;
      const changed = !context || context.scope !== next.scope;
      context = next;
      if (changed) {
        generation++;
        publish({
          desired: next.choiceIds,
          confirmed: next.choiceIds,
          revision: next.answerRevision,
          receiptCount: state.receiptCount,
          showReceipt: false,
          pending: null,
          status: "idle",
          error:
            state.error instanceof Error && "status" in state.error
              ? state.error
              : undefined,
        });
        return;
      }
      if (next.answerRevision < state.revision) return;
      const remoteChange =
        next.answerRevision > state.revision &&
        (!state.pending ||
          !sameChoices(next.choiceIds, state.pending.choiceIds));
      const recovered =
        (state.status !== "sending" && state.status !== "idle") || remoteChange;
      // Recovery restores server truth; never silently replay an old intended change.
      publish({
        ...state,
        confirmed: next.choiceIds,
        revision: next.answerRevision,
        ...(recovered
          ? {
              showReceipt: false,
              desired: next.choiceIds,
              pending: null,
              status: "idle" as const,
              error:
                state.error instanceof Error && "status" in state.error
                  ? state.error
                  : undefined,
            }
          : {}),
      });
    },
    choose(choiceId: string) {
      if (
        disposed ||
        !context?.editable ||
        state.status === "uncertain" ||
        state.status === "failed"
      )
        return;
      let desired = [choiceId];
      if (context.multiple) {
        desired = state.desired.includes(choiceId)
          ? state.desired.filter((id) => id !== choiceId)
          : [...state.desired, choiceId];
      }
      publish({ ...state, desired, showReceipt: false, error: undefined });
      pump();
    },
    retry() {
      if (
        disposed ||
        inFlight ||
        !context?.editable ||
        !state.pending ||
        state.status !== "uncertain"
      )
        return;
      void execute(state.pending);
    },
    dispose() {
      disposed = true;
      generation++;
      listeners.clear();
    },
  };
}
