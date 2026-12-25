import { test } from "node:test";
import assert from "node:assert/strict";
import { musicTarget, shuffled } from "../src/lib/music.ts";
import {
  gameTracks,
  lobbyTracks,
  musicAvailable,
} from "../src/lib/music-tracks.ts";

const frame = (patch: Partial<Parameters<typeof musicTarget>[0]>) => ({
  phase: "lobby" as const,
  paused: false,
  seconds: null,
  ...patch,
});

test("the waiting room plays the chosen track, or nothing", () => {
  assert.deepEqual(musicTarget(frame({ lobbyMusic: "marimba" })), {
    bed: "lobby",
    level: 0.5,
    fade: 2,
  });
  assert.equal(musicTarget(frame({})).bed, null);
});

test("game music stops for the launch, fades for the last five seconds and leaves the podium alone", () => {
  const game = { gameMusic: true, lobbyMusic: "cana" as const };
  assert.deepEqual(musicTarget(frame({ ...game, phase: "countdown" })), {
    bed: null,
    level: 0,
    fade: 0.33,
  });
  assert.equal(
    musicTarget(frame({ ...game, phase: "question", seconds: 12 })).level,
    0.3,
  );
  const last = musicTarget(frame({ ...game, phase: "question", seconds: 5 }));
  assert.deepEqual([last.bed, last.level], ["game", 0]);
  assert.equal(musicTarget(frame({ ...game, phase: "reveal" })).level, 0.3);
  assert.equal(musicTarget(frame({ ...game, phase: "results" })).bed, null);
  assert.equal(
    musicTarget(frame({ phase: "question", seconds: 12 })).bed,
    null,
  );
});

test("the shuffled order keeps every track once and never repeats the last one first", () => {
  const tracks = ["a", "b", "c", "d"];
  for (let seed = 0; seed < 50; seed++) {
    let state = seed + 1;
    const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const order = shuffled(tracks, tracks[3], random);
    assert.deepEqual([...order].sort(), [...tracks].sort());
    assert.notEqual(order[0], tracks[3]);
  }
});

test("the community edition ships without background tracks", () => {
  assert.equal(musicAvailable, false);
  assert.deepEqual(lobbyTracks, {});
  assert.deepEqual(gameTracks, []);
});
