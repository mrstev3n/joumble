import { useEffect, useId, useMemo, useState } from "react";
import { useLocale } from "../../lib/i18n.tsx";
import { quizGet } from "../../lib/quiz-client.ts";
import { Button } from "../../ui/components.tsx";
import {
  quizIsQuiz,
  type QuizListing,
  type QuizQuestion,
} from "../../../shared/quiz.ts";
import { duplicateQuestion, type QuestionFormat } from "./model.ts";
import { NewQuestionForm } from "./QuestionFormat.tsx";
import {
  parseSpreadsheet,
  spreadsheetTemplate,
  type SpreadsheetProblem,
} from "./spreadsheet.ts";

type Source = "new" | "bank" | "import";

/** The three ways to add questions: write one, reuse from my quizzes, import a sheet. */
export function QuestionSources({
  onAdd,
  onAddMany,
  onCancel,
  workspaceId,
  excludeActivityId,
  room,
}: {
  onAdd: (format: QuestionFormat) => void;
  onAddMany: (questions: QuizQuestion[]) => void;
  onCancel?: () => void;
  workspaceId: string;
  excludeActivityId?: string;
  /** How many questions the quiz can still take. */
  room: number;
}) {
  const { t } = useLocale();
  const [source, setSource] = useState<Source>("new");
  return (
    <div className="quiz-sources">
      <div
        className="quiz-source-tabs"
        role="group"
        aria-label={t("Ajouter des questions", "Add questions")}
      >
        {(
          [
            ["new", t("Nouvelle", "New")],
            ["bank", t("Depuis mes quiz", "From my quizzes")],
            ["import", t("Depuis un tableur", "From a spreadsheet")],
          ] as [Source, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={source === value}
            onClick={() => setSource(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {source === "new" && (
        <NewQuestionForm onAdd={onAdd} onCancel={onCancel} />
      )}
      {source === "bank" && (
        <QuestionBank
          workspaceId={workspaceId}
          excludeActivityId={excludeActivityId}
          room={room}
          onAddMany={onAddMany}
        />
      )}
      {source === "import" && (
        <SpreadsheetImport room={room} onAddMany={onAddMany} />
      )}
    </div>
  );
}

interface BankEntry {
  key: string;
  quiz: string;
  question: QuizQuestion;
}

function QuestionBank({
  workspaceId,
  excludeActivityId,
  room,
  onAddMany,
}: {
  workspaceId: string;
  excludeActivityId?: string;
  room: number;
  onAddMany: (questions: QuizQuestion[]) => void;
}) {
  const { t } = useLocale();
  const searchId = useId();
  const [entries, setEntries] = useState<BankEntry[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    setFailed(false);
    quizGet<QuizListing>("/activities")
      .then((listing) => {
        if (!live) return;
        // Images belong to a workspace, so the bank stays within this quiz's.
        setEntries(
          listing.activities
            .filter(
              (a) =>
                quizIsQuiz(a.content) &&
                a.workspaceId === workspaceId &&
                !a.archivedAt &&
                a.id !== excludeActivityId,
            )
            .flatMap((a) =>
              a.content.questions
                .filter((q) => q.text.trim() || q.media.length)
                .map((question) => ({
                  key: a.id + ":" + question.id,
                  quiz: a.content.title,
                  question,
                })),
            ),
        );
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [workspaceId, excludeActivityId, attempt]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (entries ?? []).filter((e) => {
      const haystack = [
        e.quiz,
        e.question.text,
        e.question.internalTitle,
        ...e.question.choices.map((c) => c.text),
      ]
        .join(" ")
        .toLowerCase();
      return words.every((w) => haystack.includes(w));
    });
  }, [entries, query]);
  const toggle = (key: string) =>
    setPicked((list) =>
      list.includes(key) ? list.filter((k) => k !== key) : [...list, key],
    );
  const tooMany = picked.length > room;
  const add = () => {
    const chosen = (entries ?? []).filter((e) => picked.includes(e.key));
    onAddMany(chosen.map((e) => duplicateQuestion(e.question)));
  };
  if (failed)
    return (
      <section className="form-panel">
        <p role="alert">
          {t(
            "Impossible de charger vos quiz pour le moment.",
            "Your quizzes could not be loaded right now.",
          )}
        </p>
        <div className="quiz-actions">
          <Button
            className="secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t("Réessayer", "Try again")}
          </Button>
        </div>
      </section>
    );
  if (!entries)
    return (
      <section className="form-panel" aria-busy="true">
        <p>{t("Chargement de vos quiz…", "Loading your quizzes…")}</p>
      </section>
    );
  if (!entries.length)
    return (
      <section className="form-panel">
        <p>
          {t(
            "Vos autres quiz de cet espace n’ont pas encore de questions. Celles que vous écrirez ailleurs apparaîtront ici.",
            "Your other quizzes in this workspace have no questions yet. The ones you write elsewhere will show up here.",
          )}
        </p>
      </section>
    );
  return (
    <section className="form-panel quiz-bank">
      <div className="field">
        <label htmlFor={searchId}>
          {t("Chercher une question", "Search for a question")}
        </label>
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(
            "Mot, réponse ou titre du quiz",
            "Word, answer or quiz title",
          )}
        />
      </div>
      <p className="quiz-bank-count" aria-live="polite">
        {shown.length === entries.length
          ? t(
              `${entries.length} questions dans vos quiz`,
              `${entries.length} questions in your quizzes`,
            )
          : t(
              `${shown.length} sur ${entries.length} questions`,
              `${shown.length} of ${entries.length} questions`,
            )}
      </p>
      {shown.length ? (
        <ul className="quiz-bank-list">
          {shown.slice(0, 60).map((e) => (
            <li key={e.key}>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={picked.includes(e.key)}
                  onChange={() => toggle(e.key)}
                />
                <span>
                  <strong>{e.question.text || e.question.internalTitle}</strong>
                  <small>
                    {e.quiz || t("Quiz sans titre", "Untitled quiz")} ·{" "}
                    {e.question.choices
                      .map((c) => c.text)
                      .filter(Boolean)
                      .join(", ")}
                  </small>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p>{t("Aucune question ne correspond.", "No question matches.")}</p>
      )}
      {shown.length > 60 && (
        <p className="quiz-bank-count">
          {t(
            "Seules les 60 premières sont affichées ; précisez la recherche.",
            "Only the first 60 are shown; narrow the search.",
          )}
        </p>
      )}
      {tooMany && (
        <p role="alert">
          {t(
            `Ce quiz peut encore recevoir ${room} questions.`,
            `This quiz can take ${room} more questions.`,
          )}
        </p>
      )}
      <div className="quiz-actions">
        <Button
          className="secondary"
          disabled={!picked.length || tooMany}
          onClick={add}
        >
          {picked.length > 1
            ? t(
                `Ajouter ${picked.length} questions`,
                `Add ${picked.length} questions`,
              )
            : t("Ajouter la question", "Add question")}
        </Button>
      </div>
    </section>
  );
}

function SpreadsheetImport({
  room,
  onAddMany,
}: {
  room: number;
  onAddMany: (questions: QuizQuestion[]) => void;
}) {
  const { t } = useLocale();
  const pasteId = useId();
  const fileId = useId();
  const [source, setSource] = useState("");
  const [fileError, setFileError] = useState(false);
  const result = useMemo(
    () => (source.trim() ? parseSpreadsheet(source) : undefined),
    [source],
  );
  const problemText = (p: SpreadsheetProblem) =>
    ({
      missing_text: t("la question est vide", "the question is empty"),
      too_few_choices: t(
        "il faut au moins deux réponses",
        "at least two answers are needed",
      ),
      missing_correct: t(
        "la bonne réponse manque",
        "the correct answer is missing",
      ),
      unknown_correct: t(
        "la bonne réponse ne correspond à aucune réponse",
        "the correct answer matches none of the answers",
      ),
      all_correct: t(
        "toutes les réponses sont marquées justes",
        "every answer is marked correct",
      ),
      invalid_points: t(
        "les points doivent aller de 1 à 10",
        "points must be from 1 to 10",
      ),
      too_long: t("un texte est trop long", "a text is too long"),
    })[p];
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([spreadsheetTemplate()], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "joumble-questions.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const read = async (file: File | undefined) => {
    setFileError(false);
    if (!file) return;
    if (file.size > 1_000_000) return setFileError(true);
    try {
      setSource(await file.text());
    } catch {
      setFileError(true);
    }
  };
  const count = result?.questions.length ?? 0;
  const tooMany = count > room;
  return (
    <section className="form-panel quiz-import">
      <p>
        {t(
          "Une ligne par question : la question, jusqu’à six réponses, puis la bonne réponse (son numéro, sa lettre ou son texte ; plusieurs séparées par un point-virgule), et si besoin l’explication, les points et un indice.",
          "One row per question: the question, up to six answers, then the correct answer (its number, letter or text; several separated by a semicolon), and optionally the explanation, points and a hint.",
        )}
      </p>
      <div className="quiz-actions">
        <Button className="secondary" onClick={download}>
          {t("Télécharger le modèle", "Download the template")}
        </Button>
      </div>
      <div className="field">
        <label htmlFor={pasteId}>
          {t(
            "Collez les lignes de votre tableur",
            "Paste the rows from your spreadsheet",
          )}
        </label>
        <textarea
          id={pasteId}
          rows={6}
          value={source}
          onChange={(e) => setSource(e.target.value)}
          spellCheck={false}
        />
      </div>
      <div className="field">
        <label htmlFor={fileId}>
          {t("Ou choisissez un fichier CSV", "Or choose a CSV file")}
        </label>
        <input
          id={fileId}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          onChange={(e) => void read(e.target.files?.[0])}
        />
        {fileError && (
          <span className="field-error" role="alert">
            {t(
              "Ce fichier n’a pas pu être lu. Enregistrez-le au format CSV, 1 Mo au plus.",
              "This file could not be read. Save it as CSV, 1 MB at most.",
            )}
          </span>
        )}
      </div>
      {result && (
        <div className="quiz-import-result" aria-live="polite">
          <p>
            {count
              ? t(
                  `${count} question${count > 1 ? "s" : ""} prête${count > 1 ? "s" : ""} à ajouter.`,
                  `${count} question${count > 1 ? "s" : ""} ready to add.`,
                )
              : t("Aucune ligne n’est utilisable.", "No row can be used.")}
          </p>
          {result.problems.length > 0 && (
            <ul>
              {result.problems.slice(0, 10).map(({ row, problem }) => (
                <li key={row}>
                  {t(`Ligne ${row} ignorée : `, `Row ${row} skipped: `)}
                  {problemText(problem)}.
                </li>
              ))}
              {result.problems.length > 10 && (
                <li>
                  {t(
                    `et ${result.problems.length - 10} autres lignes.`,
                    `and ${result.problems.length - 10} more rows.`,
                  )}
                </li>
              )}
            </ul>
          )}
          {tooMany && (
            <p role="alert">
              {t(
                `Ce quiz peut encore recevoir ${room} questions.`,
                `This quiz can take ${room} more questions.`,
              )}
            </p>
          )}
        </div>
      )}
      <div className="quiz-actions">
        <Button
          className="secondary"
          disabled={!count || tooMany}
          onClick={() => result && onAddMany(result.questions)}
        >
          {count > 1
            ? t(`Ajouter ${count} questions`, `Add ${count} questions`)
            : t("Ajouter la question", "Add question")}
        </Button>
      </div>
    </section>
  );
}
