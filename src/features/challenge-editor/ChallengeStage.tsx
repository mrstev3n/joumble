import { useEffect, useRef } from "react";
import type { Task } from "../../../shared/contracts.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { ChallengeImage } from "../challenge-image/ChallengeImage.tsx";

/**
 * The challenges as the participant reads them on their phone, since they are
 * not projected. The selected one is written in place; the others stay folded
 * and open on a tap.
 */
export function ChallengeStage({
  activityTitle,
  durationMinutes,
  tasks,
  selectedId,
  onSelect,
  onChange,
}: {
  activityTitle: string;
  durationMinutes: number;
  tasks: Task[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChange: (id: string, changes: Partial<Task>) => void;
}) {
  const { t } = useLocale();
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    card.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);
  const number = (i: number) => String(i + 1).padStart(2, "0");
  return (
    <div className="challenge-phone">
      <div className="challenge-phone-bar">
        <span dir="auto">
          {activityTitle.trim() || t("Activité sans nom", "Untitled activity")}
        </span>
        <span>{durationMinutes} min</span>
      </div>
      <h2 className="challenge-phone-heading">
        {t("Vos défis", "Your challenges")}
      </h2>
      <ol className="challenge-phone-list">
        {tasks.map((task, i) =>
          task.id === selectedId ? (
            <li key={task.id}>
              <article className="challenge-card" ref={card}>
                <span className="challenge-card-number" aria-hidden="true">
                  {number(i)}
                </span>
                <label className="challenge-card-title">
                  <span className="editor-sr">
                    {t("Titre du défi", "Challenge title")} {i + 1}
                  </span>
                  <textarea
                    rows={1}
                    maxLength={200}
                    dir="auto"
                    value={task.title}
                    placeholder={t("Titre du défi", "Challenge title")}
                    onChange={(e) =>
                      onChange(task.id, { title: e.target.value })
                    }
                  />
                </label>
                {task.image && (
                  <ChallengeImage image={task.image} actor="organizer" />
                )}
                <label className="challenge-card-text">
                  <span className="editor-sr">
                    {t("Consigne", "Instructions")}
                  </span>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    dir="auto"
                    value={task.description}
                    placeholder={t(
                      "Ce que l’équipe doit faire et envoyer comme preuve, et ce qui vaut tous les points.",
                      "What the team must do and send as proof, and what earns full points.",
                    )}
                    onChange={(e) =>
                      onChange(task.id, { description: e.target.value })
                    }
                  />
                </label>
                <div className="challenge-card-foot">
                  <strong className="challenge-card-points">
                    {task.points || 0}
                    <small> pts</small>
                  </strong>
                  {/* What the participant will press; inert here. */}
                  <span className="challenge-card-done" aria-hidden="true">
                    {task.proof === "photo"
                      ? t("Envoyer une photo", "Send a photo")
                      : task.proof === "text"
                        ? t("Écrire la réponse", "Write the answer")
                        : t("C’est fait", "Done")}
                  </span>
                </div>
              </article>
            </li>
          ) : (
            <li key={task.id}>
              <button
                type="button"
                className="challenge-fold"
                onClick={() => onSelect(task.id)}
              >
                <span className="challenge-card-number" aria-hidden="true">
                  {number(i)}
                </span>
                <span className="challenge-fold-title" dir="auto">
                  {task.title.trim() ||
                    t("Défi sans titre", "Untitled challenge")}
                </span>
                <span className="challenge-fold-points">
                  {task.points || 0} pts
                </span>
              </button>
            </li>
          ),
        )}
      </ol>
    </div>
  );
}
