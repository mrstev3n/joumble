/**
 * Joumble's sound cues, chosen by Steven on December 3, 2026
 * (docs/project/sons/selection-20261203/), then revised on December 5 with
 * sounds from the new packs. Shared by the player in
 * `sound.ts` and by `scripts/build-sound-sheets.ts`, which packs each
 * screen's sounds into one compressed sheet.
 */
export type Surface = "organizer" | "player" | "projection";
export type Cue =
  | "hover"
  | "click"
  | "navigate"
  | "menu"
  | "close"
  | "error"
  | "toastSuccess"
  | "toastInfo"
  | "toastError"
  | "request"
  | "arrival"
  | "countdown"
  | "launch"
  | "receipt"
  | "accepted"
  | "redo"
  | "stamp"
  | "reveal"
  | "standings"
  | "final"
  | "urgent"
  | "tension"
  | "timeUp"
  | "entrance";

export interface CueRule {
  file: string;
  gain: number;
  /** Shortest delay between two plays, in ms. */
  gap?: number;
  /** Plays allowed in one minute before the volume halves at each further play. */
  soften?: number;
  /** Plays in one minute after which the cue stays silent until a quiet minute. */
  mute?: number;
}

export const cues: Record<Cue, CueRule> = {
  // Every hover sounds: a cap made it fall silent after a few passes over the menu.
  hover: { file: "glass-02", gain: 0.25, gap: 60 },
  // A dull, low tick on buttons and links, chosen by Steven on December 3, 2026.
  click: { file: "soft-01", gain: 0.5, gap: 60, soften: 12 },
  // A link that opens another page: a muted fabric thump, chosen by Steven the same day.
  navigate: { file: "jacket-thump-02", gain: 0.5, gap: 60, soften: 12 },
  // Opening and closing anything that unfolds: menus, accordions.
  menu: { file: "popup-liquid-02", gain: 0.35, gap: 150 },
  // Closing, by its button, a click elsewhere or Escape: the same family and level.
  close: { file: "popup-liquid-01", gain: 0.35, gap: 150 },
  error: { file: "error_fail2_2", gain: 0.25, gap: 2000 },
  toastSuccess: { file: "popup-tonal-01", gain: 0.6, gap: 3000 },
  toastInfo: { file: "popup-organic", gain: 0.35, gap: 1000, mute: 3 },
  toastError: { file: "drum-single-hit-mid-01", gain: 0.75, gap: 2000 },
  request: { file: "bleep-cute-double", gain: 0.6, gap: 30000 },
  arrival: { file: "popup-wobbly-01", gain: 0.7, gap: 250 },
  countdown: { file: "woodblock-single-hit-01", gain: 0.6, gap: 600 },
  launch: { file: "whoosh-various-04", gain: 0.6, gap: 1000 },
  receipt: { file: "click-tonal-05", gain: 0.7, gap: 300 },
  accepted: { file: "success", gain: 0.6 },
  redo: { file: "metal-resonance-dampened-01", gain: 0.7 },
  stamp: { file: "card-thump-02", gain: 0.5, gap: 150 },
  reveal: { file: "foley-paper-flap-01", gain: 0.7, gap: 1000 },
  standings: { file: "tiles-plastic-01", gain: 0.5, gap: 5000 },
  // Andrew Quinn, GAT Sound Library, CC BY 3.0: credited in the legal notice.
  final: { file: "CROWD_Applause_01", gain: 0.85, gap: 10000 },
  urgent: { file: "woodblock-single-hit-02", gain: 0.6, gap: 600 },
  // A rise over the last second, so that it ends as the answer appears.
  tension: { file: "click_game2_up_2", gain: 0.25, gap: 5000 },
  timeUp: { file: "error_tonal_buzz2_4", gain: 0.45, gap: 1000 },
  entrance: { file: "popup-particles-02", gain: 0.9, gap: 5000 },
};

/** The cues each screen may play: a phone never downloads the projection's sounds. */
export const surfaceCues: Record<Surface, Cue[]> = {
  organizer: [
    "hover",
    "click",
    "navigate",
    "menu",
    "close",
    "error",
    "toastSuccess",
    "toastInfo",
    "toastError",
    "request",
    "stamp",
    "arrival",
  ],
  player: [
    "entrance",
    "click",
    "navigate",
    "error",
    "receipt",
    "accepted",
    "redo",
    "urgent",
  ],
  projection: [
    "arrival",
    "countdown",
    "launch",
    "reveal",
    "standings",
    "final",
    "urgent",
    "tension",
    "timeUp",
  ],
};
