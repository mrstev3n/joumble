import { useState } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { ErrorNotice } from "../../ui/components.tsx";
import { Shell } from "./Shell.tsx";
import { refreshOrganizerData, useOrganizerData } from "./data.ts";
import { KindIcon, ListSkeleton, PageHead } from "./ui.tsx";
import { useJournalLabel } from "./Overview.tsx";

type Filter = "all" | "challenge" | "quiz";

export default function Journal() {
  const { t, locale } = useLocale();
  const data = useOrganizerData();
  const label = useJournalLabel();
  const [filter, setFilter] = useState<Filter>("all");
  const entries = (data.workspace?.journal ?? []).filter(
    (e) => filter === "all" || e.kind.startsWith(filter),
  );
  const lang = locale === "fr" ? "fr-FR" : "en-GB";
  const dayKey = (iso: string) => new Date(iso).toDateString();
  const dayLabel = (iso: string) => {
    const d = new Date(iso);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (d.toDateString() === today.toDateString())
      return t("Aujourd’hui", "Today");
    if (d.toDateString() === yesterday.toDateString())
      return t("Hier", "Yesterday");
    return new Intl.DateTimeFormat(lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(d);
  };
  const time = (iso: string) =>
    new Intl.DateTimeFormat(lang, {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  const days: { key: string; at: string; items: typeof entries }[] = [];
  for (const entry of entries) {
    const key = dayKey(entry.at);
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(entry);
    else days.push({ key, at: entry.at, items: [entry] });
  }
  return (
    <Shell>
      <PageHead
        title={t("Journal", "Log")}
        intro={t(
          "L’historique de vos activités et de vos parties, du plus récent au plus ancien.",
          "The history of your activities and games, newest first.",
        )}
      />
      <div className="org-toolbar">
        <div
          className="org-tabs"
          role="group"
          aria-label={t("Filtrer par format", "Filter by format")}
        >
          {(
            [
              ["all", t("Tout", "Everything")],
              ["challenge", t("Défis", "Challenges")],
              ["quiz", t("Quiz", "Quiz")],
            ] as [Filter, string][]
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
      {Boolean(data.errors.workspace) && (
        <ErrorNotice
          error={data.errors.workspace}
          retry={() => void refreshOrganizerData()}
        />
      )}
      {!data.workspace && data.loading ? (
        <ListSkeleton rows={6} />
      ) : !days.length ? (
        <div className="org-panel">
          <p className="org-empty">
            {t(
              "Aucune action enregistrée pour l’instant.",
              "No action recorded yet.",
            )}
          </p>
        </div>
      ) : (
        days.map((day) => (
          <section className="org-journal-day" key={day.key}>
            <h2>{dayLabel(day.at)}</h2>
            <div className="org-panel">
              <ul className="org-list">
                {day.items.map((entry, index) => (
                  <li key={entry.id + entry.event + index}>
                    <div className="org-list-row">
                      <span className="org-journal-time">{time(entry.at)}</span>
                      <KindIcon
                        kind={
                          entry.kind.startsWith("quiz") ? "quiz" : "challenge"
                        }
                      />
                      <div>
                        <strong>{label(entry)}</strong>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))
      )}
      {entries.length >= 200 && (
        <p className="org-empty">
          {t(
            "Le journal affiche les 200 dernières actions.",
            "The log shows the latest 200 actions.",
          )}
        </p>
      )}
    </Shell>
  );
}
