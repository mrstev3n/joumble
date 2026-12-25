import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

/**
 * Joumble's sound cues, chosen by Steven on December 3, 2026
 * (docs/project/sons/selection-20261203/).
 *
 * One audio context per page, opened at the first gesture. A screen loads only
 * its own sheet of sounds (built by scripts/build-sound-sheets.ts), once sound
 * is allowed there, and plays nothing while the
 * tab is hidden. Every cue doubles something already visible: sound never
 * carries information on its own.
 */
import {
  cues,
  surfaceCues,
  type Cue,
  type CueRule,
  type Surface,
} from "./sound-cues.ts";
import { sheets } from "./sound-sheets.ts";

export type { Cue, Surface };
export function soundAvailable(surface: Surface) {
  return Boolean(sheets[surface]);
}

// Preference, kept per device and per screen: the room is not always the same.
const keys: Record<Surface, string> = {
  organizer: "joumble.sound",
  player: "joumble.sound.player",
  projection: "joumble.sound.projection",
};
// The organizer's screen starts on. A phone in the room and the projection stay
// silent until someone turns them on: the player is asked once on arrival.
const defaults: Record<Surface, boolean> = {
  organizer: true,
  player: false,
  projection: false,
};
const listeners = new Set<() => void>();
// Choices made on this page, for when storage refuses to keep them.
const chosenHere = new Set<Surface>();
function read(surface: Surface) {
  try {
    const value = localStorage.getItem(keys[surface]);
    return value === null ? defaults[surface] : value !== "off";
  } catch {
    return defaults[surface];
  }
}
export function soundAllowed(surface: Surface) {
  return read(surface);
}
export function setSoundAllowed(surface: Surface, value: boolean) {
  chosenHere.add(surface);
  try {
    localStorage.setItem(keys[surface], value ? "on" : "off");
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
  for (const listener of listeners) listener();
  if (value) void prepare(surface);
}
/** Whether this device already said yes or no to sound on this screen. */
export function soundChosen(surface: Surface) {
  if (chosenHere.has(surface)) return true;
  try {
    return localStorage.getItem(keys[surface]) !== null;
  } catch {
    return false;
  }
}
function subscribe(surface: Surface, listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === keys[surface] || event.key === null) listener();
  };
  window.addEventListener("storage", storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", storage);
  };
}
export function useSoundAllowed(surface: Surface) {
  return useSyncExternalStore(
    (listener) => subscribe(surface, listener),
    () => read(surface),
    () => defaults[surface],
  );
}
/** The server never asks: the question waits for the page in the hand. */
export function useSoundChosen(surface: Surface) {
  return useSyncExternalStore(
    (listener) => subscribe(surface, listener),
    () => soundChosen(surface),
    () => true,
  );
}

let context: AudioContext | undefined;
interface Loaded {
  buffer: AudioBuffer;
  /** How far the browser's decoding sits from the positions measured by the build script. */
  shift: number;
}
const pending = new Map<Surface, Promise<Loaded | null>>();
const loaded = new Map<Surface, Loaded>();
const armed = new Set<Surface>();
const history = new Map<Cue, number[]>();

function audio() {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  context ??= new AudioContext();
  return context;
}

function firstAudible(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++)
    if (Math.abs(data[i]) > 0.002) return i / buffer.sampleRate;
  return 0;
}

/** One sheet per screen, decoded once; each sound is then played from its position. */
function load(surface: Surface) {
  let request = pending.get(surface);
  if (!request) {
    const sheet = sheets[surface];
    if (!sheet) return Promise.resolve(null);
    request = fetch(sheet.url)
      .then((response) => {
        if (!response.ok) throw new Error("sound_unavailable");
        return response.arrayBuffer();
      })
      .then((bytes) => audio()!.decodeAudioData(bytes))
      .then((buffer) => {
        // Decoders trim the encoder's leading silence differently: realign once.
        const sound = {
          buffer,
          shift: firstAudible(buffer) - sheet.firstAudible,
        };
        loaded.set(surface, sound);
        return sound;
      })
      .catch(() => {
        pending.delete(surface);
        return null;
      });
    pending.set(surface, request);
  }
  return request;
}

async function prepare(surface: Surface) {
  if (!soundAvailable(surface)) return;
  const ctx = audio();
  if (!ctx || !read(surface)) return;
  if (ctx.state === "suspended") await ctx.resume().catch(() => undefined);
  if (ctx.state !== "running") return;
  await load(surface);
}

/**
 * Browsers allow sound only after a gesture. The first tap or key on the page
 * opens the audio context, then the screen's own sounds are loaded.
 */
