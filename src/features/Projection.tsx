import { useParams } from "react-router";
import { useLocale } from "../lib/i18n.tsx";
import { useSession } from "../lib/session.ts";
import { RoomStage } from "./ProjectionStage.tsx";
import { ChallengeRoom } from "./challenge-room/ChallengeRoom.tsx";

export default function Projection() {
  const { key } = useParams();
  return <ProjectionSession key={key} sessionKey={key} />;
}
function ProjectionSession({ sessionKey }: { sessionKey?: string }) {
  const { t } = useLocale();
  const { data, error, seconds, connected, refresh } = useSession(
    sessionKey,
    "screen",
  );
  if (!data)
    return (
      <RoomStage>
        <h1 role="status">
          {error
            ? t("Cette partie est indisponible.", "This game is unavailable.")
            : t("Chargement de la partie…", "Loading game…")}
        </h1>
      </RoomStage>
    );
  const outdated =
    !connected &&
    data.serverNow &&
    Date.now() - Date.parse(data.serverNow) > 60000;
  const finished = data.session.state === "finished";
  return (
    <ChallengeRoom
      session={data.session}
      scores={data.leaderboard}
      seconds={seconds}
      onRefresh={() => void refresh()}
      status={
        (outdated || Boolean(error)) &&
        !finished && (
          <span role="status">{t("Actualisation en cours…", "Updating…")}</span>
        )
      }
    />
  );
}
