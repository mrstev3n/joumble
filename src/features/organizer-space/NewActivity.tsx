import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, X } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { useFoldSound } from "../../lib/sound.ts";
import {
  pictureCoverSvg,
  templates,
  type ActivityTemplate,
} from "./templates.ts";
import { grounds, TemplateArt } from "./TemplateArt.tsx";
import { liveEditorUrl, liveFormatsOffered } from "./data.ts";
import { appConfig } from "../../lib/client.ts";
import { GenerateQuizForm } from "./GenerateQuiz.tsx";

type Filter = "all" | "quiz" | "challenge" | "images";

export const templateUrl = (tpl: ActivityTemplate) =>
  (tpl.kind === "quiz" ? "/app/quiz/new" : "/app/new") + "?modele=" + tpl.id;
export const templateIsVisual = (tpl: ActivityTemplate) =>
  tpl.kind === "quiz" ? tpl.media === "images" : tpl.media === "photo";

/** First picture of an image quiz, otherwise the drawing of its subject. */
export function TemplateCover({ tpl }: { tpl: ActivityTemplate }) {
  const picture =
    tpl.kind === "quiz"
      ? tpl.questions.find((q) => q.picture)?.picture
      : undefined;
  if (picture)
    return (
      <span
        className="org-template-flag"
        dangerouslySetInnerHTML={{
          __html: pictureCoverSvg(picture, grounds[tpl.theme]),
        }}
      />
    );
  return <TemplateArt motif={tpl.motif} theme={tpl.theme} />;
}

/**
 * The « Créer » window: a blank quiz, blank challenges, then the ready-made
 * templates, which create the organizer's own copy.
 */