export function armSound(surface: Surface) {
  if (typeof window === "undefined" || !soundAvailable(surface)) return;
  active = surface;
  listenForClicks();
  if (armed.has(surface)) return;
  armed.add(surface);
  if (context?.state === "running") {
    void prepare(surface);
    return;
  }
  const unlock = () => {
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
    void prepare(surface);
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

// The screen on view, for the click heard on every button.
let active: Surface | undefined;
let listening = false;
/** When a cue of its own last sounded: a click on that same gesture stays silent
 * (a press that closes a menu is followed by its click a few hundred ms later). */
let lastOwnCue = -Infinity;
// Buttons and links: a click that acts or opens a page always sounds.
const pressable = 'button, [role="button"], a[href], input[type="submit"]';
function listenForClicks() {
  if (listening) return;
  listening = true;
  // The router changes the address before the click reaches the document:
  // remember the page the click started on.
  let startedOn = "";
  window.addEventListener("click", () => (startedOn = location.pathname), true);
  // React handles the click first, so a menu or a stamp has already sounded.
  document.addEventListener("click", (event) => {
    const target = (event.target as Element | null)?.closest?.(pressable);
    if (
      !target ||
      !active ||
      target.matches(":disabled, [aria-disabled='true']")
    )
      return;
    if (performance.now() - lastOwnCue < 350) return;
    // A link to another page has its own sound; buttons and in-page links tick.
    const link = target instanceof HTMLAnchorElement ? target : null;
    const opensPage =
      !!link && link.origin === location.origin && link.pathname !== startedOn;
    playSound(opensPage ? "navigate" : "click", active);
  });
}

/** How loud this play should be after the cue's spacing and softening rules, or null to stay silent. */
function level(cue: Cue, rule: CueRule, now: number) {
  const times = (history.get(cue) ?? []).filter((at) => now - at < 60000);
  const last = times[times.length - 1];
  if (rule.gap && last !== undefined && now - last < rule.gap) return null;
  if (rule.mute && times.length >= rule.mute) return null;
  times.push(now);
  history.set(cue, times);
  const extra = rule.soften ? Math.max(0, times.length - rule.soften) : 0;
  return rule.gain * 0.5 ** extra;
}

export function playSound(
  cue: Cue,
  surface: Surface,
  options: { gain?: number } = {},
) {
  if (typeof document === "undefined" || document.hidden || !read(surface))
    return;
  const ctx = context;
  if (
    !ctx ||
    !surfaceCues[surface].includes(cue) ||
    !sheets[surface]?.sounds[cues[cue].file]
  )
    return;
  if (cue !== "click" && cue !== "navigate" && cue !== "hover")
    lastOwnCue = performance.now();
  const sheet = loaded.get(surface);
  if (!sheet || ctx.state !== "running") {
    // The first gesture is still opening the audio: sound if it is ready in time,
    // past that the moment has gone and a late sound would only confuse.
    const asked = performance.now();
    void load(surface).then(() => {
      if (performance.now() - asked < 400) start(cue, surface, options);
    });
    return;
  }
  start(cue, surface, options);
}

function start(cue: Cue, surface: Surface, options: { gain?: number }) {
  const ctx = context;
  const sheet = loaded.get(surface);
  if (!ctx || !sheet || ctx.state !== "running" || document.hidden) return;
  const rule = cues[cue];
  const place = sheets[surface]?.sounds[rule.file];
  const gain = level(cue, rule, performance.now());
  if (!place || gain === null) return;
  const source = ctx.createBufferSource();
  const volume = ctx.createGain();
  volume.gain.value = gain * (options.gain ?? 1);
  source.buffer = sheet.buffer;
  source.connect(volume).connect(ctx.destination);
  source.onended = () => {
    source.disconnect();
    volume.disconnect();
  };
  source.start(0, Math.max(0, place.start + sheet.shift), place.duration);
}

/** Mouse only: a finger touching a link is a tap, not a hover. */
/** Opening or closing anything that unfolds: a menu, an accordion. */
export function foldSound(open: boolean, surface: Surface = "organizer") {
  playSound(open ? "menu" : "close", surface);
}

/**
 * Sounds every change of an unfolding element, whatever closed it: its button,
 * a click elsewhere, Escape or a link inside. Runs in the commit of the press,
 * before the page-wide click listener, which then stays silent.
 */
export function useFoldSound(open: boolean, surface: Surface = "organizer") {
  const previous = useRef(open);
  useLayoutEffect(() => {
    if (previous.current !== open) foldSound(open, surface);
    previous.current = open;
  }, [open, surface]);
}

export function hoverSound(event: { pointerType?: string }) {
  if (event.pointerType === "mouse") playSound("hover", "organizer");
}

/**
 * A player joined: past 20 players only every fifth arrival sounds, past 50 none.
 * `previous` is undefined on the first snapshot, which never sounds.
 */
export function arrivalSound(
  previous: number | undefined,
  count: number,
  surface: Surface,
) {
  if (previous === undefined || count <= previous || count > 50) return;
  if (count > 20 && Math.floor(count / 5) === Math.floor(previous / 5)) return;
  playSound("arrival", surface);
}
