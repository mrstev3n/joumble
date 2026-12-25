import type { QuizPhase } from "../../../shared/quiz.ts";
import type { Cue } from "../../lib/sound.ts";

export interface QuizSoundFrame {
  surface: "participant" | "projection";
  phase: QuizPhase;
  roundIndex: number;
  seconds: number | null;
  receipt: number;
  paused: boolean;
  /** Launch, remote play: the phone also plays the room screen's sounds. */
  remote?: boolean;
}

export interface QuizCue {
  cue: Cue;
  gain?: number;
  /** Milliseconds after the previous cue of the same frame. */
  delay?: number;
}

const isFinal = (phase: QuizPhase) =>
  phase === "results" || phase === "finished";

/**
 * Turns successive snapshots of a quiz into the sounds each screen should play.
 * Seconds sound once each, even when the clock is corrected backwards.
 */
export function createQuizCueTracker() {
  let previous: QuizSoundFrame | undefined;
  let lowest = Infinity;
  return (frame: QuizSoundFrame): QuizCue[] => {
    const last = previous;
    previous = frame;
    const timed = frame.phase === "countdown" || frame.phase === "question";
    if (
      !timed ||
      last?.phase !== frame.phase ||
      last.roundIndex !== frame.roundIndex
    )
      lowest = Infinity;
    const seconds = frame.seconds;
    const tick =
      timed &&
      seconds !== null &&
      Number.isInteger(seconds) &&
      seconds < lowest;
    if (tick) lowest = seconds;
    if (!last || frame.paused || last.paused || last.surface !== frame.surface)
      return [];
    const sameQuestion =
      frame.phase === "question" &&
      last.phase === "question" &&
      last.roundIndex === frame.roundIndex;
    if (frame.surface === "participant") {
      if (sameQuestion && frame.receipt > last.receipt)
        return [{ cue: "receipt" }];
      if (frame.remote) return roomCues(frame, last, tick);
      if (tick && frame.phase === "question" && seconds >= 1 && seconds <= 3)
        return [{ cue: "urgent", gain: 0.5 }];
      return [];
    }
    return roomCues(frame, last, tick);
  };
}

/** The sounds of the room screen, or of a phone played remotely. */
function roomCues(
  frame: QuizSoundFrame,
  last: QuizSoundFrame,
  tick: boolean,
): QuizCue[] {
  const seconds = frame.seconds ?? -1;
  if (tick && frame.phase === "countdown" && seconds >= 1 && seconds <= 3)
    return [{ cue: "countdown" }];
  if (frame.phase === "question" && last.phase === "countdown")
    return [{ cue: "launch" }];
  // The last second rises towards the reveal; the four before it tick.
  if (tick && frame.phase === "question" && seconds === 1)
    return [{ cue: "tension" }];
  if (tick && frame.phase === "question" && seconds >= 2 && seconds <= 5)
    return [{ cue: "urgent" }];
  if (
    frame.phase === "reveal" &&
    (last.phase !== "reveal" || last.roundIndex !== frame.roundIndex)
  ) {
    // Time ran out rather than the organizer closing early: the buzzer first.
    const ranOut =
      last.phase === "question" && last.seconds !== null && last.seconds <= 1;
    return ranOut
      ? [{ cue: "timeUp" }, { cue: "reveal", delay: 700 }]
      : [{ cue: "reveal" }];
  }
  if (frame.phase === "intermission" && last.phase !== "intermission")
    return [{ cue: "standings" }];
  if (isFinal(frame.phase) && !isFinal(last.phase)) return [{ cue: "final" }];
  return [];
}
