/**
 * Rythme libre in the organizer's console. Nobody conducts: the organizer
 * opens the window, shares the link, follows who has started and finished,
 * moves the end date and may close early. The ranking stays here until the
 * window closes.
 */
import { useState } from "react";
import { Link } from "react-router";
import { QRCodeSVG } from "qrcode.react";
import type { QuizControlAction, QuizSnapshot } from "../../../shared/quiz.ts";
import { quizExpected } from "../../lib/quiz-session.ts";
import { quizCommand } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button, Field } from "../../ui/components.tsx";
import { CopyValue } from "../organizer-flow/CopyValue.tsx";
import { QuizAvatar } from "../quiz-play/QuizAvatar.tsx";
import { QuizError } from "../quiz-play/QuizError.tsx";
import { QuizConnection, QuizRanking } from "../quiz-play/view.tsx";
import { HelpLink } from "../help/HelpLink.tsx";
import { QuizResults } from "./QuizResults.tsx";

/** ISO → the local value a date field reads. */
function localDateTime(iso: string | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function QuizSelfConsole({
  data,
  refresh,
  stale,
  online,
  degraded,
  updatedAt,
}: {
  data: QuizSnapshot;
  refresh: () => Promise<unknown> | unknown;
  stale: boolean;
  online: boolean;
  degraded: boolean;
  updatedAt: number;
}) {
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState<QuizControlAction>();
  const [failure, setFailure] = useState<unknown>();
  const closesAt = data.session.selfPace?.closesAt;
  const [end, setEnd] = useState(() => localDateTime(closesAt));
  const phase = data.session.phase;
  const canDrive = Boolean(data.control?.canDrive);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "full",
      timeStyle: "short",
    }).format(new Date(iso));
  const joinUrl = `${location.origin}/quiz/join/${encodeURIComponent(data.session.code)}`;
  // Highest score first, those who have not started last: the organizer's ranking.
  const rows = [...(data.control?.selfProgress ?? [])].sort(
    (a, b) =>
      Number(a.status === "waiting") - Number(b.status === "waiting") ||
      b.score - a.score,
  );
  const people = new Map(
    (data.control?.participants ?? []).map((p) => [p.id, p]),
  );
  const waiting = rows.filter((r) => r.status === "waiting").length;
  const playing = rows.filter((r) => r.status === "playing").length;
  const done = rows.filter((r) => r.status === "done").length;

  const act = async (action: QuizControlAction, extra: object = {}) => {
    if (busy || stale) return;
    if (
      action === "stop" &&
      !window.confirm(
        t(
          "Clore maintenant arrête toutes les réponses. Les parcours en cours s’arrêtent là où ils en sont et chacun découvre son rang. Continuer ?",
          "Closing now stops all answers. Runs in progress stop where they are and everyone sees their rank. Continue?",
        ),
      )
    )
      return;
    setBusy(action);
    setFailure(undefined);
    try {
      await quizCommand(action, { ...quizExpected(data), ...extra });
    } catch (e) {
      setFailure(e);
    } finally {
      await refresh();
      setBusy(undefined);
    }
  };
  const saveEnd = () => {
    const at = new Date(end);
    if (Number.isNaN(at.getTime())) return;
    void act("set_closes_at", { closesAt: at.toISOString() });
  };

  return (
    <>
      {Boolean(failure) && <QuizError error={failure} retry={refresh} />}
      <div className="conductor-bar">
        <div className="conductor-state">
          <span className="quiz-phase">
            {phase === "draft"
              ? t("Pas encore ouvert", "Not open yet")
              : phase === "finished"
                ? t("Période close", "Period closed")
                : t("Ouvert, chacun à son rythme", "Open, at each one’s pace")}
          </span>
        </div>
        <div className="conductor-actions">
          {canDrive && phase === "draft" && (
            <Button
              className="quiz-primary"
              disabled={Boolean(busy) || stale || !closesAt}
              onClick={() => void act("open")}
            >
              {busy === "open"
                ? t("Commande en cours…", "Command in progress…")
                : t("Ouvrir le quiz", "Open the quiz")}
            </Button>
          )}
          {canDrive && phase === "lobby" && (
            <Button
              className="secondary quiz-danger"
              disabled={Boolean(busy) || stale}
              onClick={() => void act("stop")}
            >
              {t("Clore maintenant", "Close now")}
            </Button>
          )}
        </div>
      </div>
      <div className="control-title">
        <h1>{data.session.title || t("Console du quiz", "Quiz console")}</h1>
        <div className="quiz-actions">
          {phase === "draft" && (
            <Link to={`/app/quiz/prepare/${data.session.id}`}>
              {t("Revenir à la préparation", "Return to preparation")}
            </Link>
          )}
          <HelpLink
            article="animer-un-quiz"
            label={t("animer un quiz", "hosting a quiz")}
          />
        </div>
      </div>

      <div className="conductor-layout">
        <div className="control-stack">
          <section className="quiz-panel">
            <h2>{t("Période de réponse", "Answer period")}</h2>
            <p>
              {closesAt
                ? phase === "finished"
                  ? t(
                      "La période de réponse est close.",
                      "The answer period is closed.",
                    )
                  : phase === "draft"
                    ? t(
                        "Les réponses fermeront le ",
                        "Answers will close on ",
                      ) + date(closesAt)
                    : t("Ouvert jusqu’au ", "Open until ") + date(closesAt)
                : t(
                    "Choisissez la date de fin avant d’ouvrir le quiz.",
                    "Choose the end date before opening the quiz.",
                  )}
            </p>
            {canDrive && phase !== "finished" && (
              <form
                className="quiz-actions"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveEnd();
                }}
              >
                <Field
                  label={t("Date de fin", "End date")}
                  type="datetime-local"
                  required
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
                <Button
                  type="submit"
                  className="secondary"
                  disabled={Boolean(busy) || stale || !end}
                >
                  {phase === "lobby"
                    ? t("Changer la date de fin", "Change the end date")
                    : t("Enregistrer la date de fin", "Save the end date")}
                </Button>
              </form>
            )}
            <p className="help">
              {data.session.selfPace?.timer === "none"
                ? t("Aucun chrono.", "No clock.")
                : t(
                    "Un chrono par question, compté sur chaque téléphone.",
                    "A clock for each question, counted on each phone.",
                  )}{" "}
              {data.session.selfPace?.correction === "each"
                ? t(
                    "La correction suit chaque réponse.",
                    "The correction follows each answer.",
                  )
                : data.session.selfPace?.correction === "end"
                  ? t(
                      "La correction s’affiche à la fin de chaque parcours.",
                      "The correction shows at the end of each run.",
                    )
                  : t(
                      "La correction attend la date de fin.",
                      "The correction waits for the end date.",
                    )}
            </p>
          </section>

          {phase === "lobby" && (
            <section className="quiz-panel quiz-control-invite">
              <QRCodeSVG
                value={joinUrl}
                size={148}
                marginSize={4}
                title={t("Rejoindre le quiz", "Join quiz")}
              />
              <div>
                <h2>{t("Inviter à répondre", "Invite participants")}</h2>
                <p className="quiz-join-code">
                  <bdi>{data.session.code}</bdi>
                </p>
                <CopyValue
                  label={t("Copier le lien", "Copy link")}
                  value={joinUrl}
                />
                {closesAt && (
                  <CopyValue
                    label={t("Copier un message de relance", "Copy a reminder")}
                    value={t(
                      `Le quiz « ${data.session.title} » est ouvert jusqu’au ${date(closesAt)}. Pour répondre : ${joinUrl} (code ${data.session.code}). Si vous l’avez commencé, votre code de retour vous ramène où vous en étiez.`,
                      `The quiz “${data.session.title}” is open until ${date(closesAt)}. To answer: ${joinUrl} (code ${data.session.code}). If you started it, your return code takes you back where you left off.`,
                    )}
                  />
                )}
              </div>
            </section>
          )}

          {data.control?.canViewResults && phase !== "draft" && done > 0 && (
            <QuizResults
              key={`${data.session.id}:${phase}`}
              sessionId={data.session.id}
            />
          )}
          <QuizConnection
            degraded={degraded}
            stale={stale}
            online={online}
            updatedAt={updatedAt}
            refresh={refresh}
          />
        </div>

        <div className="control-stack">
          <section className="quiz-panel">
            <h2>
              {t("Suivi des participants", "Participant progress")}{" "}
              <small>
                {data.participantCount}/{data.session.capacity}
              </small>
            </h2>
            {rows.length > 0 && (
              <dl className="quiz-timing quiz-self-figures">
                <div>
                  <dt>{t("Ont terminé", "Finished")}</dt>
                  <dd>
                    {t(
                      `${done} sur ${rows.length}`,
                      `${done} of ${rows.length}`,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("En cours", "In progress")}</dt>
                  <dd>{playing}</dd>
                </div>
                <div>
                  <dt>{t("Pas commencé", "Not started")}</dt>
                  <dd>{waiting}</dd>
                </div>
              </dl>
            )}
            {rows.length ? (
              <table className="quiz-self-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Participant", "Participant")}</th>
                    <th scope="col">{t("Avancée", "Progress")}</th>
                    <th scope="col">{t("Score", "Score")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const person = people.get(row.participantId);
                    return (
                      <tr key={row.participantId}>
                        <td>
                          <span className="quiz-person">
                            <QuizAvatar
                              avatar={person?.avatar}
                              name={person?.name ?? ""}
                            />
                            <bdi>{person?.name}</bdi>
                          </span>
                        </td>
                        <td>
                          <span className="quiz-self-progress">
                            {row.status === "waiting"
                              ? t("Pas commencé", "Not started")
                              : row.status === "done"
                                ? t("Terminé", "Finished")
                                : t(
                                    `Question ${row.index + 1} sur ${row.total}`,
                                    `Question ${row.index + 1} of ${row.total}`,
                                  )}
                            <progress
                              aria-hidden="true"
                              value={
                                row.status === "done" ? row.total : row.index
                              }
                              max={Math.max(1, row.total)}
                            />
                          </span>
                        </td>
                        <td>{row.status === "waiting" ? "" : row.score}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="help">
                {t(
                  "Personne n’a encore rejoint le quiz.",
                  "Nobody has joined the quiz yet.",
                )}
              </p>
            )}
            {phase === "lobby" && rows.length > 0 && (
              <p className="help">
                {t(
                  "Classés par score. Ce classement reste visible de vous seul jusqu’à la date de fin.",
                  "Sorted by score. Only you see this ranking until the end date.",
                )}
              </p>
            )}
          </section>
          {phase === "finished" && <QuizRanking data={data} podium />}
        </div>
      </div>
    </>
  );
}
