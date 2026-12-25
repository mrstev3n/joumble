/** Degraded recovery. Wake events coalesce behind an existing request. */
export function recoverSnapshots(
  refresh: () => Promise<unknown>,
  canRefresh: () => boolean,
  delay = 12000,
) {
  let stopped = false,
    running = false,
    again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cycle = async () => {
    if (stopped || !canRefresh()) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      await refresh();
    } catch {
      // The caller owns the visible error; identity is never replaced here.
    } finally {
      running = false;
    }
    if (!stopped && canRefresh()) {
      timer = setTimeout(() => void cycle(), again ? 0 : delay);
      again = false;
    }
  };
  timer = setTimeout(() => void cycle(), delay);
  return {
    wake() {
      if (timer) clearTimeout(timer);
      void cycle();
    },
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
