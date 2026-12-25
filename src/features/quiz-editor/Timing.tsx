import { useLocale } from "../../lib/i18n.tsx";
import { Field, InfoTip, Select } from "../../ui/components.tsx";
import {
  defaultQuizSelfPace,
  effectiveQuizTiming,
  estimateQuizDuration,
  quizIsSelfPaced,
  type QuizSelfPace,
  quizIsAssessment,
  quizIsRemote,
  type QuizSessionSetup,
  type QuizSettings,
  type QuizTiming,
  QUIZ_PAGE_SECONDS_DEFAULT,
  QUIZ_PAGE_SECONDS_MAX,
  QUIZ_PAGE_SECONDS_MIN,
} from "../../../shared/quiz.ts";
import { HelpLink } from "../help/HelpLink.tsx";
import { Fold } from "./Fold.tsx";
/** The three durations a question may change on its own. */
const durations = [
  {
    key: "answerSeconds",
    fr: "Réponse",
    en: "Answer",
    labelFr: "Temps pour répondre",
    labelEn: "Time to answer",
    infoFr: "Secondes laissées pour répondre.",
    infoEn: "Seconds given to answer.",
    min: 1,
    max: 600,
  },
  {
    key: "revealSeconds",
    fr: "Correction",
    en: "Correction",
    labelFr: "Affichage de la correction",
    labelEn: "Correction on screen",
    infoFr:
      "Durée de la bonne réponse à l’écran, en passage automatique. En manuel, elle reste jusqu’à votre clic.",
    infoEn:
      "How long the correct answer stays on screen when moving on automatically. In manual mode, it stays until you click.",
    min: 1,
    max: 300,
  },
  {
    key: "intermissionSeconds",
    fr: "Pause",
    en: "Break",
    labelFr: "Pause entre deux questions",
    labelEn: "Break between questions",
    infoFr:
      "Classement provisoire ou pause avant la question suivante. 0 pour enchaîner.",
    infoEn:
      "Live leaderboard or break before the next question. 0 to go straight on.",
    min: 0,
    max: 120,
  },
] as const;
export function TimingSettings({
  content,
  onChange,
  launch = false,
}: {
  content: Pick<QuizSessionSetup, "settings" | "questions">;
  onChange: (settings: QuizSettings) => void;
  /** At launch, a self-paced game also takes its window end. */
  launch?: boolean;
}) {
  const { t } = useLocale();
  const s = content.settings;
  const set = (patch: Partial<QuizSettings>) => onChange({ ...s, ...patch });
  if (quizIsSelfPaced(s))
    return (
      <section className="form-panel">
        <h2 className="help-heading">
          {t("Rythme de la partie", "Game pace")}
          <HelpLink
            article="preparer-un-quiz"
            section="rythme"
            label={t("rythme de la partie", "game pace")}
          />
        </h2>
        <PaceSettings settings={s} onChange={onChange} launch={launch} />
      </section>
    );
  return (
    <section className="form-panel">
      <h2 className="help-heading">
        {t("Rythme de la partie", "Game pace")}
        <HelpLink
          article="preparer-un-quiz"
          section="rythme"
          label={t("rythme de la partie", "game pace")}
        />
      </h2>
      <PaceSettings settings={s} onChange={onChange} launch={launch} />
      <p className="help">
        {t(
          "Chaque question reprend ces réglages. Une question peut avoir les siens, dans ses propres réglages.",
          "Each question uses these settings. A question can have its own, in its own settings.",
        )}
      </p>
      <Fold
        id="settings-durations"
        level={4}
        className="quiz-settings-fold"
        title={t("Durées, en secondes", "Durations, in seconds")}
      >
        <div className="quiz-field-grid">
          {durations.map((d) => (
            <Field
              key={d.key}
              label={t(d.labelFr, d.labelEn)}
              info={t(d.infoFr, d.infoEn)}
              type="number"
              min={d.min}
              max={d.max}
              step={1}
              required
              value={s[d.key]}
              onChange={(e) => set({ [d.key]: Number(e.target.value) })}
            />
          ))}
          <Field
            label={t("Décompte de départ", "Starting countdown")}
            info={t(
              "Compte à rebours avant la première question.",
              "Countdown before the first question.",
            )}
            type="number"
            min={0}
            max={30}
            step={1}
            required
            value={s.countdownSeconds}
            onChange={(e) => set({ countdownSeconds: Number(e.target.value) })}
          />
          <Field
            label={t("Classement final", "Final leaderboard")}
            info={t(
              "Durée du classement final avant la fin de la partie. Il reste consultable ensuite.",
              "How long the final leaderboard shows before the game ends. It can still be viewed afterwards.",
            )}
            type="number"
            min={0}
            max={600}
            step={1}
            required
            value={s.finalSeconds}
            onChange={(e) => set({ finalSeconds: Number(e.target.value) })}
          />
        </div>
        <label className="field">
          <span className="field-label">
            <span>{t("Passage à la suite", "Moving on")}</span>
            <InfoTip
              label={t("Passage à la suite", "Moving on")}
              text={t(
                "Manuel : vous cliquez pour passer à la question suivante. Automatique : la partie avance seule après la correction.",
                "Manual: you click to go to the next question. Automatic: the game moves on by itself after the correction.",
              )}
            />
          </span>
          <Select
            value={s.progression}
            onChange={(e) =>
              set({ progression: e.target.value as QuizTiming["progression"] })
            }
          >
            <option value="manual">{t("Manuel", "Manual")}</option>
            <option value="automatic">{t("Automatique", "Automatic")}</option>
          </Select>
        </label>
      </Fold>
      <Fold
        id="settings-room"
        level={4}
        className="quiz-settings-fold"
        title={t("La salle", "The room")}
      >
        <div className="quiz-field-grid">
          <Field
            label={t("Nombre de places", "Number of seats")}
            info={t(
              "Nombre maximal de participants, jusqu’à 100. À ce plafond, la fluidité n’est pas garantie.",
              "Most participants admitted, up to 100. At that limit, smooth play is not guaranteed.",
            )}
            type="number"
            min={1}
            max={100}
            step={1}
            required
            value={s.capacity}
            onChange={(e) => set({ capacity: Number(e.target.value) })}
          />
          <Field
            label={t(
              "Secondes par page de correction",
              "Seconds per correction page",
            )}
            info={t(
              "Quand la correction tient sur plusieurs pages, l’écran de la salle passe à la suivante après ce délai, de 2 à 15 secondes.",
              "When the correction spans several pages, the room screen moves to the next one after this delay, from 2 to 15 seconds.",
            )}
            type="number"
            min={QUIZ_PAGE_SECONDS_MIN}
            max={QUIZ_PAGE_SECONDS_MAX}
            step={1}
            value={s.pageSeconds ?? QUIZ_PAGE_SECONDS_DEFAULT}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              set({
                pageSeconds:
                  !n || n === QUIZ_PAGE_SECONDS_DEFAULT
                    ? undefined
                    : Math.min(
                        QUIZ_PAGE_SECONDS_MAX,
                        Math.max(QUIZ_PAGE_SECONDS_MIN, n),
                      ),
              });
            }}
          />
          <Field
            label={t(
              "Rangs affichés au classement",
              "Ranks shown on the leaderboard",
            )}
            info={t(
              "Nombre de participants montrés au classement, par exemple les 10 premiers.",
              "How many participants the leaderboard shows, the top 10 for example.",
            )}
            type="number"
            min={1}
            max={100}
            step={1}
            required
            value={s.leaderboardSize}
            onChange={(e) => set({ leaderboardSize: Number(e.target.value) })}
          />
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={s.admissionOpen}
            onChange={(e) => set({ admissionOpen: e.target.checked })}
          />
          {t(
            "Laisser entrer de nouveaux participants pendant la partie",
            "Let new participants in during the game",
          )}
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={s.showInterimLeaderboard !== false}
            onChange={(e) => set({ showInterimLeaderboard: e.target.checked })}
          />
          {t(
            "Montrer le classement provisoire pendant les pauses",
            "Show the live leaderboard during breaks",
          )}
        </label>
      </Fold>
      {/* Launch: neither a remote game nor an assessment has a participant on stage. */}
      {!quizIsRemote(s) && !quizIsAssessment(s) && (
        <Fold
          id="settings-stage"
          level={4}
          className="quiz-settings-fold"
          title={t("Joueur sur scène", "Player on stage")}
        >
          <p className="help">
            {t(
              "Pendant n’importe quelle partie, vous pouvez inviter un participant sur scène depuis la console : la salle suit son jeu sur l’écran. D’habitude, elle découvre son choix à la correction.",
              "During any game, you can invite a participant on stage from the console: the room follows their game on screen. Usually, it sees their choice at the correction.",
            )}
          </p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={Boolean(s.practice)}
              onChange={(e) =>
                set({ practice: e.target.checked ? true : undefined })
              }
            />
            {t(
              "Montrer en direct le choix du joueur sur scène",
              "Show the stage player’s choice live",
            )}
          </label>
          <p className="help">
            {t(
              "La salle voit sa réponse pendant qu’il choisit, pour apprendre le jeu à un groupe. Les scores comptent comme d’habitude.",
              "The room sees their answer while they choose, to teach the game to a group. Scores count as usual.",
            )}
          </p>
        </Fold>
      )}
      <DurationEstimate content={content} />
    </section>
  );
}
/** "2026-12-08T18:00:00.000Z" → the local "2026-12-08T19:00" a date field reads. */
function localDateTime(iso: string | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Rythme libre: the conducted game, or each participant alone within a window.
 * A self-paced game keeps the answer time as its per-question clock.
 */
function PaceSettings({
  settings: s,
  onChange,
  launch,
}: {
  settings: QuizSettings;
  onChange: (settings: QuizSettings) => void;
  launch: boolean;
}) {
  const { t } = useLocale();
  const self = quizIsSelfPaced(s);
  const pace: QuizSelfPace = { ...defaultQuizSelfPace, ...s.selfPace };
  const setPace = (patch: Partial<QuizSelfPace>) =>
    onChange({ ...s, selfPace: { ...pace, ...patch } });
  return (
    <>
      <label className="field">
        <span className="field-label">
          <span>{t("Déroulement", "How it runs")}</span>
          <InfoTip
            label={t("Déroulement", "How it runs")}
            text={t(
              "En direct, vous faites avancer la salle question par question, avec l’écran projeté. Chacun à son rythme, chaque participant répond seul sur son téléphone jusqu’à la date de fin, sans écran ni animation : pour un devoir, une révision ou une préparation.",
              "Live, you move the room on question by question, with the shared screen. At their own pace, each participant answers alone on their phone until the end date, with no screen or hosting: for homework, revision or preparation.",
            )}
          />
        </span>
        <Select
          value={self ? "self" : "synchronized"}
          onChange={(e) =>
            onChange(
              e.target.value === "self"
                ? { ...s, pace: "self", selfPace: pace }
                : { ...s, pace: undefined, selfPace: undefined },
            )
          }
        >
          <option value="synchronized">
            {t("En direct, j’anime la salle", "Live, I host the room")}
          </option>
          <option value="self">
            {t("Chacun à son rythme", "Each at their own pace")}
          </option>
        </Select>
      </label>
      {self && (
        <>
          {launch && (
            <Field
              label={t("Date de fin", "End date")}
              info={t(
                "Après cette date, plus personne ne peut répondre et chacun découvre son rang. Vous pourrez la prolonger depuis la console.",
                "After this date, nobody can answer any more and everyone sees their rank. You can extend it from the console.",
              )}
              type="datetime-local"
              required
              value={localDateTime(pace.closesAt)}
              onChange={(e) => {
                const at = new Date(e.target.value);
                setPace({
                  closesAt: Number.isNaN(at.getTime())
                    ? undefined
                    : at.toISOString(),
                });
              }}
            />
          )}
          <label className="field">
            <span className="field-label">
              <span>{t("Chrono", "Clock")}</span>
              <InfoTip
                label={t("Chrono", "Clock")}
                text={t(
                  "Avec un chrono, chaque question laisse son temps de réponse, compté depuis son ouverture sur le téléphone, et le temps départage les égalités. Sans chrono, les égalités partagent le même rang.",
                  "With a clock, each question gives its answer time, counted from when it opens on the phone, and time breaks ties. Without a clock, equal scores share the same rank.",
                )}
              />
            </span>
            <Select
              value={pace.timer}
              onChange={(e) =>
                setPace({ timer: e.target.value as QuizSelfPace["timer"] })
              }
            >
              <option value="question">
                {t("Un chrono par question", "A clock for each question")}
              </option>
              <option value="none">{t("Aucun chrono", "No clock")}</option>
            </Select>
          </label>
          {pace.timer === "question" && (
            <Field
              label={t("Temps pour répondre", "Time to answer")}
              info={t(
                "Le nombre de secondes laissé pour chaque question. Une question peut avoir le sien.",
                "How many seconds each question gives. A question can have its own.",
              )}
              type="number"
              min={1}
              max={600}
              step={1}
              required
              value={s.answerSeconds}
              onChange={(e) =>
                onChange({ ...s, answerSeconds: Number(e.target.value) })
              }
            />
          )}
          <label className="field">
            <span className="field-label">
              <span>{t("Correction", "Correction")}</span>
              <InfoTip
                label={t("Correction", "Correction")}
                text={t(
                  "Quand le participant découvre la bonne réponse et l’explication. Pour une évaluation, gardez-les jusqu’à la date de fin : personne ne peut alors transmettre les réponses.",
                  "When the participant sees the right answer and the explanation. For an assessment, keep them until the end date: nobody can then pass the answers on.",
                )}
              />
            </span>
            <Select
              value={pace.correction}
              onChange={(e) =>
                setPace({
                  correction: e.target.value as QuizSelfPace["correction"],
                })
              }
            >
              <option value="each">
                {t("Après chaque question", "After each question")}
              </option>
              <option value="end">
                {t("À la fin de son parcours", "At the end of their run")}
              </option>
              <option value="closed">
                {t("À la date de fin", "At the end date")}
              </option>
            </Select>
          </label>
        </>
      )}
      {self && (
        <p className="help">
          {t(
            "Pendant la période, vous seul voyez le classement. Chaque participant voit son score en terminant, puis son rang à la date de fin.",
            "During the period, only you see the leaderboard. Each participant sees their score when they finish, then their rank at the end date.",
          )}
        </p>
      )}
    </>
  );
}
export function DurationEstimate({
  content,
}: {
  content: Pick<QuizSessionSetup, "settings" | "questions">;
}) {
  const { t } = useLocale();
  const e = estimateQuizDuration(content);
  const count = content.questions.length;
  return (
    <div className="quiz-estimate">
      <strong>
        {t("Durée estimée : ", "Estimated length: ")}
        {minutes(e.totalSeconds)}
      </strong>
      <p>
        {t(
          `Calculée à partir ${count > 1 ? `des ${count} questions et de leurs durées` : "de la question et de ses durées"}, dont ${minutes(e.untilResultsSeconds)} avant le classement final. Le temps passé dans le salon d’attente n’est pas compté.`,
          `Worked out from ${count > 1 ? `the ${count} questions and their durations` : "the question and its durations"}, including ${minutes(e.untilResultsSeconds)} before the final leaderboard. Time spent in the waiting room is not counted.`,
        )}
      </p>
      {e.manualStops > 0 && (
        <p className="help">
          {t(
            `${e.manualStops} correction${e.manualStops > 1 ? "s attendent" : " attend"} que vous passiez à la suite : la durée réelle dépendra de vous.`,
            `${e.manualStops} correction${e.manualStops > 1 ? "s wait" : " waits"} for you to move on: the real length will depend on you.`,
          )}
        </p>
      )}
    </div>
  );
}
/** 275 → "4 min 35 s". */
function minutes(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (!m) return `${s} s`;
  return s ? `${m} min ${s} s` : `${m} min`;
}
/** Usual choices for a question's own duration, in seconds. */
const presets: Record<(typeof durations)[number]["key"], number[]> = {
  answerSeconds: [5, 10, 15, 20, 30, 45, 60, 90, 120, 180],
  revealSeconds: [3, 5, 8, 10, 15, 20, 30, 60],
  intermissionSeconds: [0, 3, 5, 10, 15, 20, 30],
};

/**
 * A question follows the game's pace unless it says otherwise. The answer
 * time is the exception people make; the other durations wait, folded.
 */
export function QuestionTiming({
  content,
  question,
  onChange,
}: {
  content: Pick<QuizSessionSetup, "settings" | "questions">;
  question: Pick<QuizSessionSetup["questions"][number], "timing">;
  onChange: (timing: Partial<QuizTiming>) => void;
}) {
  const { t } = useLocale();
  const s = content.settings;
  const set = (key: keyof QuizTiming, value: number | string | undefined) => {
    const next = { ...question.timing };
    if (value === undefined) delete next[key];
    else Object.assign(next, { [key]: value });
    onChange(next);
  };
  const choice = (d: (typeof durations)[number]) => {
    const own = question.timing[d.key];
    const values = [
      ...new Set([...presets[d.key], ...(own === undefined ? [] : [own])]),
    ]
      .filter((n) => n >= d.min && n <= d.max)
      .sort((a, b) => a - b);
    return (
      <label className="field" key={d.key}>
        <span>{t(d.labelFr, d.labelEn)}</span>
        <Select
          value={own === undefined ? "inherit" : String(own)}
          onChange={(e) =>
            set(
              d.key,
              e.target.value === "inherit" ? undefined : Number(e.target.value),
            )
          }
        >
          <option value="inherit">
            {t("Comme la partie", "As the game")} ({s[d.key]} s)
          </option>
          {values.map((n) => (
            <option key={n} value={n}>
              {n} s
            </option>
          ))}
        </Select>
      </label>
    );
  };
  const [answer, ...others] = durations;
  const moreSet =
    question.timing.revealSeconds !== undefined ||
    question.timing.intermissionSeconds !== undefined ||
    question.timing.progression !== undefined;
  return (
    <>
      {choice(answer)}
      <details className="quiz-timing-more" open={moreSet || undefined}>
        <summary>
          {t("Correction, pause et passage", "Correction, break and moving on")}
        </summary>
        {others.map(choice)}
        <label className="field">
          <span>{t("Passage à la suite", "Moving on")}</span>
          <Select
            value={question.timing.progression ?? "inherit"}
            onChange={(e) =>
              set(
                "progression",
                e.target.value === "inherit" ? undefined : e.target.value,
              )
            }
          >
            <option value="inherit">
              {t("Comme la partie", "As the game")} (
              {s.progression === "manual"
                ? t("manuel", "manual")
                : t("automatique", "automatic")}
              )
            </option>
            <option value="manual">{t("Manuel", "Manual")}</option>
            <option value="automatic">{t("Automatique", "Automatic")}</option>
          </Select>
        </label>
      </details>
    </>
  );
}
