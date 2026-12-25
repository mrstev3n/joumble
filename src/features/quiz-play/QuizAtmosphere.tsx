import { useEffect, useRef, useState } from "react";
import type { QuizPhase } from "../../../shared/quiz.ts";
import { armSound, playSound, type Surface } from "../../lib/sound.ts";
import { SoundToggle } from "../../ui/SoundToggle.tsx";
import { createQuizCueTracker, type QuizSoundFrame } from "./quiz-audio.ts";

export function QuizAtmosphere({
  phase,
  roundIndex,
  paused,
  surface = "participant",
  seconds = null,
  receipt = 0,
  remote = false,
}: {
  phase: QuizPhase;
  roundIndex: number;
  paused: boolean;
  surface?: QuizSoundFrame["surface"];
  seconds?: number | null;
  receipt?: number;
  /** Remotely the phone also plays the sounds of the room screen. */
  remote?: boolean;
}) {
  const [nextCue] = useState(createQuizCueTracker);
  const screen: Surface = surface === "projection" ? "projection" : "player";
  const timers = useRef<number[]>([]);
  useEffect(() => armSound(screen), [screen]);
  // A delayed cue survives the next snapshot; only leaving the screen cancels it.
  useEffect(
    () => () => timers.current.forEach((timer) => window.clearTimeout(timer)),
    [],
  );
  useEffect(() => {
    let wait = 0;
    for (const { cue, gain, delay = 0 } of nextCue({
      phase,
      roundIndex,
      paused,
      surface,
      seconds,
      receipt,
      remote,
    })) {
      wait += delay;
      if (wait)
        timers.current.push(
          window.setTimeout(() => playSound(cue, screen, { gain }), wait),
        );
      else playSound(cue, screen, { gain });
    }
  }, [
    nextCue,
    phase,
    roundIndex,
    paused,
    surface,
    seconds,
    receipt,
    remote,
    screen,
  ]);
  return <SoundToggle surface={screen} />;
}
