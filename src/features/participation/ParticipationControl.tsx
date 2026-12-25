import { Avatar } from "../../ui/avatar/Avatar.tsx";
import { useState } from "react";
import type {
  ParticipationMergePreview,
  ParticipationRequestView,
} from "../../../shared/participation.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, ErrorNotice, Select } from "../../ui/components.tsx";
import type { ParticipationCommand } from "./Recovery.tsx";
import "./participation.css";
import { HelpLink } from "../help/HelpLink.tsx";

export function Presence({
  connected,
  lastSeenAt,
  serverNow,
}: {
  connected?: boolean;
  lastSeenAt?: string | null;
  serverNow?: string;
}) {
  const { t } = useLocale();
  if (connected === undefined) return null;
  if (connected) return <small>{t("En ligne", "Online")}</small>;
  const now = serverNow ? Date.parse(serverNow) : Date.now();
  const minutes = lastSeenAt
    ? Math.max(0, Math.floor((now - Date.parse(lastSeenAt)) / 60000))
    : null;
  return (
    <small>
      {minutes !== null && minutes >= 1
        ? t(`Hors ligne depuis ${minutes} min`, `Offline for ${minutes} min`)
        : t("Hors ligne", "Offline")}
    </small>
  );
}

export function ParticipationControl({
  requests,
  people,
  latestMergeId,
  controls = false,
  finished = false,
  serverNow,
  run,
}: {
  requests?: ParticipationRequestView[];
  people?: { id: string; name: string; score?: number }[];
  latestMergeId?: string | null;
  controls?: boolean;
  finished?: boolean;
  serverNow?: string;
  run: ParticipationCommand;
}) {
  const { t } = useLocale();
  const [keepId, setKeepId] = useState("");
  const [removeId, setRemoveId] = useState("");
  const [preview, setPreview] = useState<ParticipationMergePreview>();
  const [confirmRequest, setConfirmRequest] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const points = (value: number) =>
    `${value} ${value === 1 ? t("point", "point") : t("points", "points")}`;
  async function perform(
    action: Parameters<ParticipationCommand>[0],
    payload: Record<string, unknown>,
  ) {
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      const reply = await run(action, payload);
      if (action === "preview_participant_merge")
        setPreview(reply.mergePreview);
      else {
        setPreview(undefined);
        setConfirmRequest(undefined);
        if (action === "merge_participants") {
          setKeepId("");
          setRemoveId("");
        }
      }
    } catch (e) {
      setError(e);
      if (action === "merge_participants") setPreview(undefined);
      if (
        action === "resolve_participation_request" &&
        e instanceof Error &&
        e.message === "conflict_participant_active"
      )
        setConfirmRequest(String(payload.requestId));
    } finally {
      setBusy(false);
    }
  }
  if (
    !requests?.length &&
    !(controls && ((people?.length ?? 0) > 1 || latestMergeId))
  )
    return null;
  return (
    <section className="participation-panel">
      <h2 className="help-heading">
        {finished
          ? t("Corriger un doublon", "Correct a duplicate")
          : t("Reprise de participation", "Participation recovery")}
        <HelpLink
          article="doublons-et-reprises"
          label={t("doublons et reprises", "duplicates and recovery")}
        />
      </h2>
      {finished && (
        <p>
          {t(
            "Une réunion ou une annulation met à jour le classement final.",
            "Merging or undoing a merge updates the final leaderboard.",
          )}
        </p>
      )}
      {requests?.map((request) => (
        <div className="participation-panel" key={request.id}>
          <p>
            <Avatar avatar={request.avatar} name={request.name} size="sm" />{" "}
            <bdi>{request.name}</bdi>{" "}
            {t(
              "demande à reprendre sa participation",
              "asks to recover their participation",
            )}{" "}
            · {request.score} pts
          </p>
          <Presence {...request} serverNow={serverNow} />
          {confirmRequest === request.id && (
            <p role="status">
              {t(
                "La participation est active sur un autre appareil. Autoriser la reprise coupe son accès.",
                "This participant is active on another device. Approval disconnects it.",
              )}
            </p>
          )}
          <div className="participation-actions">
            <Button
              className="primary"
              disabled={busy}
              onClick={() => {
                if (request.connected && confirmRequest !== request.id)
                  setConfirmRequest(request.id);
                else
                  void perform("resolve_participation_request", {
                    requestId: request.id,
                    approve: true,
                    confirmActive: confirmRequest === request.id,
                  });
              }}
            >
              {confirmRequest === request.id
                ? t("Confirmer la reprise", "Confirm recovery")
                : t("Autoriser", "Approve")}
            </Button>
            <Button
              className="secondary"
              disabled={busy}
              onClick={() =>
                void perform("resolve_participation_request", {
                  requestId: request.id,
                  approve: false,
                })
              }
            >
              {t("Refuser", "Decline")}
            </Button>
            {confirmRequest === request.id && (
              <Button
                className="secondary"
                disabled={busy}
                onClick={() => setConfirmRequest(undefined)}
              >
                {t("Annuler", "Cancel")}
              </Button>
            )}
          </div>
        </div>
      ))}
      {controls && (people?.length ?? 0) > 1 && (
        <details>
          <summary>
            {t("Réunir deux participations", "Merge two participations")}
          </summary>
          <div className="participation-panel">
            <label className="field">
              <span>
                {t("Participation à conserver", "Participation to keep")}
              </span>
              <Select
                value={keepId}
                onChange={(e) => {
                  setKeepId(e.target.value);
                  setPreview(undefined);
                }}
              >
                <option value="">
                  {t("Choisir une participation", "Choose a participation")}
                </option>
                {people?.map((p, i) =>
                  p.id === removeId ? null : (
                    <option key={p.id} value={p.id}>
                      {p.name} · {i + 1}
                      {p.score === undefined ? "" : ` · ${points(p.score)}`}
                    </option>
                  ),
                )}
              </Select>
            </label>
            <label className="field">
              <span>
                {t("Participation à réunir", "Participation to merge")}
              </span>
              <Select
                value={removeId}
                onChange={(e) => {
                  setRemoveId(e.target.value);
                  setPreview(undefined);
                }}
              >
                <option value="">
                  {t("Choisir une participation", "Choose a participation")}
                </option>
                {people?.map((p, i) =>
                  p.id === keepId ? null : (
                    <option key={p.id} value={p.id}>
                      {p.name} · {i + 1}
                      {p.score === undefined ? "" : ` · ${points(p.score)}`}
                    </option>
                  ),
                )}
              </Select>
            </label>
            <Button
              className="secondary"
              disabled={busy || !keepId || !removeId}
              onClick={() =>
                void perform("preview_participant_merge", { keepId, removeId })
              }
            >
              {t("Voir les résultats conservés", "Preview retained results")}
            </Button>
            {preview && (
              <>
                <p>
                  {t(
                    "Le meilleur résultat de chaque question ou défi sera conservé.",
                    "The best result for each question or challenge will be retained.",
                  )}
                </p>
                {preview.totalPoints !== undefined && (
                  <p>
                    {finished
                      ? t(
                          "Score final après réunion",
                          "Final score after merge",
                        )
                      : t(
                          "Score provisoire après réunion",
                          "Provisional score after merge",
                        )}{" "}
                    <strong>{points(preview.totalPoints)}</strong>
                  </p>
                )}
                {preview.retained.length > 0 && (
                  <ul>
                    {preview.retained.map((item, i) => (
                      <li key={i}>
                        <bdi>{item.label}</bdi> · {points(item.points)}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="participation-actions">
                  <Button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void perform("merge_participants", {
                        keepId,
                        removeId,
                        token: preview.token,
                      })
                    }
                  >
                    {t("Confirmer la réunion", "Confirm merge")}
                  </Button>
                  <Button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setPreview(undefined)}
                  >
                    {t("Annuler", "Cancel")}
                  </Button>
                </div>
              </>
            )}
          </div>
        </details>
      )}
      {controls && latestMergeId && (
        <div>
          <p>
            {finished
              ? t(
                  "Vous pouvez annuler la dernière réunion si les réponses ou les validations concernées sont restées identiques.",
                  "You can undo the last merge if its answers or reviews are unchanged.",
                )
              : t(
                  "Vous pouvez annuler la dernière réunion si les réponses ou les validations concernées sont restées identiques et que la participation à rétablir a une place.",
                  "You can undo the last merge if its answers or reviews are unchanged and there is room to restore the participation.",
                )}
          </p>
          <Button
            className="secondary"
            disabled={busy}
            onClick={() =>
              void perform("undo_participant_merge", { mergeId: latestMergeId })
            }
          >
            {t("Annuler la dernière réunion", "Undo last merge")}
          </Button>
        </div>
      )}
      {Boolean(error) && <ErrorNotice error={error} />}
    </section>
  );
}