export function NewActivityDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [generating, setGenerating] = useState(false);
  useFoldSound(open);
  useEffect(() => {
    if (!open) setGenerating(false);
  }, [open]);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  const shown = templates.filter(
    (tpl) =>
      filter === "all" ||
      tpl.kind === filter ||
      (filter === "images" && templateIsVisual(tpl)),
  );
  const blank = (kind: "quiz" | "challenge") =>
    filter === "all" || filter === kind;
  const live = filter === "all" && liveFormatsOffered();
  const generation = blank("quiz") && Boolean(appConfig()?.quizGeneration);
  return (
    <dialog
      ref={dialog}
      className="org-dialog org-create"
      aria-labelledby="new-activity-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="org-dialog-body">
        <header className="org-dialog-head">
          <div>
            <h2 id="new-activity-title">
              {t("Créer une activité", "Create an activity")}
            </h2>
            <p>
              {t(
                "Partez d’une page vierge ou d’un modèle que vous adapterez. Votre saisie est enregistrée en brouillon au fil de l’eau.",
                "Start from a blank page or from a template you adapt. What you type is saved as a draft as you go.",
              )}
            </p>
          </div>
          <button
            type="button"
            className="org-icon-button"
            aria-label={t("Fermer", "Close")}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        {generating ? (
          <GenerateQuizForm
            onBack={() => setGenerating(false)}
            onDone={onClose}
          />
        ) : (
          <>
            <div
              className="org-tabs"
              role="group"
              aria-label={t("Filtrer", "Filter")}
            >
              {(
                [
                  ["all", t("Tout", "All")],
                  ["quiz", t("Quiz", "Quiz")],
                  ["challenge", t("Défis", "Challenges")],
                  ["images", t("Avec images", "With images")],
                ] as [Filter, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="org-create-grid">
              {blank("quiz") && (
                <li>
                  <Link
                    className="org-create-tile blank"
                    to="/app/quiz/new"
                    onClick={onClose}
                  >
                    <span className="org-create-cover" aria-hidden="true">
                      <QuizArt />
                    </span>
                    <span className="org-create-name">
                      {t("Quiz vierge", "Blank quiz")}
                    </span>
                    <span className="org-create-meta">
                      {t(
                        "Une question à la fois sur l’écran projeté, tout le monde répond en même temps.",
                        "One question at a time on the projected screen, everyone answers at once.",
                      )}
                    </span>
                    <span className="org-create-go">
                      {t("Créer un quiz", "Create a quiz")}
                      <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              )}
              {generation && (
                <li>
                  <button
                    type="button"
                    className="org-create-tile blank org-create-generate"
                    onClick={() => setGenerating(true)}
                  >
                    <span className="org-create-cover" aria-hidden="true">
                      <QuizArt />
                    </span>
                    <span className="org-create-name">
                      {t("Quiz généré par l’IA", "AI-generated quiz")}
                    </span>
                    <span className="org-create-meta">
                      {t(
                        "À partir d’une description ou d’un support de cours ; vous relisez le brouillon avant de lancer.",
                        "From a description or course material; you review the draft before launching.",
                      )}
                    </span>
                    <span className="org-create-go">
                      {t("Générer un quiz", "Generate a quiz")}
                      <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </button>
                </li>
              )}
              {blank("challenge") && (
                <li>
                  <Link
                    className="org-create-tile blank"
                    to="/app/new"
                    onClick={onClose}
                  >
                    <span className="org-create-cover" aria-hidden="true">
                      <ChallengeArt />
                    </span>
                    <span className="org-create-name">
                      {t("Défis vierges", "Blank challenges")}
                    </span>
                    <span className="org-create-meta">
                      {t(
                        "Des défis à réaliser en équipe ; vous validez chaque envoi et attribuez les points.",
                        "Challenges for teams to complete; you review each submission and award the points.",
                      )}
                    </span>
                    <span className="org-create-go">
                      {t("Créer des défis", "Create challenges")}
                      <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              )}
              {live && (
                <li>
                  <Link
                    className="org-create-tile blank"
                    to={liveEditorUrl("wordcloud")}
                    onClick={onClose}
                  >
                    <span className="org-create-cover" aria-hidden="true">
                      <WordCloudArt />
                    </span>
                    <span className="org-create-name">
                      {t("Nuage de mots", "Word cloud")}
                    </span>
                    <span className="org-create-meta">
                      {t(
                        "Une question à la salle ; chacun envoie quelques mots et le nuage grandit sur l’écran projeté.",
                        "One question to the room; everyone sends a few words and the cloud grows on the projected screen.",
                      )}
                    </span>
                    <span className="org-create-go">
                      {t("Créer un nuage", "Create a cloud")}
                      <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              )}
              {live && (
                <li>
                  <Link
                    className="org-create-tile blank"
                    to={liveEditorUrl("poll")}
                    onClick={onClose}
                  >
                    <span className="org-create-cover" aria-hidden="true">
                      <PollArt />
                    </span>
                    <span className="org-create-name">
                      {t("Sondage", "Poll")}
                    </span>
                    <span className="org-create-meta">
                      {t(
                        "Une question et quelques réponses ; la salle vote depuis les téléphones et voit la répartition.",
                        "One question and a few answers; the room votes from their phones and sees the split.",
                      )}
                    </span>
                    <span className="org-create-go">
                      {t("Créer un sondage", "Create a poll")}
                      <ArrowRight size={17} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              )}
              {shown.map((tpl) => (
                <li key={tpl.id}>
                  <Link
                    className="org-create-tile"
                    to={templateUrl(tpl)}
                    onClick={onClose}
                  >
                    <span className="org-create-cover" aria-hidden="true">
                      <TemplateCover tpl={tpl} />
                    </span>
                    <span className="org-create-name">{tpl.title[locale]}</span>
                    <span className="org-create-meta">
                      {tpl.kind === "quiz"
                        ? t(
                            `Quiz · ${tpl.questions.length} questions`,
                            `Quiz · ${tpl.questions.length} questions`,
                          )
                        : t(
                            `Défis · ${tpl.tasks.length} défis · ${tpl.durationMinutes} min`,
                            `Challenges · ${tpl.tasks.length} challenges · ${tpl.durationMinutes} min`,
                          )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <footer className="org-create-foot">
          <p>
            {t(
              "Un modèle crée votre propre copie ; l’original ne change pas.",
              "A template creates your own copy; the original stays as it is.",
            )}
          </p>
          <Link
            className="button secondary"
            to="/app/modeles"
            onClick={onClose}
          >
            {t("Voir les modèles en détail", "See the templates in detail")}
          </Link>
        </footer>
      </div>
    </dialog>
  );
}

/** A phone sending a photo proof, and the review mark. Flat colours only. */
export function ChallengeArt() {
  return (
    <svg className="org-format-art" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" rx="6" fill="#fff0f4" />
      <rect
        x="40"
        y="34"
        width="150"
        height="104"
        rx="6"
        fill="#ffffff"
        stroke="#242725"
        strokeWidth="2"
      />
      <rect x="52" y="46" width="126" height="62" rx="3" fill="#ffbc84" />
      <circle cx="80" cy="66" r="9" fill="#ffffff" />
      <path d="M52 108 L96 74 L124 96 L144 82 L178 108 Z" fill="#ce1757" />
      <rect x="52" y="116" width="80" height="8" rx="4" fill="#e5e7eb" />
      <rect x="206" y="22" width="76" height="136" rx="12" fill="#242725" />
      <rect x="213" y="34" width="62" height="104" rx="4" fill="#ffffff" />
      <rect x="220" y="44" width="48" height="32" rx="3" fill="#8ae6da" />
      <rect x="220" y="84" width="48" height="6" rx="3" fill="#e5e7eb" />
      <rect x="220" y="96" width="34" height="6" rx="3" fill="#e5e7eb" />
      <rect x="220" y="114" width="48" height="16" rx="3" fill="#ce1757" />
      <circle cx="190" cy="138" r="20" fill="#206a42" />
      <path
        d="M180 138 L188 146 L201 131"
        fill="none"
        stroke="#ffffff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A projected question with the six answer colours of the quiz. */
export function QuizArt() {
  return (
    <svg className="org-format-art" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" rx="6" fill="#e5eaff" />
      <rect x="34" y="20" width="252" height="140" rx="6" fill="#13172c" />
      <rect x="54" y="36" width="150" height="10" rx="5" fill="#f7f7ff" />
      <rect x="54" y="52" width="100" height="10" rx="5" fill="#c0c9e2" />
      <circle
        cx="258"
        cy="46"
        r="14"
        fill="none"
        stroke="#dbf780"
        strokeWidth="4"
      />
      <rect x="54" y="78" width="102" height="30" rx="4" fill="#dbf780" />
      <rect x="164" y="78" width="102" height="30" rx="4" fill="#c1b3ff" />
      <rect x="54" y="116" width="102" height="30" rx="4" fill="#ffbc84" />
      <rect x="164" y="116" width="102" height="30" rx="4" fill="#8ae6da" />
      <circle cx="70" cy="93" r="6" fill="#172124" />
      <rect x="178" y="87" width="12" height="12" rx="3" fill="#172124" />
      <path d="M70 124 L77 131 L70 138 L63 131 Z" fill="#172124" />
      <path
        d="M184 125 L190 128 L190 135 L184 138 L178 135 L178 128 Z"
        fill="#172124"
      />
    </svg>
  );
}

/** Words of different sizes on the projected screen. Flat colours only. */
export function WordCloudArt() {
  return (
    <svg className="org-format-art" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" rx="6" fill="#e3f8f5" />
      <rect x="34" y="20" width="252" height="140" rx="6" fill="#13172c" />
      <rect x="54" y="34" width="132" height="8" rx="4" fill="#c0c9e2" />
      <rect x="112" y="74" width="96" height="22" rx="11" fill="#8ae6da" />
      <rect x="66" y="80" width="38" height="12" rx="6" fill="#ffbc84" />
      <rect x="216" y="80" width="44" height="12" rx="6" fill="#c1b3ff" />
      <rect x="92" y="104" width="54" height="14" rx="7" fill="#dbf780" />
      <rect x="154" y="104" width="70" height="14" rx="7" fill="#f7f7ff" />
      <rect x="128" y="56" width="40" height="10" rx="5" fill="#ffabc6" />
      <rect x="176" y="56" width="30" height="10" rx="5" fill="#c0c9e2" />
      <rect x="118" y="126" width="30" height="10" rx="5" fill="#8ae6da" />
      <rect x="156" y="126" width="44" height="10" rx="5" fill="#ffbc84" />
    </svg>
  );
}

/** Answers with their bars of votes. Flat colours only. */
export function PollArt() {
  return (
    <svg className="org-format-art" viewBox="0 0 320 180" aria-hidden="true">
      <rect width="320" height="180" rx="6" fill="#fff1e5" />
      <rect x="34" y="20" width="252" height="140" rx="6" fill="#13172c" />
      <rect x="54" y="36" width="150" height="10" rx="5" fill="#f7f7ff" />
      <rect x="54" y="62" width="168" height="18" rx="4" fill="#dbf780" />
      <rect x="54" y="88" width="110" height="18" rx="4" fill="#c1b3ff" />
      <rect x="54" y="114" width="64" height="18" rx="4" fill="#ffbc84" />
      <rect x="232" y="66" width="30" height="10" rx="5" fill="#c0c9e2" />
      <rect x="174" y="92" width="30" height="10" rx="5" fill="#c0c9e2" />
      <rect x="128" y="118" width="30" height="10" rx="5" fill="#c0c9e2" />
    </svg>
  );
}
