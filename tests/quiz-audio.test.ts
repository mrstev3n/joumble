import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createQuizCueTracker,
  type QuizSoundFrame,
} from "../src/features/quiz-play/quiz-audio.ts";

const frame = (overrides: Partial<QuizSoundFrame> = {}): QuizSoundFrame => ({
  surface: "projection",
  phase: "lobby",
  roundIndex: 0,
  receipt: 0,
  seconds: null,
  paused: false,
  ...overrides,
});
const names = (cues: { cue: string }[]) => cues.map((item) => item.cue);

test("projection sounds only observed countdown seconds, without repeats on clock corrections", () => {
  const track = createQuizCueTracker();
  assert.deepEqual(track(frame()), []);
  const countdown = (seconds: number | null, paused = false) =>
    names(track(frame({ phase: "countdown", seconds, paused })));
  assert.deepEqual(countdown(4), []);
  assert.deepEqual(countdown(3), ["countdown"]);
  assert.deepEqual(countdown(2), ["countdown"]);
  assert.deepEqual(countdown(3), []);
  assert.deepEqual(countdown(2), []);
  assert.deepEqual(countdown(1), ["countdown"]);
  assert.deepEqual(countdown(0), []);
  assert.deepEqual(names(track(frame({ phase: "question", seconds: 20 }))), [
    "launch",
  ]);
  assert.deepEqual(countdown(3, true), []);
  assert.deepEqual(countdown(2), []);
  assert.deepEqual(countdown(1), ["countdown"]);
});

test("projection ticks seconds five to two, rises on the last one, then marks time running out, the reveal, standings and the final once", () => {
  const track = createQuizCueTracker();
  track(frame({ phase: "countdown", seconds: 1 }));
  assert.deepEqual(names(track(frame({ phase: "question", seconds: 10 }))), [
    "launch",
  ]);
  assert.deepEqual(
    names(track(frame({ phase: "question", seconds: 6, receipt: 1 }))),
    [],
  );
  assert.deepEqual(names(track(frame({ phase: "question", seconds: 5 }))), [
    "urgent",
  ]);
  assert.deepEqual(names(track(frame({ phase: "question", seconds: 5 }))), []);
  assert.deepEqual(names(track(frame({ phase: "question", seconds: 2 }))), [
    "urgent",
  ]);
  assert.deepEqual(names(track(frame({ phase: "question", seconds: 1 }))), [
    "tension",
  ]);
  const ranOut = track(frame({ phase: "reveal" }));
  assert.deepEqual(names(ranOut), ["timeUp", "reveal"]);
  assert.equal(ranOut[1].delay, 700);
  assert.deepEqual(track(frame({ phase: "reveal", seconds: 2 })), []);
  assert.deepEqual(names(track(frame({ phase: "intermission" }))), [
    "standings",
  ]);
  assert.deepEqual(names(track(frame({ phase: "results" }))), ["final"]);
  assert.deepEqual(track(frame({ phase: "finished" })), []);
  const early = createQuizCueTracker();
  early(frame({ phase: "question", seconds: 12 }));
  assert.deepEqual(names(early(frame({ phase: "reveal" }))), ["reveal"]);
  assert.deepEqual(names(early(frame({ phase: "finished" }))), ["final"]);
  assert.deepEqual(createQuizCueTracker()(frame({ phase: "finished" })), []);
});

test("participant hears a newly confirmed receipt and a softer last three seconds", () => {
  const track = createQuizCueTracker();
  const mobile = (state: Partial<QuizSoundFrame>) =>
    track(frame({ surface: "participant", ...state }));
  assert.deepEqual(mobile({ phase: "countdown", seconds: 3 }), []);
  assert.deepEqual(mobile({ phase: "countdown", seconds: 2 }), []);
  assert.deepEqual(mobile({ phase: "question", receipt: 6, seconds: 9 }), []);
  assert.deepEqual(
    names(mobile({ phase: "question", receipt: 7, seconds: 8 })),
    ["receipt"],
  );
  assert.deepEqual(mobile({ phase: "question", receipt: 7, seconds: 4 }), []);
  const urgent = mobile({ phase: "question", receipt: 7, seconds: 3 });
  assert.deepEqual(names(urgent), ["urgent"]);
  assert.equal(urgent[0].gain, 0.5);
  assert.deepEqual(
    mobile({ phase: "question", receipt: 8, seconds: 2, paused: true }),
    [],
  );
  assert.deepEqual(mobile({ phase: "question", receipt: 8, seconds: 2 }), []);
  assert.deepEqual(mobile({ phase: "reveal", receipt: 9 }), []);
  assert.deepEqual(mobile({ phase: "results" }), []);
  assert.deepEqual(mobile({ phase: "finished" }), []);
});
