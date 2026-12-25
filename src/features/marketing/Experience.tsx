import { useState } from "react";
import { ChevronDown, ChevronRight, Ellipsis, Minus } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Logo } from "../../ui/Logo.tsx";

const people = [
  { name: "Jules", points: 10, state: "accepted" },
  { name: "Amina", points: 7, state: "partial" },
  { name: "Noé", points: null, state: "pending" },
  { name: "Léa", points: 0, state: "retry" },
] as const;
export function SampleLeaderboard() {
  const { t } = useLocale();
  return (
    <div className="mk-leaderboard">
      <h3>{t("Classement du groupe", "Group leaderboard")}</h3>
      <table
        aria-label={t("Exemple fictif de classement", "Sample leaderboard")}
      >
        <thead className="mk-sr-only">
          <tr>
            <th>{t("Rang", "Rank")}</th>
            <th>{t("Participant", "Participant")}</th>
            <th>{t("Points", "Points")}</th>
          </tr>
        </thead>
        <tbody>
          {people.map((person, i) => (
            <tr key={person.name}>
              <td>{[1, 2, 3, 3][i]}</td>
              <td>
                <span className={`mk-avatar mk-avatar-${i}`} aria-hidden="true">
                  {person.name[0]}
                </span>
                {person.name}
              </td>
              <td>{person.points ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export default function Experience() {
  const { t } = useLocale();
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const labels = {
    accepted: t("Validé", "Accepted"),
    partial: t("Partiel", "Partial"),
    pending: t("À vérifier", "To review"),
    retry: t("À reprendre", "Try again"),
  };
  return (
    <div className="mk-demo-window" aria-labelledby="experience">
      <div className="mk-window-chrome">
        <Ellipsis size={34} strokeWidth={4} aria-hidden="true" />
      </div>
      <div className="mk-demo-toolbar">
        <span className="mk-demo-brand">
          <Logo size={18} />
        </span>
        <span>{t("Ateliers", "Workshops")}</span>
        <ChevronRight size={12} aria-hidden="true" />
        <span>{t("Atelier d’observation", "Observation workshop")}</span>
        <span className="mk-demo-owner" aria-hidden="true">
          LD
        </span>
      </div>
      <div className="mk-demo-content">
        <h2 id="experience" tabIndex={-1}>
          {t("Atelier d’observation", "Observation workshop")}
        </h2>
        <MinusRule />
        <h3>{t("Demandes de validation", "Review requests")}</h3>
        <div className="mk-review-list">
          {people.map((person) => (
            <div key={person.name} className="mk-review-item">
              <button
                type="button"
                className="mk-review-row"
                aria-expanded={selected === person.name}
                aria-controls={`sample-${person.name}`}
                onClick={() => {
                  setSelected(selected === person.name ? null : person.name);
                  setFeedback("");
                }}
              >
                <span>{person.name}</span>
                <span className="mk-points">
                  {person.points === null
                    ? t("Pas noté", "Not scored")
                    : `${person.points} / 10`}
                </span>
                <span className={`mk-state mk-state-${person.state}`}>
                  {labels[person.state]}
                </span>
                <ChevronDown
                  className={selected === person.name ? "is-open" : ""}
                  size={15}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
              <div
                className="mk-review-detail"
                id={`sample-${person.name}`}
                hidden={selected !== person.name}
              >
                <p>{t("Observer un usage", "Observe a use case")}</p>
                <p>
                  {t(
                    "Ce panneau est un exemple. Les décisions et commentaires restent privés.",
                    "This is a sample panel. Decisions and comments stay private.",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setFeedback(
                      t(
                        "Exemple enregistré localement. Aucune partie n’a été modifiée.",
                        "Sample saved locally. No game was changed.",
                      ),
                    )
                  }
                >
                  {t("Essayer la validation", "Try a review")}
                </button>
                <p role="status">{feedback}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="mk-example-caption">
        {t(
          "Aperçu illustratif, données fictives",
          "Illustrative preview, sample data",
        )}
      </p>
    </div>
  );
}
function MinusRule() {
  return (
    <Minus
      className="mk-demo-rule"
      size={34}
      strokeWidth={2}
      aria-hidden="true"
    />
  );
}
