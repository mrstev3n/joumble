/**
 * How far the question image is uncovered, from the time the server gives:
 * 0 when the question opens, 1 when its time is up. A paused question keeps
 * its value, since the server then stops the remaining time.
 */
export function revealProgress(
  seconds: number | null,
  answerSeconds: number | undefined,
): number {
  if (seconds === null || !answerSeconds) return 0;
  return Math.min(1, Math.max(0, 1 - seconds / answerSeconds));
}

/** One tile is open from the start, and the last opens when time is up. */
export function openTileCount(size: number, progress: number): number {
  const count = size * size;
  return Math.min(count, 1 + Math.floor(progress * (count - 1)));
}
