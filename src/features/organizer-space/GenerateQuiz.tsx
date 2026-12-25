import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowLeft, Plus, X } from "lucide-react";
import {
  QUIZ_GENERATE_COUNT_MAX,
  QUIZ_GENERATE_COUNT_MIN,
  QUIZ_GENERATE_MATERIAL_MAX,
  QUIZ_GENERATE_PROMPT_MAX,
  QUIZ_PLAN_ITEM_MAX,
  type QuizGenerateRequest,
  type QuizPlan,
} from "../../../shared/quiz-generate.ts";
import type { QuizContent } from "../../../shared/quiz.ts";
import { api, ApiError } from "../../lib/client.ts";
import { useLocale } from "../../lib/i18n.tsx";
import { Button } from "../../ui/components.tsx";

const STASH = "joumble_generated_quiz:";
/** Hands the draft to the editor, which opens it unsaved for review. */
export function takeGeneratedQuiz(key: string): QuizContent | undefined {
  try {
    const raw = sessionStorage.getItem(STASH + key);
    return raw ? (JSON.parse(raw) as QuizContent) : undefined;
  } catch {
    return undefined;
  }
}

interface Material {
  name: string;
  text: string;
  pages?: number;
}

/**
 * Drafts a quiz with Claude in two steps. The organizer describes the need,
 * with or without course material; Claude proposes a plan the organizer
 * edits freely; the quiz is then written from that plan and opens in the
 * editor for review. Only text leaves the browser.
 */
