import { Check } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { Avatar } from "../../ui/avatar/Avatar.tsx";
import type { AvatarColor, AvatarEmoji } from "../../../shared/avatar.ts";
import "./scenes.css";

/* Illustrations of the site, drawn with the product's own screens. */

export function EventScene() {
  const { t } = useLocale();
  const rows: [string, string, number][] = [
    ["Awa", "sun", 92],
    ["Malik", "sky", 78],
    ["Inès", "mint", 64],
    ["Théo", "rose", 51],
  ];
  return (
    <div
      className="mk-scene mk-scene-event"
      role="img"
      aria-label={t(
        "Écran de salle affichant le classement d’une partie, devant une assemblée nombreuse.",
        "A room screen showing a game’s leaderboard, in front of a large audience.",
      )}
    >
      <div className="mk-scene-screen">
        <p className="mk-scene-eyebrow">{t("Classement", "Leaderboard")}</p>
        <ol>
          {rows.map(([name, color, width], index) => (
            <li key={name}>
              <span className="mk-scene-rank">{index + 1}</span>
              <span className={"mk-scene-dot " + color} />
              <span className="mk-scene-name">{name}</span>
              <span className="mk-scene-bar">
                <span style={{ width: width + "%" }} />
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="mk-scene-crowd">
        {[
          "sun",
          "sky",
          "mint",
          "rose",
          "violet",
          "coral",
          "sky",
          "sun",
          "mint",
        ].map((color, index) => (
          <span key={index} className={"mk-scene-dot " + color} />
        ))}
        <span className="mk-scene-more">+86</span>
      </div>
    </div>
  );
}

export function ClassScene() {
  const { t } = useLocale();
  const answers: [string, number, boolean][] = [
    ["A", 12, false],
    ["B", 9, false],
    ["C", 71, true],
    ["D", 8, false],
  ];
  return (
    <div
      className="mk-scene mk-scene-class"
      role="img"
      aria-label={t(
        "Question de quiz projetée avec la répartition des réponses, et un téléphone où un élève choisit sa réponse.",
        "A projected quiz question with the spread of answers, and a phone where a student picks an answer.",
      )}
    >
      <div className="mk-scene-screen">
        <p className="mk-scene-eyebrow">
          {t("Question 3 sur 10", "Question 3 of 10")}
        </p>
        <p className="mk-scene-question">
          {t(
            "Combien de côtés a un hexagone ?",
            "How many sides does a hexagon have?",
          )}
        </p>
        <div className="mk-scene-answers">
          {answers.map(([letter, share, right]) => (
            <span key={letter} className={right ? "is-right" : undefined}>
              <span
                className="mk-scene-column"
                style={{ height: share + "%" }}
              />
              <span className="mk-scene-letter">{letter}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="mk-scene-phone">
        {["A", "B", "C", "D"].map((letter) => (
          <span
            key={letter}
            className={letter === "C" ? "is-chosen" : undefined}
          >
            {letter}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ReviewScene() {
  const { t } = useLocale();
  return (
    <div
      className="mk-scene mk-scene-review"
      role="img"
      aria-label={t(
        "Carte de validation d’un défi : le rendu d’une équipe, validé en partie avec 6 points sur 10 et un retour privé.",
        "A challenge review card: a team’s submission, accepted in part with 6 points out of 10 and private feedback.",
      )}
    >
      <div className="mk-scene-card">
        <p className="mk-scene-eyebrow">
          {t("Défi 2 · Notre devise", "Challenge 2 · Our motto")}
        </p>
        <p className="mk-scene-team">
          <span className="mk-scene-dot violet" />
          {t("Équipe Baobab", "Team Baobab")}
        </p>
        <div className="mk-scene-choices">
          <span>{t("Valider", "Accept")}</span>
          <span className="is-chosen">{t("En partie", "In part")}</span>
          <span>{t("À reprendre", "Redo")}</span>
        </div>
        <p className="mk-scene-points">
          <strong>6</strong> / 10 pts
        </p>
      </div>
      <p className="mk-scene-note">
        {t(
          "Bonne idée. Il manque la traduction demandée.",
          "Good idea. The requested translation is missing.",
        )}
      </p>
    </div>
  );
}

export function TrainingScene() {
  const { t } = useLocale();
  const teams: [string, string, string][] = [
    [t("Équipe Fromager", "Team Kapok"), "mint", t("Validé", "Accepted")],
    [t("Équipe Iroko", "Team Iroko"), "sun", t("En partie", "In part")],
    [t("Équipe Néré", "Team Nere"), "sky", t("À valider", "To review")],
  ];
  return (
    <div
      className="mk-scene mk-scene-training"
      role="img"
      aria-label={t(
        "Suivi d’un module de formation : trois équipes et l’état de leur rendu, après un quiz de vérification.",
        "A training module tracker: three teams and the state of their submission, after a check quiz.",
      )}
    >
      <div className="mk-scene-card">
        <p className="mk-scene-eyebrow">
          {t("Module 2 · Accueil client", "Module 2 · Customer care")}
        </p>
        <p className="mk-scene-team">{t("Mise en situation", "Role play")}</p>
        <ul className="mk-scene-teams">
          {teams.map(([name, color, state]) => (
            <li key={name}>
              <span className={"mk-scene-dot " + color} />
              <span className="mk-scene-name">{name}</span>
              <span className="mk-scene-state">{state}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mk-scene-note">
        {t(
          "Quiz de vérification : 17 bonnes réponses sur 20.",
          "Check quiz: 17 right answers out of 20.",
        )}
      </p>
    </div>
  );
}

/* The four screens of a game, from the projected lobby to the podium. */

type Seat = [string, AvatarEmoji, AvatarColor];
const seats: Seat[] = [
  ["Awa", "fox", "sun"],
  ["Malik", "owl", "sky"],
  ["Inès", "frog", "mint"],
  ["Théo", "whale", "violet"],
  ["Nadia", "panda", "rose"],
  ["Yann", "lion", "coral"],
];

/** A fixed QR-like pattern: three finder squares and scattered cells. */
function QrMark() {
  const cells = [
    [9, 1],
    [11, 2],
    [9, 4],
    [12, 5],
    [10, 7],
    [1, 9],
    [3, 10],
    [5, 9],
    [7, 11],
    [9, 9],
    [11, 10],
    [13, 9],
    [10, 12],
    [12, 13],
    [9, 14],
    [14, 11],
    [13, 14],
    [6, 13],
    [2, 12],
    [4, 14],
  ];
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <rect
        x={x}
        y={y}
        width="5"
        height="5"
        fill="none"
        stroke="currentColor"
      />
      <rect x={x + 1.5} y={y + 1.5} width="2" height="2" fill="currentColor" />
    </g>
  );
  return (
    <svg className="mk-scene-qr" viewBox="0 0 16 16" aria-hidden="true">
      {finder(0.5, 0.5)}
      {finder(10.5, 0.5)}
      {finder(0.5, 10.5)}
      {cells.map(([x, y]) => (
        <rect
          key={`${x}.${y}`}
          x={x}
          y={y}
          width="1"
          height="1"
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

export function LobbyScreen() {
  const { t } = useLocale();
  return (
    <div className="mk-journey-screen mk-journey-room">
      <div className="mk-journey-lobby">
        <span className="mk-journey-qr-tile">
          <QrMark />
        </span>
        <div>
          <p className="mk-journey-label">
            {t("Code de la partie", "Game code")}
          </p>
          <p className="mk-journey-code">482 917</p>
        </div>
      </div>
      <div className="mk-journey-seats">
        {seats.slice(0, 5).map(([name, emoji, color]) => (
          <Avatar key={name} avatar={{ emoji, color }} name={name} size="sm" />
        ))}
        <span className="mk-journey-count">{t("12 présents", "12 here")}</span>
      </div>
    </div>
  );
}

export function AvatarPhone() {
  const { t } = useLocale();
  const choices: [AvatarEmoji, AvatarColor][] = [
    ["fox", "sun"],
    ["panda", "rose"],
    ["owl", "sky"],
    ["frog", "mint"],
    ["lion", "coral"],
    ["whale", "violet"],
  ];
  return (
    <div className="mk-journey-phone">
      <p className="mk-journey-label">{t("Votre avatar", "Your avatar")}</p>
      <div className="mk-journey-preview">
        <Avatar
          avatar={{ emoji: "owl", color: "sky" }}
          name="Malik"
          size="md"
        />
        <span className="mk-journey-name">Malik</span>
      </div>
      <div className="mk-journey-grid">
        {choices.map(([emoji, color]) => (
          <span
            key={emoji}
            className={emoji === "owl" ? "is-chosen" : undefined}
          >
            <Avatar avatar={{ emoji, color }} name={emoji} size="sm" />
          </span>
        ))}
      </div>
      <span className="mk-journey-cta">{t("Entrer", "Enter")}</span>
    </div>
  );
}

export function PlayPhone() {
  const { t } = useLocale();
  return (
    <div className="mk-journey-phone">
      <p className="mk-journey-label">
        {t("Question 3 sur 10", "Question 3 of 10")}
      </p>
      <p className="mk-journey-question">
        {t(
          "Combien de côtés a un hexagone ?",
          "How many sides does a hexagon have?",
        )}
      </p>
      <div className="mk-journey-answers">
        {["5", "8", "6", "4"].map((answer) => (
          <span
            key={answer}
            className={answer === "6" ? "is-chosen" : undefined}
          >
            {answer}
          </span>
        ))}
      </div>
      <p className="mk-journey-wait">{t("Réponse envoyée", "Answer sent")}</p>
    </div>
  );
}

export function PodiumScreen() {
  const { t } = useLocale();
  const podium: [Seat, number, string][] = [
    [seats[1], 2, "78"],
    [seats[0], 1, "92"],
    [seats[2], 3, "64"],
  ];
  return (
    <div className="mk-journey-screen mk-journey-room">
      <p className="mk-journey-label">
        {t("Classement final", "Final leaderboard")}
      </p>
      <div className="mk-journey-podium">
        {podium.map(([[name, emoji, color], place, points]) => (
          <div key={name} className={"mk-journey-step place-" + place}>
            <Avatar avatar={{ emoji, color }} name={name} size="sm" />
            <span className="mk-journey-step-name">{name}</span>
            <span className="mk-journey-block">
              <strong>{place}</strong>
              <small>{points} pts</small>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Small drawings for the occasion tiles of the landing page, one idea each. */

export function EventTile() {
  const crowd: [AvatarEmoji, AvatarColor][] = [
    ["fox", "sun"],
    ["owl", "sky"],
    ["frog", "mint"],
    ["whale", "violet"],
    ["panda", "rose"],
    ["lion", "coral"],
    ["koala", "sky"],
    ["tiger", "sun"],
    ["turtle", "mint"],
    ["bear", "rose"],
  ];
  return (
    <span className="mk-tile mk-tile-event">
      <span className="mk-tile-screen">
        <span className="mk-tile-screen-bars">
          <span style={{ height: "62%" }} />
          <span style={{ height: "100%" }} />
          <span style={{ height: "44%" }} />
        </span>
      </span>
      <span className="mk-tile-crowd">
        {crowd.map(([emoji, color], index) => (
          <Avatar
            key={index}
            avatar={{ emoji, color }}
            name={emoji}
            size="sm"
          />
        ))}
        <span className="mk-tile-more">+86</span>
      </span>
    </span>
  );
}

export function ClassTile() {
  const { t } = useLocale();
  const rows: [string, number][] = [
    ["Q1", 92],
    ["Q2", 85],
    ["Q3", 41],
    ["Q4", 78],
  ];
  return (
    <span className="mk-tile mk-tile-card">
      <span className="mk-tile-label">
        {t("Réussite par question", "Success by question")}
      </span>
      {rows.map(([name, share]) => (
        <span
          key={name}
          className={"mk-tile-row" + (share < 50 ? " is-low" : "")}
        >
          <span className="mk-tile-row-name">{name}</span>
          <span className="mk-tile-meter">
            <span style={{ width: share + "%" }} />
          </span>
          <span className="mk-tile-row-value">{share} %</span>
        </span>
      ))}
    </span>
  );
}

export function ReviewTile() {
  const { t } = useLocale();
  const items: [AvatarEmoji, AvatarColor, string, string][] = [
    ["owl", "sky", t("Validé", "Accepted"), "accepted"],
    ["fox", "sun", t("En partie", "In part"), "partial"],
    ["frog", "mint", t("À reprendre", "Redo"), "retry"],
  ];
  return (
    <span className="mk-tile mk-tile-stack">
      {items.map(([emoji, color, state, tone]) => (
        <span key={tone} className="mk-tile-submission">
          <Avatar avatar={{ emoji, color }} name={emoji} size="sm" />
          <span className="mk-tile-lines">
            <span />
            <span />
          </span>
          <span className={"mk-tile-pill is-" + tone}>{state}</span>
        </span>
      ))}
    </span>
  );
}

export function TrainingTile() {
  const { t } = useLocale();
  const steps: [string, boolean][] = [
    [t("Mise en situation", "Role play"), true],
    [t("Quiz de vérification", "Check quiz"), true],
    [t("Bilan", "Review"), false],
  ];
  return (
    <span className="mk-tile mk-tile-card">
      <span className="mk-tile-label">{t("Module 2", "Module 2")}</span>
      <span className="mk-tile-timeline">
        {steps.map(([name, done]) => (
          <span
            key={name}
            className={"mk-tile-milestone" + (done ? " is-done" : "")}
          >
            <span className="mk-tile-mark">
              {done ? (
                <Check size={12} strokeWidth={2.5} aria-hidden="true" />
              ) : null}
            </span>
            {name}
          </span>
        ))}
      </span>
    </span>
  );
}
