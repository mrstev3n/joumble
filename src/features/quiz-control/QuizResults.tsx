import { useEffect, useRef, useState } from "react";
import { QuizAvatar } from "../quiz-play/QuizAvatar.tsx";
import type { QuizDetailedResults } from "../../../shared/quiz.ts";
import { quizGet } from "../../lib/quiz-client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";
import { QuizError } from "../quiz-play/QuizError.tsx";
import { quizResultsCsv } from "./results.ts";
export function QuizResultsTable({ data }: { data: QuizDetailedResults }) {
  const { t, locale } = useLocale();
  const statuses = {
    correct: ["Bonne réponse", "Correct"],
    partial: ["Réponse en partie juste", "Partly correct"],
    incorrect: ["Réponse incorrecte", "Incorrect"],
    unanswered: ["Sans réponse", "Unanswered"],
    cancelled: ["Question annulée", "Cancelled question"],
    poll: ["Réponse sans correction", "Answer without correction"],
  } as const;
  const jokers = data.participants.some((p) => p.bestStreak !== undefined);
  // Launch: an assessment counts the times each participant left the page.
  const leaves = data.participants.some((p) => p.pageLeaves !== undefined);
  const jokerNames = {
    hint: t("Indice", "Hint"),
    fifty: t("50/50", "50/50"),
    peek: t("Coup d’œil", "Quick look"),
  } as const;
  const number = (value: number | null) =>
    value === null
      ? t("Indisponible", "Unavailable")
      : new Intl.NumberFormat(locale).format(value);
  return (
    <>
      <p>
        {t("Lecture du", "Snapshot at")}{" "}
        {new Date(data.serverNow).toLocaleString(locale)} · {data.rounds.length}{" "}
        {t("manches révélées", "revealed rounds")}
      </p>
      {data.session.interrupted && (
        <p>
          {t(
            "Partie interrompue : seules les manches révélées sont incluses.",
            "Game interrupted: only revealed rounds are included.",
          )}
        </p>
      )}
      {!data.participants.length ? (
        <p>
          {t("Aucune participation enregistrée.", "No recorded participants.")}
        </p>
      ) : (
        <>
          <div
            className="quiz-results-scroll"
            role="region"
            aria-label={t(
              "Synthèse des résultats privés",
              "Private results summary",
            )}
            tabIndex={0}
          >
            <table>
              <caption>
                {t("Résultats par participant", "Participant results")}
              </caption>
              <thead>
                <tr>
                  {[
                    t("Pseudo", "Display name"),
                    t("Exclu", "Excluded"),
                    t("Score", "Score"),
                    t("Rang", "Rank"),
                    t(
                      "Temps des bonnes réponses (ms)",
                      "Correct answer time (ms)",
                    ),
                    ...(jokers
                      ? [t("Plus longue série", "Longest streak")]
                      : []),
                    ...(leaves
                      ? [t("Sorties de la page", "Times the page was left")]
                      : []),
                  ].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.participants.map((player) => (
                  <tr key={player.id}>
                    <th scope="row">
                      <span className="quiz-person">
                        <QuizAvatar avatar={player.avatar} name={player.name} />
                        <bdi>{player.name}</bdi>
                      </span>
                    </th>
                    <td>
                      {player.excluded ? t("Oui", "Yes") : t("Non", "No")}
                    </td>
                    <td>{number(player.score)}</td>
                    <td>{number(player.rank)}</td>
                    <td>{number(player.correctElapsedMs)}</td>
                    {jokers && <td>{number(player.bestStreak ?? null)}</td>}
                    {leaves && <td>{number(player.pageLeaves ?? null)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.rounds.length ? (
            <p>
              {t(
                "Aucune manche révélée : aucune réponse détaillée n’est disponible.",
                "No revealed rounds: no detailed answers are available.",
              )}
            </p>
          ) : (
            <details>
              <summary>{t("Réponses par manche", "Answers by round")}</summary>
              <div
                className="quiz-results-scroll"
                role="region"
                aria-label={t(
                  "Réponses détaillées privées",
                  "Private detailed answers",
                )}
                tabIndex={0}
              >
                <table>
                  <caption>
                    {t("Manches révélées uniquement", "Revealed rounds only")}
                  </caption>
                  <thead>
                    <tr>
                      {[
                        t("Pseudo", "Display name"),
                        t("Question", "Question"),
                        t("Choix retenu", "Retained choice"),
                        t("Statut", "Status"),
                        t("Points", "Points"),
                        t("Temps actif (ms)", "Active time (ms)"),
                        ...(jokers ? [t("Joker", "Joker")] : []),
                      ].map((label) => (
                        <th key={label} scope="col">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.participants.flatMap((player) =>
                      data.rounds.map((round) => {
                        const answer = player.answers.find(
                          (item) => item.questionId === round.questionId,
                        );
                        return (
                          <tr key={`${player.id}:${round.questionId}`}>
                            <th scope="row">
                              <span className="quiz-person">
                                <QuizAvatar
                                  avatar={player.avatar}
                                  name={player.name}
                                />
                                <bdi>{player.name}</bdi>
                              </span>
                              {player.excluded && (
                                <small> · {t("Exclu", "Excluded")}</small>
                              )}
                            </th>
                            <td>
                              {round.number} ·{" "}
                              <bdi>
                                {round.text ||
                                  t(
                                    "Question illustrée",
                                    "Illustrated question",
                                  )}
                              </bdi>
                            </td>
                            <td>
                              <bdi>
                                {answer?.choiceLabel ||
                                  answer?.choiceText ||
                                  (answer?.status === "unanswered"
                                    ? t("Sans réponse", "Unanswered")
                                    : t(
                                        "Libellé indisponible",
                                        "Label unavailable",
                                      ))}
                              </bdi>
                            </td>
                            <td>
                              {answer
                                ? t(
                                    statuses[answer.status][0],
                                    statuses[answer.status][1],
                                  )
                                : t("Donnée indisponible", "Data unavailable")}
                            </td>
                            <td>{number(answer?.score ?? null)}</td>
                            <td>{number(answer?.elapsedMs ?? null)}</td>
                            {jokers && (
                              <td>
                                {answer?.joker
                                  ? jokerNames[answer.joker]
                                  : t("Aucun", "None")}
                              </td>
                            )}
                          </tr>
                        );
                      }),
                    )}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
    </>
  );
}
export function QuizResults({ sessionId }: { sessionId: string }) {
  const { t } = useLocale();
  const [data, setData] = useState<QuizDetailedResults>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState<"load" | "export">();
  const [prepared, setPrepared] = useState(false);
  const gate = useRef(false);
  const active = useRef(true);
  const objectUrls = useRef(new Set<string>());
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      for (const url of objectUrls.current) URL.revokeObjectURL(url);
      objectUrls.current.clear();
    };
  }, [sessionId]);
  const load = async (download = false) => {
    if (gate.current) return;
    gate.current = true;
    setBusy(download ? "export" : "load");
    setError(undefined);
    setPrepared(false);
    try {
      // Every export rereads the permission-checked endpoint; cached UI is never export authority.
      const value = await quizGet<QuizDetailedResults>(
        `/sessions/${encodeURIComponent(sessionId)}/results`,
      );
      if (!active.current) return;
      setData(value);
      if (download) {
        const url = URL.createObjectURL(
          new Blob([quizResultsCsv(value)], { type: "text/csv;charset=utf-8" }),
        );
        objectUrls.current.add(url);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "joumble-resultats.csv";
        try {
          document.body.appendChild(anchor);
          anchor.click();
        } finally {
          anchor.remove();
          setTimeout(() => {
            URL.revokeObjectURL(url);
            objectUrls.current.delete(url);
          }, 1000);
        }
        setPrepared(true);
      }
    } catch (e) {
      if (active.current) {
        setData(undefined);
        setError(e);
      }
    } finally {
      gate.current = false;
      if (active.current) setBusy(undefined);
    }
  };
  return (
    <section className="quiz-panel">
      <h2>{t("Résultats privés détaillés", "Private detailed results")}</h2>
      <p>
        {t(
          "Accès réservé au droit résultats. Les détails et l’export incluent uniquement les manches révélées, avec les participations exclues identifiées.",
          "Results permission required. Details and export include revealed rounds only, with excluded participants identified.",
        )}
      </p>
      <div className="quiz-actions" aria-busy={Boolean(busy)}>
        <Button
          className="secondary"
          disabled={Boolean(busy)}
          onClick={() => void load()}
        >
          {busy === "load"
            ? t("Lecture…", "Loading…")
            : data
              ? t("Actualiser les résultats", "Refresh results")
              : t("Consulter les résultats détaillés", "View detailed results")}
        </Button>
        <Button
          className="secondary"
          disabled={Boolean(busy) || !data}
          onClick={() => void load(true)}
        >
          {busy === "export"
            ? t("Préparation du CSV…", "Preparing CSV…")
            : t("Exporter en CSV", "Export CSV")}
        </Button>
      </div>
      {Boolean(error) && <QuizError error={error} retry={() => load()} />}
      {prepared && (
        <p role="status">
          {t(
            "Export préparé. Votre navigateur prend en charge l’enregistrement du fichier.",
            "Export prepared. Your browser handles saving the file.",
          )}
        </p>
      )}
      {data && <QuizResultsTable data={data} />}
      <p className="help">
        {t(
          "CSV UTF-8. Les textes pouvant être interprétés comme formules sont exportés comme littéraux. Chaque export revérifie votre droit d’accès.",
          "UTF-8 CSV. Text that could be interpreted as a formula is exported as literal text. Every export rechecks your permission.",
        )}
      </p>
    </section>
  );
}
