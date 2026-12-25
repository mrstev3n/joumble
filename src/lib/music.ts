/**
 * Music on the room screen, chosen by Steven on December 5, 2026
 * (docs/project/sons/librairie-musicale-20261205.md). The waiting room plays
 * the organizer's track in a loop; a game plays eight tracks in shuffled
 * order. Never on phones or in the organizer space, never before a gesture on
 * the room screen, and a button of its own turns it off without silencing the
 * game sounds.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { QuizLobbyMusic, QuizPhase } from "../../shared/quiz.ts";
import { gameTracks, lobbyTracks, musicAvailable } from "./music-tracks.ts";
import { useSoundAllowed } from "./sound.ts";

export interface MusicFrame {
  phase: QuizPhase;
  paused: boolean;
  seconds: number | null;
  lobbyMusic?: QuizLobbyMusic;
  gameMusic?: boolean;
}

export interface MusicTarget {
  /** Which bed should be playing; null stops the music. */
  bed: "lobby" | "game" | null;
  /** Volume to reach, 0 to 1. Zero keeps the track running, silent. */
  level: number;
  /** Seconds the volume takes to get there. */
  fade: number;
}

/** The lobby sits a little higher than a game, where it stays under the voice. */
const lobbyLevel = 0.5;
const gameLevel = 0.3;

/** What the music should do for a moment of the game. Pure, for the tests. */
export function musicTarget(frame: MusicFrame): MusicTarget {
  const { phase } = frame;
  if (phase === "lobby")
    return frame.lobbyMusic
      ? { bed: "lobby", level: lobbyLevel, fade: 2 }
      : { bed: null, level: 0, fade: 0.33 };
  // The launch sound plays alone; the podium leaves the applause alone.
  if (
    !frame.gameMusic ||
    !["question", "reveal", "intermission"].includes(phase)
  )
    return { bed: null, level: 0, fade: phase === "countdown" ? 0.33 : 0.5 };
  // The last five seconds belong to the ticks, the rise and the buzzer.
  if (phase === "question" && frame.seconds !== null && frame.seconds <= 5)
    return { bed: "game", level: 0, fade: 1 };
  return {
    bed: "game",
    level: gameLevel,
    fade: phase === "question" ? 1 : 1.5,
  };
}

/** A shuffled order of the game tracks that never repeats the last one first. */
export function shuffled(
  tracks: string[],
  after?: string,
  random = Math.random,
) {
  const order = [...tracks];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.length > 1 && order[0] === after) order.push(order.shift()!);
  return order;
}

const key = "joumble.music";
const listeners = new Set<() => void>();
function musicOn() {
  try {
    return localStorage.getItem(key) !== "off";
  } catch {
    return true;
  }
}
export function setMusicOn(value: boolean) {
  try {
    localStorage.setItem(key, value ? "on" : "off");
  } catch {
    // Private browsing: the choice holds for this page only.
  }
  for (const listener of listeners) listener();
}
export function useMusicOn() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    musicOn,
    () => true,
  );
}

/** One audio element for the room screen, its volume moved in small steps. */
class RoomMusic {
  private audio = new Audio();
  private bed: MusicTarget["bed"] = null;
  private queue: string[] = [];
  private level = 0;
  private ramp?: number;
  private duck = 1;
  private waiting = false;

  constructor() {
    this.audio.preload = "auto";
    this.audio.volume = 0;
    this.audio.addEventListener("ended", () => {
      if (this.bed === "game") this.next();
    });
  }

  /** The browser refuses sound before a gesture: try again at the first one. */
  private play() {
    void this.audio.play().catch(() => {
      if (this.waiting) return;
      this.waiting = true;
      const retry = () => {
        this.waiting = false;
        window.removeEventListener("pointerdown", retry);
        window.removeEventListener("keydown", retry);
        if (this.bed && this.audio.paused) this.play();
      };
      window.addEventListener("pointerdown", retry);
      window.addEventListener("keydown", retry);
    });
  }

  private next() {
    if (!this.queue.length)
      this.queue = shuffled(gameTracks, this.audio.getAttribute("src") ?? "");
    this.audio.src = this.queue.shift()!;
    this.audio.loop = false;
    this.audio.volume = 0;
    this.play();
    this.fadeTo(this.level, 1.5);
  }

  private fadeTo(level: number, seconds: number, done?: () => void) {
    window.clearInterval(this.ramp);
    const from = this.audio.volume;
    const to = Math.min(1, level * this.duck);
    const steps = Math.max(1, Math.round((seconds * 1000) / 40));
    let step = 0;
    this.ramp = window.setInterval(() => {
      step++;
      this.audio.volume = from + ((to - from) * step) / steps;
      if (step >= steps) {
        window.clearInterval(this.ramp);
        done?.();
      }
    }, 40);
  }

  apply(target: MusicTarget, lobby: string | undefined, paused: boolean) {
    if (target.bed !== this.bed) {
      const previous = this.bed;
      this.bed = target.bed;
      this.level = target.level;
      if (!target.bed) {
        if (previous) this.fadeTo(0, target.fade, () => this.audio.pause());
        return;
      }
      if (target.bed === "lobby" && lobby) {
        this.audio.src = lobby;
        this.audio.loop = true;
        this.audio.volume = 0;
        this.play();
        this.fadeTo(target.level, target.fade);
      } else this.next();
      return;
    }
    if (!this.bed) return;
    if (paused) {
      window.clearInterval(this.ramp);
      this.audio.pause();
      return;
    }
    if (this.audio.paused) this.play();
    if (target.level !== this.level) {
      this.level = target.level;
      this.fadeTo(target.level, target.fade);
    }
  }

  /** Under an arrival, the music steps back, then returns. */
  dip() {
    if (this.bed !== "lobby") return;
    this.duck = 0.4;
    this.fadeTo(this.level, 0.15, () => {
      window.setTimeout(() => {
        this.duck = 1;
        this.fadeTo(this.level, 0.6);
      }, 500);
    });
  }

  stop() {
    this.bed = null;
    window.clearInterval(this.ramp);
    this.audio.pause();
    this.audio.removeAttribute("src");
  }
}

/** Plays the room's music for the current moment of a quiz. */
export function useRoomMusic(frame: MusicFrame & { participantCount: number }) {
  const music = useRef<RoomMusic>();
  const soundOn = useSoundAllowed("projection");
  const musicOn = useMusicOn();
  const allowed = soundOn && musicOn;
  const arrivals = useRef(frame.participantCount);
  useEffect(() => {
    if (!musicAvailable) return;
    const player = (music.current ??= new RoomMusic());
    return () => player.stop();
  }, []);
  const target = musicTarget(frame);
  const lobby = frame.lobbyMusic ? lobbyTracks[frame.lobbyMusic] : undefined;
  useEffect(() => {
    const player = music.current;
    if (!player) return;
    player.apply(
      allowed ? target : { ...target, bed: null, fade: 0.5 },
      lobby,
      frame.paused,
    );
  }, [allowed, target.bed, target.level, target.fade, lobby, frame.paused]);
  useEffect(() => {
    if (frame.participantCount > arrivals.current) music.current?.dip();
    arrivals.current = frame.participantCount;
  }, [frame.participantCount]);
}