export function GenerateQuizForm({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const formId = useId();
  const [prompt, setPrompt] = useState("");
  const [pasted, setPasted] = useState("");
  const [material, setMaterial] = useState<Material>();
  const [count, setCount] = useState("");
  const [plan, setPlan] = useState<QuizPlan>();
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const tooLong = (chars: number) =>
    t(
      `Ce document est trop long pour être lu en entier (${chars.toLocaleString(locale)} caractères, ${QUIZ_GENERATE_MATERIAL_MAX.toLocaleString(locale)} au plus). Fournissez une version plus courte : un résumé du cours, ou seulement le chapitre utile. Une IA ou un outil de résumé peut vous aider à la préparer.`,
      `This document is too long to be read in full (${chars.toLocaleString(locale)} characters, ${QUIZ_GENERATE_MATERIAL_MAX.toLocaleString(locale)} at most). Provide a shorter version: a summary of the course, or only the chapter you need. An AI or a summarizing tool can help you prepare it.`,
    );

  const readFile = async (file: File | undefined) => {
    setProblem(undefined);
    setMaterial(undefined);
    if (!file) return;
    setReading(true);
    try {
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        const { pdfText } = await import("../quiz-generate/pdf-text.ts");
        const read = await pdfText(file);
        if (read.tooLong) setProblem(tooLong(read.text.length));
        else if (!read.text)
          setProblem(
            t(
              "Ce PDF ne contient pas de texte lisible, sans doute des pages scannées. Collez le texte du cours à la place.",
              "This PDF has no readable text, probably scanned pages. Paste the course text instead.",
            ),
          );
        else
          setMaterial({ name: file.name, text: read.text, pages: read.pages });
      } else {
        const text = (await file.text()).trim();
        if (text.length > QUIZ_GENERATE_MATERIAL_MAX)
          setProblem(tooLong(text.length));
        else setMaterial({ name: file.name, text });
      }
    } catch {
      setProblem(
        t(
          "Impossible de lire ce fichier. Essayez un PDF ou un fichier texte, ou collez le texte.",
          "This file could not be read. Try a PDF or a text file, or paste the text.",
        ),
      );
    } finally {
      setReading(false);
    }
  };

  const source: QuizGenerateRequest["material"] = material
    ? { name: material.name, text: material.text }
    : pasted.trim()
      ? { name: t("texte collé", "pasted text"), text: pasted.trim() }
      : undefined;
  const wanted = count.trim() ? Number(count) : undefined;
  const countValid =
    wanted === undefined ||
    (Number.isInteger(wanted) &&
      wanted >= QUIZ_GENERATE_COUNT_MIN &&
      wanted <= QUIZ_GENERATE_COUNT_MAX);
  const pastedTooLong = !material && pasted.length > QUIZ_GENERATE_MATERIAL_MAX;
  const needReady =
    Boolean(prompt.trim() || source) &&
    countValid &&
    !pastedTooLong &&
    !reading &&
    !busy;
  const planReady =
    Boolean(plan) &&
    plan!.items.length >= QUIZ_GENERATE_COUNT_MIN &&
    plan!.items.length <= QUIZ_GENERATE_COUNT_MAX &&
    !busy;

  const failure = (error: unknown) => {
    const code = error instanceof ApiError ? error.message : "";
    setProblem(
      code === "rate_limited"
        ? t(
            "Trop de demandes d’affilée. Patientez une minute avant de réessayer.",
            "Too many requests in a row. Wait a minute before trying again.",
          )
        : code === "generation_refused"
          ? t(
              "Claude a refusé de traiter cette demande. Reformulez-la ou changez de support.",
              "Claude declined this request. Rephrase it or use other material.",
            )
          : t(
              "La demande n’a pas abouti. Réessayez dans un instant.",
              "The request did not complete. Try again shortly.",
            ),
    );
  };

  const send = <T,>(request: QuizGenerateRequest) =>
    api<T>("/quiz/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  const base = () => ({
    prompt: prompt.trim(),
    locale: (locale === "en" ? "en" : "fr") as "fr" | "en",
    ...(source ? { material: source } : {}),
  });

  const proposePlan = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await send<{ plan: QuizPlan }>({
        step: "plan",
        ...base(),
        ...(wanted ? { count: wanted } : {}),
      });
      setPlan(result.plan);
    } catch (error) {
      failure(error);
    } finally {
      setBusy(false);
    }
  };

  const createQuiz = async () => {
    if (!plan) return;
    setBusy(true);
    setProblem(undefined);
    try {
      const { content } = await send<{ content: QuizContent }>({
        step: "quiz",
        ...base(),
        plan: {
          title: plan.title.trim(),
          items: plan.items.map((item) => item.trim()),
        },
      });
      const key = crypto.randomUUID();
      sessionStorage.setItem(STASH + key, JSON.stringify(content));
      onDone();
      navigate("/app/quiz/new?genere=" + key);
    } catch (error) {
      failure(error);
      setBusy(false);
    }
  };

  const setItem = (index: number, value: string) =>
    setPlan(
      (p) =>
        p && { ...p, items: p.items.map((x, i) => (i === index ? value : x)) },
    );

  return (
    <form
      className="org-generate"
      onSubmit={(event) => {
        event.preventDefault();
        if (plan) {
          if (planReady) void createQuiz();
        } else if (needReady) void proposePlan();
      }}
    >
      <button
        type="button"
        className="org-generate-back"
        onClick={plan ? () => setPlan(undefined) : onBack}
        disabled={busy}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {plan
          ? t("Revenir à la demande", "Back to the request")
          : t("Retour aux modèles", "Back to templates")}
      </button>
      <div>
        <p className="org-generate-step">
          {plan
            ? t("Étape 2 sur 2 · Le plan", "Step 2 of 2 · The plan")
            : t("Étape 1 sur 2 · Votre besoin", "Step 1 of 2 · Your need")}
        </p>
        <h3>{t("Générer un quiz avec l’IA", "Generate a quiz with AI")}</h3>
      </div>

      {!plan ? (
        <>
          <p className="org-generate-note">
            {t(
              "Une simple demande suffit. Vous pouvez aussi joindre un support de cours, avec ou sans explication. Un plan vous est proposé avant toute rédaction.",
              "A simple request is enough. You can also attach course material, with or without an explanation. A plan is proposed before anything is written.",
            )}
          </p>
          <div className="field">
            <label htmlFor={formId + "-prompt"}>
              {t("Votre demande", "Your request")}
            </label>
            <textarea
              id={formId + "-prompt"}
              value={prompt}
              maxLength={QUIZ_GENERATE_PROMPT_MAX}
              rows={3}
              placeholder={t(
                "Ex. : les gestes de premiers secours pour des agents d’accueil débutants",
                "E.g. first aid basics for new front desk staff",
              )}
              onChange={(event) => setPrompt(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={formId + "-file"}>
              {t(
                "Support de cours, facultatif (PDF ou texte)",
                "Course material, optional (PDF or text)",
              )}
            </label>
            <input
              id={formId + "-file"}
              type="file"
              accept="application/pdf,.pdf,text/plain,.txt,.md"
              onChange={(event) => void readFile(event.target.files?.[0])}
            />
            <p className="org-generate-hint" aria-live="polite">
              {reading
                ? t("Lecture du fichier…", "Reading the file…")
                : material
                  ? t(
                      `Seul le texte sera envoyé : ${material.text.length.toLocaleString(locale)} caractères${material.pages ? `, ${material.pages} pages` : ""}.`,
                      `Only the text will be sent: ${material.text.length.toLocaleString(locale)} characters${material.pages ? `, ${material.pages} pages` : ""}.`,
                    )
                  : t(
                      "Seul le texte du PDF est lu ; ses images et graphiques ne sont pas envoyés.",
                      "Only the PDF’s text is read; its images and charts are not sent.",
                    )}
            </p>
          </div>
          {!material && (
            <div className="field">
              <label htmlFor={formId + "-paste"}>
                {t(
                  "Ou collez le texte du cours, facultatif",
                  "Or paste the course text, optional",
                )}
              </label>
              <textarea
                id={formId + "-paste"}
                value={pasted}
                rows={3}
                onChange={(event) => setPasted(event.target.value)}
              />
              {pastedTooLong && (
                <p className="org-generate-problem">{tooLong(pasted.length)}</p>
              )}
            </div>
          )}
          <div className="field org-generate-count">
            <label htmlFor={formId + "-count"}>
              {t(
                "Nombre de questions, facultatif",
                "Number of questions, optional",
              )}
            </label>
            <input
              id={formId + "-count"}
              type="number"
              inputMode="numeric"
              min={QUIZ_GENERATE_COUNT_MIN}
              max={QUIZ_GENERATE_COUNT_MAX}
              value={count}
              placeholder={t("Au choix de l’IA", "Let the AI choose")}
              onChange={(event) => setCount(event.target.value)}
            />
            {!countValid && (
              <p className="org-generate-problem">
                {t(
                  `Entre ${QUIZ_GENERATE_COUNT_MIN} et ${QUIZ_GENERATE_COUNT_MAX} questions.`,
                  `Between ${QUIZ_GENERATE_COUNT_MIN} and ${QUIZ_GENERATE_COUNT_MAX} questions.`,
                )}
              </p>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="org-generate-note">
            {t(
              "Modifiez le titre et chaque ligne, retirez ou ajoutez des questions. Une ligne vide laisse l’IA choisir le sujet.",
              "Edit the title and each line, remove or add questions. An empty line lets the AI choose the topic.",
            )}
          </p>
          <div className="field">
            <label htmlFor={formId + "-title"}>{t("Titre", "Title")}</label>
            <input
              id={formId + "-title"}
              type="text"
              maxLength={200}
              value={plan.title}
              onChange={(event) =>
                setPlan((p) => p && { ...p, title: event.target.value })
              }
            />
          </div>
          <ol className="org-generate-plan">
            {plan.items.map((item, i) => (
              <li key={i} className="field">
                <input
                  type="text"
                  aria-label={t(`Question ${i + 1}`, `Question ${i + 1}`)}
                  maxLength={QUIZ_PLAN_ITEM_MAX}
                  value={item}
                  onChange={(event) => setItem(i, event.target.value)}
                />
                <button
                  type="button"
                  className="org-icon-button"
                  aria-label={t(
                    `Retirer la question ${i + 1}`,
                    `Remove question ${i + 1}`,
                  )}
                  disabled={plan.items.length <= QUIZ_GENERATE_COUNT_MIN}
                  onClick={() =>
                    setPlan(
                      (p) =>
                        p && { ...p, items: p.items.filter((_, j) => j !== i) },
                    )
                  }
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ol>
          <Button
            className="secondary org-generate-add"
            disabled={plan.items.length >= QUIZ_GENERATE_COUNT_MAX}
            onClick={() =>
              setPlan((p) => p && { ...p, items: [...p.items, ""] })
            }
          >
            <Plus size={16} aria-hidden="true" />
            {t(
              `Ajouter une question (${plan.items.length} sur ${QUIZ_GENERATE_COUNT_MAX} au plus)`,
              `Add a question (${plan.items.length} of ${QUIZ_GENERATE_COUNT_MAX} at most)`,
            )}
          </Button>
        </>
      )}

      {problem && (
        <p className="org-generate-problem" role="alert">
          {problem}
        </p>
      )}
      <footer className="org-dialog-actions">
        <Button
          className="secondary"
          onClick={plan ? () => setPlan(undefined) : onBack}
          disabled={busy}
        >
          {plan ? t("Retour", "Back") : t("Annuler", "Cancel")}
        </Button>
        <button
          type="submit"
          className="button"
          disabled={plan ? !planReady : !needReady}
        >
          {busy
            ? plan
              ? t("Rédaction du quiz…", "Writing the quiz…")
              : t("Préparation du plan…", "Preparing the plan…")
            : plan
              ? t(
                  `Créer le quiz (${plan.items.length} question${plan.items.length > 1 ? "s" : ""})`,
                  `Create the quiz (${plan.items.length} question${plan.items.length > 1 ? "s" : ""})`,
                )
              : t("Proposer un plan", "Propose a plan")}
        </button>
      </footer>
    </form>
  );
}
