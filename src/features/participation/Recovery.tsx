import { useEffect, useRef, useState } from "react";
import type {
  ParticipationAction,
  ParticipationRecovery,
} from "../../../shared/participation.ts";
import { useLocale } from "../../lib/i18n.tsx";
import "./participation.css";
import { Button, ErrorNotice, Field } from "../../ui/components.tsx";
import { HelpLink } from "../help/HelpLink.tsx";

export type ParticipationCommand = (
  action: ParticipationAction,
  payload: Record<string, unknown>,
) => Promise<{
  recovery?: ParticipationRecovery;
  participantId?: string;
  mergePreview?: import("../../../shared/participation.ts").ParticipationMergePreview;
}>;

export function RecoveryForm({
  name,
  sessionId,
  run,
  onNewName,
  onRecovered,
}: {
  name: string;
  sessionId: string;
  run: ParticipationCommand;
  onNewName: () => void;
  onRecovered: () => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const [code, setCode] = useState("");
  const [progress, setProgress] = useState<ParticipationRecovery>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const requestId =
    progress?.state === "pending" ? progress.requestId : undefined;
  useEffect(() => {
    if (!requestId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const response = await run("request_participation", {
          sessionId,
          requestId,
        });
        if (!active) return;
        if (response.recovery?.state === "approved") onRecovered();
        else setProgress(response.recovery);
      } catch (e) {
        if (active) setError(e);
      }
      if (active) timer = setTimeout(check, 3000);
    };
    timer = setTimeout(check, 2500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [onRecovered, requestId, run, sessionId]);
  async function perform(action: ParticipationAction) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const response = await run(action, {
        sessionId,
        name,
        ...(action === "recover_participation"
          ? { returnCode: code.trim() }
          : {}),
        ...(requestId ? { requestId } : {}),
      });
      if (response.recovery?.state === "approved") onRecovered();
      else setProgress(response.recovery);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="participation-panel"
      aria-label={t("Reprendre ma participation", "Recover my participation")}
    >
      <h2 tabIndex={-1} ref={heading}>
        {t("Ce pseudo est déjà utilisé", "This name is already in use")}
      </h2>
      <p>
        <bdi>{name}</bdi>{" "}
        {t(
          "est déjà dans la partie. Est-ce vous ?",
          "is already in the game. Is this you?",
        )}
      </p>
      <p>
        <HelpLink
          article="retrouver-sa-place"
          label={t("retrouver sa place", "getting your seat back")}
        >
          {t("Comment retrouver sa place", "How to get your seat back")}
        </HelpLink>
      </p>
      {!open ? (
        <Button type="button" className="primary" onClick={() => setOpen(true)}>
          {t(
            "C’est moi, reprendre ma participation",
            "That’s me, recover my participation",
          )}
        </Button>
      ) : requestId ? (
        <>
          <p role="status">
            {t(
              "En attente de la réponse de l’organisateur.",
              "Waiting for the organizer’s response.",
            )}
          </p>
          <Button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void perform("cancel_participation_request")}
          >
            {t("Annuler la demande", "Cancel request")}
          </Button>
        </>
      ) : (
        <>
          <Field
            label={t("Code de retour", "Return code")}
            value={code}
            maxLength={16}
            autoCapitalize="characters"
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (code.trim()) void perform("recover_participation");
            }}
            onChange={(e) => setCode(e.target.value)}
          />
          <Button
            type="button"
            className="primary"
            disabled={busy || !code.trim()}
            onClick={() => void perform("recover_participation")}
          >
            {t("Reprendre avec mon code", "Recover with my code")}
          </Button>
          <Button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void perform("request_participation")}
          >
            {t("Demander à l’organisateur", "Ask the organizer")}
          </Button>
        </>
      )}
      {progress &&
        progress.state !== "pending" &&
        progress.state !== "approved" && (
          <p role="status">
            {progress.state === "invalid_code"
              ? t(
                  "Code incorrect. Vérifiez le code affiché sur votre premier appareil.",
                  "Incorrect code. Check the code on your first device.",
                )
              : progress.state === "rate_limited"
                ? t(
                    "Trop de tentatives. Réessayez plus tard ou demandez à l’organisateur.",
                    "Too many attempts. Try later or ask the organizer.",
                  )
                : progress.state === "refused"
                  ? t(
                      "L’organisateur a refusé cette demande.",
                      "The organizer declined this request.",
                    )
                  : t("Demande annulée.", "Request cancelled.")}
          </p>
        )}
      {Boolean(error) && <ErrorNotice error={error} />}
      {!requestId && (
        <Button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onNewName}
        >
          {t("Choisir un autre pseudo", "Choose another name")}
        </Button>
      )}
    </section>
  );
}

export function ReturnCode({
  code,
  show = false,
}: {
  code?: string;
  show?: boolean;
}) {
  const { t } = useLocale();
  if (!code) return null;
  return (
    <details
      open={show || undefined}
      className="participation-panel participation-return-code"
    >
      <summary>{t("Mon code de retour", "My return code")}</summary>
      <p>
        <code dir="ltr">{code}</code>
      </p>
      <p>
        {t(
          "Gardez ce code pour retrouver vos points si vous changez d’appareil.",
          "Keep this code to recover your points if you switch devices.",
        )}
      </p>
    </details>
  );
}

export function useParticipantPresence(
  sessionId: string | undefined,
  active: boolean,
  run: ParticipationCommand,
  refresh: () => Promise<unknown>,
  codeAvailable: boolean,
) {
  useEffect(() => {
    if (!sessionId || !active) return;
    let stopped = false;
    let busy = false;
    const refreshPresence = async () => {
      if (document.hidden || !navigator.onLine || stopped || busy) return;
      busy = true;
      try {
        await run("participant_presence", { sessionId });
        if (!codeAvailable && !stopped) await refresh();
      } catch (error) {
        if (
          !stopped &&
          error instanceof Error &&
          "status" in error &&
          [401, 403].includes(Number(error.status))
        )
          await refresh();
      } finally {
        busy = false;
      }
    };
    void refreshPresence();
    // Servers count a participant connected for 25 seconds after each presence.
    const interval = window.setInterval(() => void refreshPresence(), 15_000);
    document.addEventListener("visibilitychange", refreshPresence);
    return () => {
      stopped = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshPresence);
    };
  }, [active, codeAvailable, refresh, run, sessionId]);
}
