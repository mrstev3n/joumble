function rankingChannel(sessionId: string) {
  if (typeof BroadcastChannel === "undefined") return;
  return new BroadcastChannel(`joumble:ranking:${sessionId}`);
}

export function notifyRankingCorrection(sessionId: string) {
  const channel = rankingChannel(sessionId);
  channel?.postMessage("ranking_changed");
  channel?.close();
}

export function watchRankingCorrections(
  sessionId: string,
  refresh: () => void,
) {
  const channel = rankingChannel(sessionId);
  if (channel)
    channel.onmessage = (event) => {
      if (event.data === "ranking_changed") refresh();
    };
  return () => channel?.close();
}
