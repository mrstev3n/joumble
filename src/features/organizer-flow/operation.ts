// A screen owns its operations. Leaving it invalidates every pending callback.
export function createOperationScope() {
  let active = true;
  let busy = false;
  return {
    get active() {
      return active;
    },
    dispose() {
      active = false;
    },
    async run<T>(
      operation: () => Promise<T>,
      callbacks: {
        success?: (value: T) => void;
        error: (error: unknown) => void;
        settled?: () => void;
      },
    ): Promise<boolean> {
      if (!active || busy) return false;
      busy = true;
      try {
        const value = await operation();
        if (!active) return false;
        callbacks.success?.(value);
        return true;
      } catch (error) {
        if (active) callbacks.error(error);
        return false;
      } finally {
        busy = false;
        if (active) callbacks.settled?.();
      }
    },
  };
}
