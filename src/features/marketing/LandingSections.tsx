import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { routes } from "./site.ts";
import {
  AvatarPhone,
  ClassScene,
  ClassTile,
  EventTile,
  LobbyScreen,
  PlayPhone,
  PodiumScreen,
  ReviewScene,
  ReviewTile,
  TrainingTile,
} from "./Scenes.tsx";

function SectionHead({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mk-section-head">
      <h2 id={id} tabIndex={-1}>
        {title}
      </h2>
      <p>{children}</p>
    </div>
  );
}

/** Challenges and quizzes, side by side, right after the hero. */
export function FormatsSection() {
  const { t } = useLocale();
  return (
    <section
      className="mk-formats mk-band-soft mk-wrap"
      aria-labelledby="formats"
      data-reveal
    >
      <SectionHead
        id="formats"
        title={t("Deux façons de jouer.", "Two ways to play.")}
      >
        {t(
          "Les deux se lancent de la même façon. Elles diffèrent par ce que fait le groupe et par la façon dont les points sont gagnés.",
          "Both start the same way. They differ in what the group does and how points are earned.",
        )}
      </SectionHead>
      <div className="mk-format-cards">
        <article className="mk-format-card">
          <div className="mk-format-art">
            <ReviewScene />
          </div>
          <h3>{t("Des défis", "Challenges")}</h3>
          <p>
            {t(
              "Chaque équipe réalise un travail dans la salle et le rend depuis son téléphone. Vous le validez entièrement, en partie, ou demandez de le reprendre.",
              "Each team does a piece of work in the room and submits it from their phone. You accept it fully, in part, or ask for another attempt.",
            )}
          </p>
        </article>
        <article className="mk-format-card">
          <div className="mk-format-art">
            <ClassScene />
          </div>
          <h3>{t("Des quiz", "Quizzes")}</h3>
          <p>
            {t(
              "Les questions s’affichent sur l’écran de la salle et chacun répond depuis son téléphone. Les points suivent les bonnes réponses.",
              "Questions appear on the room’s screen and everyone answers from their phone. Points follow the right answers.",
            )}
          </p>
        </article>
      </div>
      <p className="mk-section-more">
        <Link to={routes.howItWorks}>
          {t("Voir le fonctionnement", "See how it works")}
          <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </p>
    </section>
  );
}

/** One game, from the projected lobby to the podium. */
export function JourneySection() {
  const { t } = useLocale();
  const steps: [string, string, string, ReactNode, boolean][] = [
    [
      t("Projeter", "Project"),
      t(
        "Le salon s’affiche sur l’écran de la salle avec son QR code et le code de la partie.",
        "The lobby appears on the room’s screen with its QR code and the game code.",
      ),
      t(
        "Écran de la salle : QR code, code de la partie et avatars des participants déjà arrivés.",
        "Room screen: QR code, game code and the avatars of participants already in.",
      ),
      <LobbyScreen />,
      false,
    ],
    [
      t("Rejoindre", "Join"),
      t(
        "Chacun scanne, choisit un pseudo et un avatar. Aucun compte à créer, rien à installer.",
        "Everyone scans, picks a display name and an avatar. No account, nothing to install.",
      ),
      t(
        "Téléphone d’un participant : choix de l’avatar, puis bouton Entrer.",
        "A participant’s phone: picking an avatar, then the Enter button.",
      ),
      <AvatarPhone />,
      true,
    ],
    [
      t("Jouer", "Play"),
      t(
        "Les questions passent à l’écran, les réponses et les rendus partent du téléphone.",
        "Questions show on screen, answers and submissions leave from the phone.",
      ),
      t(
        "Téléphone d’un participant : une question et quatre réponses, l’une choisie.",
        "A participant’s phone: a question and four answers, one of them picked.",
      ),
      <PlayPhone />,
      true,
    ],
    [
      t("Conclure", "Wrap up"),
      t(
        "Le podium final clôt la partie. Les résultats restent ensuite dans votre espace.",
        "The final podium closes the game. The results then stay in your space.",
      ),
      t(
        "Écran de la salle : podium des trois premiers avec leurs points.",
        "Room screen: podium of the top three with their points.",
      ),
      <PodiumScreen />,
      false,
    ],
  ];
  return (
    <section
      className="mk-journey mk-band-dark mk-wrap"
      aria-labelledby="journey"
      data-reveal
    >
      <SectionHead
        id="journey"
        title={t("Du QR code au podium.", "From QR code to podium.")}
      >
        {t(
          "Une partie réunit trois écrans : le vôtre pour la conduire, celui de la salle et le téléphone de chacun.",
          "A game brings three screens together: yours to run it, the room’s, and everyone’s phone.",
        )}
      </SectionHead>
      <ol className="mk-journey-steps">
        {steps.map(([title, text, label, screen, phone]) => (
          <li key={title}>
            <div
              className={"mk-journey-frame" + (phone ? " is-phone" : "")}
              role="img"
              aria-label={label}
            >
              {screen}
            </div>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where Joumble is used, each tile opening its use case. */
export function OccasionsSection() {
  const { t } = useLocale();
  const occasions: [string, string, string, ReactNode][] = [
    [
      "evenementiel",
      t("Un événement", "An event"),
      t(
        "Faire jouer jusqu’à 100 personnes en même temps.",
        "Bring up to 100 people into play at once.",
      ),
      <EventTile />,
    ],
    [
      "classe",
      t("Une classe", "A class"),
      t(
        "Voir en fin de séance ce qui est acquis.",
        "See at the end of a lesson what has been learned.",
      ),
      <ClassTile />,
    ],
    [
      "evaluation-ludique",
      t("Une évaluation par le jeu", "Assessment through play"),
      t(
        "Corriger un travail réel et en faire une partie.",
        "Review real work and turn it into a game.",
      ),
      <ReviewTile />,
    ],
    [
      "formation",
      t("Une formation", "A training session"),
      t(
        "Alterner mises en situation et vérification des acquis.",
        "Alternate role plays and knowledge checks.",
      ),
      <TrainingTile />,
    ],
  ];
  return (
    <section
      className="mk-occasions mk-band-soft mk-wrap"
      aria-labelledby="occasions"
      data-reveal
    >
      <SectionHead
        id="occasions"
        title={t("Pour chaque occasion.", "For every occasion.")}
      >
        {t(
          "Partout où un groupe partage une salle et doit s’impliquer.",
          "Wherever a group shares a room and needs to take part.",
        )}
      </SectionHead>
      <ul className="mk-occasion-grid">
        {occasions.map(([anchor, title, text, scene]) => (
          <li key={anchor}>
            <Link className="mk-occasion" to={`${routes.useCases}#${anchor}`}>
              <span className="mk-occasion-art" aria-hidden="true">
                {scene}
              </span>
              <span className="mk-occasion-title">{title}</span>
              <span className="mk-occasion-text">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
