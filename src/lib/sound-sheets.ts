import type { Surface } from "./sound-cues.ts";

export interface SoundSheet {
  url: string;
  firstAudible: number;
  sounds: Record<string, { start: number; duration: number }>;
}

export const sheets: Partial<Record<Surface, SoundSheet>> = {
  projection: {
    url: "/sons/podium-applause.wav",
    firstAudible: 0,
    sounds: { CROWD_Applause_01: { start: 0, duration: 4.6 } },
  },
};
