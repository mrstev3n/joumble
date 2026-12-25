import { useEffect, useState, type CSSProperties } from "react";
import { Trophy } from "lucide-react";
import { Avatar } from "../../ui/avatar/Avatar.tsx";
import { useLocale } from "../../lib/i18n.tsx";

/** A quiz that plays itself beside the sign-in form: questions follow one another,
 * the standings move, a winner takes the trophy, then it starts again.
 * Decorative: screen readers skip it, the form carries the page. */
type Question = { fr: string; en: string; shares: number[]; gains: number[] };
const questions: Question[] = [
  {
    fr: "Quel fleuve traverse le plus de pays ?",
    en: "Which river crosses the most countries?",
    shares: [18, 54, 9, 19],
    gains: [620, 940, 780, 410],
  },
  {
    fr: "Combien de côtés compte un hexagone ?",
    en: "How many sides does a hexagon have?",
    shares: [7, 12, 71, 10],
    gains: [300, 200, 960, 990],
  },
  {
    fr: "Quelle planète est la plus proche du Soleil ?",
    en: "Which planet is closest to the Sun?",
    shares: [63, 14, 11, 12],
    gains: [990, 900, 100, 300],
  },
  {
    fr: "En quelle année l’homme a-t-il marché sur la Lune ?",
    en: "In what year did humans walk on the Moon?",
    shares: [21, 9, 15, 55],
    gains: [980, 400, 850, 950],
  },
];
const players = [
  { name: "Awa", avatar: { emoji: "fox", color: "sun" } },
  { name: "Malik", avatar: { emoji: "owl", color: "violet" } },
  { name: "Inès", avatar: { emoji: "whale", color: "sky" } },
  { name: "Théo", avatar: { emoji: "frog", color: "mint" } },
];
/** Scores after each question, cumulated once. */
const totals = questions.reduce<number[][]>((rows, question, index) => {
  const previous = rows[index - 1] ?? players.map(() => 0);
  rows.push(previous.map((points, player) => points + question.gains[player]));
  return rows;
}, []);
const QUESTION_MS = 4200;
const WINNER_MS = 5200;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return reduced;
}

export function AuthScene() {
  const { t, locale } = useLocale();
  const reduced = usePrefersReducedMotion();
  // 0..n-1: a question; n: the winner.
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (reduced) return;
    let timer = 0;
    const next = () => {
      setStep((value) => {
        const following = (value + 1) % (questions.length + 1);
        timer = window.setTimeout(
          next,
          following === questions.length ? WINNER_MS : QUESTION_MS,
        );
        return following;
      });
    };
    timer = window.setTimeout(next, QUESTION_MS);
    // A hidden tab does not need to keep playing.
    const visibility = () => {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(next, QUESTION_MS);
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [reduced]);

  const shown = reduced ? 0 : step;
  const winner = shown === questions.length;
  const question = questions[Math.min(shown, questions.length - 1)];
  const scores = totals[Math.min(shown, questions.length - 1)];
  const order = players
    .map((player, index) => ({ ...player, index, points: scores[index] }))
    .sort((a, b) => b.points - a.points);
  const rank = new Map(order.map((row, position) => [row.index, position]));
  const top = order[0].points;
  const peak = Math.max(...question.shares);
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const champion = order[0];

  return (
    <aside className="auth-scene" aria-hidden="true">
      <div className={"auth-scene-panel" + (winner ? " is-winner" : "")}>
        <header className="auth-scene-head">
          <span className="auth-scene-label">
            {t(
              "Génie en herbe · Culture générale",
              "Budding genius · General knowledge",
            )}
          </span>
          <span className="auth-scene-meta">
            {winner
              ? t("Résultats", "Results")
              : t(
                  `Question ${shown + 1} sur ${questions.length}`,
                  `Question ${shown + 1} of ${questions.length}`,
                )}
          </span>
        </header>

        {winner ? (
          <div className="auth-scene-winner" key={"winner"}>
            <Trophy className="auth-scene-trophy" aria-hidden="true" />
            <span className="auth-scene-crown">
              <Avatar avatar={champion.avatar} name={champion.name} size="lg" />
            </span>
            <strong>{champion.name}</strong>
            <span>
              {t(
                `${number.format(champion.points)} points`,
                `${number.format(champion.points)} points`,
              )}
            </span>
          </div>
        ) : (
          <div className="auth-scene-round" key={shown}>
            <p className="auth-scene-question">{t(question.fr, question.en)}</p>
            <div className="auth-scene-chart">
              {question.shares.map((share, index) => (
                <div
                  key={index}
                  className="auth-scene-bar"
                  data-choice-index={index}
                  style={
                    {
                      "--share": share / peak,
                      "--order": index,
                    } as CSSProperties
                  }
                >
                  <span className="auth-scene-share">
                    {percent.format(share / 100)}
                  </span>
                  <span className="auth-scene-fill" />
                  <span className="auth-scene-letter">{"ABCD"[index]}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <ol
          className="auth-scene-standings"
          style={{ "--rows": players.length } as CSSProperties}
        >
          {players.map((player, index) => (
            <li
              key={player.name}
              data-first={rank.get(index) === 0 ? "" : undefined}
              style={{ "--rank": rank.get(index) } as CSSProperties}
            >
              <span className="auth-scene-rank">
                {(rank.get(index) ?? 0) + 1}
              </span>
              <Avatar avatar={player.avatar} name={player.name} size="sm" />
              <span className="auth-scene-name">{player.name}</span>
              <span className="auth-scene-track">
                <span
                  style={{ "--progress": scores[index] / top } as CSSProperties}
                />
              </span>
              <span className="auth-scene-points">
                {number.format(scores[index])}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
