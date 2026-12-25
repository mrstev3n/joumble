import type { QuizLobbyMusic } from "../../shared/quiz.ts";

export const lobbyTracks: Partial<Record<QuizLobbyMusic, string>> = {};
export const gameTracks: string[] = [];
export const musicAvailable =
  gameTracks.length > 0 || Object.keys(lobbyTracks).length > 0;
