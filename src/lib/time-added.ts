import { useEffect, useRef, useState } from "react";

/**
 * Minutes the organizer just added to the running clock, for a short notice
 * next to the timer. Null once the notice has been shown.
 */
export function useTimeAdded(endsAt: string | null | undefined, holdMs = 4500) {
  const previous = useRef(endsAt);
  const [added, setAdded] = useState<number | null>(null);
  useEffect(() => {
    const before = previous.current ? Date.parse(previous.current) : NaN;
    const after = endsAt ? Date.parse(endsAt) : NaN;
    previous.current = endsAt;
    if (!Number.isFinite(before) || !Number.isFinite(after)) return;
    const minutes = Math.round((after - before) / 60_000);
    if (minutes < 1) return;
    setAdded(minutes);
    const timer = window.setTimeout(() => setAdded(null), holdMs);
    return () => window.clearTimeout(timer);
  }, [endsAt, holdMs]);
  return added;
}
