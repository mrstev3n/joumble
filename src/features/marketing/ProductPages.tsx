import type { ReactNode } from "react";
import { Link } from "react-router";
import { useLocale } from "../../lib/i18n.tsx";
import { useSignedIn } from "../../lib/signed-in.ts";
import { InfoPage } from "./InfoPages.tsx";
import { FaqList } from "./Faq.tsx";
import { routes } from "./site.ts";
import {
  ClassScene,
  EventScene,
  ReviewScene,
  TrainingScene,
} from "./Scenes.tsx";
import "./product-pages.css";

/** The closing invitation of the product pages, adapted to who is reading. */
function NextStep() {
  const { t } = useLocale();
  const signedIn = useSignedIn();
  return (
    <section className="mk-next" aria-labelledby="next-step">
      <h2 id="next-step">
        {signedIn
          ? t("Préparer votre prochaine partie", "Prepare your next game")
          : t("Animer votre première partie", "Run your first game")}
      </h2>
      <p>
        {signedIn
          ? t(
              "Vos activités et les modèles vous attendent dans votre espace.",
              "Your activities and the templates are waiting in your space.",
            )
          : t(
              "L’accès organisateur est gratuit pendant cette phase d’ouverture restreinte.",
              "Organizer access is free during this limited opening.",
            )}
      </p>
      <div className="mk-next-actions">
        {signedIn ? (
          <Link className="mk-button" to="/app">
            {t("Ouvrir mon espace", "Open my space")}
          </Link>
        ) : (
          <Link className="mk-button" to="/login?mode=request">
            {t("Demander un compte", "Ask for an account")}
          </Link>
        )}
        <Link className="mk-next-link" to="/join">
          {t("Rejoindre une partie avec un code", "Join a game with a code")}
        </Link>
      </div>
    </section>
  );
}

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="mk-step">
      <span className="mk-step-number" aria-hidden="true">
        {number}
      </span>
      <div>
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  );
}

export function HowItWorks() {
  const { t } = useLocale();
  return (
    <InfoPage
      wide
      title={t("Fonctionnement", "How it works")}
      lead={t(
        "Une partie Joumble réunit trois écrans : votre espace pour la conduire, l’écran de la salle que tout le monde regarde, et le téléphone de chaque participant.",
        "A Joumble game brings three screens together: your space to run it, the room’s screen everyone watches, and each participant’s phone.",
      )}
    >
      <h2>{t("Le déroulé d’une partie", "How a game unfolds")}</h2>
      <ol className="mk-steps">
        <Step number={1} title={t("Préparer", "Prepare")}>
          <p>
            {t(
              "Depuis votre espace, vous créez une activité de défis ou un quiz, ou vous partez d’un modèle que vous adaptez. Vous fixez les points, la durée et le nombre de places, jusqu’à 100 participants.",
              "In your space, you create a challenge activity or a quiz, or start from a template you adapt. You set the points, the duration and the number of seats, up to 100 participants.",
            )}
          </p>
        </Step>
        <Step
          number={2}
          title={t(
            "Projeter et faire rejoindre",
            "Project and let people join",
          )}
        >
          <p>
            {t(
              "Vous ouvrez le salon et projetez la partie. Les participants scannent le QR code ou saisissent le code affiché, choisissent un pseudo et un avatar, et rejoignent sans créer de compte ni rien installer.",
              "You open the lobby and project the game. Participants scan the QR code or type the code on screen, pick a display name and an avatar, and join without an account or any install.",
            )}
          </p>
        </Step>
        <Step number={3} title={t("Jouer", "Play")}>
          <p>
            {t(
              "Dans un défi, chacun réalise un travail dans la salle et le rend depuis son téléphone. Vous le validez entièrement, en partie, ou demandez de le reprendre. Dans un quiz, les questions s’affichent sur l’écran de la salle et chacun répond depuis son téléphone.",
              "In a challenge, everyone does a piece of work in the room and submits it from their phone. You accept it fully, in part, or ask for another attempt. In a quiz, questions appear on the room’s screen and everyone answers from their phone.",
            )}
          </p>
        </Step>
        <Step number={4} title={t("Conclure", "Wrap up")}>
          <p>
            {t(
              "Le classement final s’affiche sur l’écran de la salle avec son podium. Vous retrouvez ensuite la partie et ses résultats dans votre espace.",
              "The final leaderboard appears on the room’s screen with its podium. You then find the game and its results in your space.",
            )}
          </p>
        </Step>
      </ol>

      <h2>{t("Défis ou quiz", "Challenges or quizzes")}</h2>
      <p>
        {t(
          "Les deux formats se lancent de la même façon. Ils diffèrent par ce que font les participants et par la façon dont les points sont attribués.",
          "Both formats start the same way. They differ in what participants do and how points are awarded.",
        )}
      </p>
      <div className="mk-compare-wrap">
        <table className="mk-compare">
          <thead>
            <tr>
              <th scope="col">
                <span className="mk-sr-only">{t("Critère", "Criterion")}</span>
              </th>
              <th scope="col">{t("Défis", "Challenges")}</th>
              <th scope="col">{t("Quiz", "Quizzes")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t("Les participants", "Participants")}</th>
              <td>
                {t(
                  "réalisent un travail dans la salle",
                  "do a piece of work in the room",
                )}
              </td>
              <td>
                {t(
                  "répondent à des questions projetées",
                  "answer projected questions",
                )}
              </td>
            </tr>
            <tr>
              <th scope="row">{t("Les points", "Points")}</th>
              <td>{t("suivent votre validation", "follow your review")}</td>
              <td>
                {t("suivent les bonnes réponses", "follow the right answers")}
              </td>
            </tr>
            <tr>
              <th scope="row">{t("Votre rôle", "Your role")}</th>
              <td>
                {t("vous vérifiez chaque rendu", "you review each submission")}
              </td>
              <td>
                {t(
                  "vous menez le rythme des questions",
                  "you set the pace of the questions",
                )}
              </td>
            </tr>
            <tr>
              <th scope="row">{t("Le retour", "Feedback")}</th>
              <td>
                {t(
                  "privé, pour chaque participant",
                  "private, for each participant",
                )}
              </td>
              <td>
                {t(
                  "la bonne réponse, montrée à tous",
                  "the right answer, shown to all",
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>{t("Ce qu’il faut dans la salle", "What you need in the room")}</h2>
      <p>
        {t(
          "Un écran ou un vidéoprojecteur relié à un ordinateur, une connexion internet, et un téléphone par participant. Le son de l’écran de la salle reste coupé tant que vous ne l’activez pas.",
          "A screen or projector connected to a computer, an internet connection, and one phone per participant. The room screen’s sound stays off until you turn it on.",
        )}
      </p>
      <p>
        {t("D’autres réponses dans les ", "More answers in the ")}
        <Link to={routes.questions}>
          {t("questions fréquentes", "frequently asked questions")}
        </Link>
        .
      </p>
      <NextStep />
    </InfoPage>
  );
}

function UseCase({
  id,
  title,
  scene,
  children,
}: {
  id: string;
  title: string;
  scene: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mk-case" aria-labelledby={id}>
      <div className="mk-case-art">{scene}</div>
      <div className="mk-case-text">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

export function UseCases() {
  const { t } = useLocale();
  return (
    <InfoPage
      wide
      title={t("Cas d’utilisation", "Use cases")}
      lead={t(
        "Joumble sert partout où un groupe est réuni dans une même salle et doit s’impliquer : un événement, une classe, une formation.",
        "Joumble works wherever a group shares a room and needs to take part: an event, a class, a training session.",
      )}
    >
      <UseCase
        id="evenementiel"
        title={t("Animer un événement", "Running an event")}
        scene={<EventScene />}
      >
        <p>
          {t(
            "Séminaire, conférence, journée d’équipe : un quiz ou des défis brisent la glace et gardent la salle attentive. Jusqu’à 100 personnes rejoignent en quelques secondes avec le QR code, sans compte à créer.",
            "Seminar, conference, team day: a quiz or challenges break the ice and keep the room focused. Up to 100 people join in seconds with the QR code, with no account to create.",
          )}
        </p>
        <p>
          {t(
            "Le classement projeté donne un rendez-vous commun à toute la salle, et le podium final conclut la séquence.",
            "The projected leaderboard gives the whole room a shared focus, and the final podium closes the sequence.",
          )}
        </p>
      </UseCase>
      <UseCase
        id="classe"
        title={t("Évaluer en classe", "Assessing in class")}
        scene={<ClassScene />}
      >
        <p>
          {t(
            "Un quiz en fin de séance montre ce qui est acquis. Chaque élève répond depuis son téléphone avec un pseudo, et la répartition des réponses apparaît à l’écran après chaque question.",
            "A quiz at the end of a lesson shows what has been learned. Each student answers from their phone under a display name, and the spread of answers appears on screen after each question.",
          )}
        </p>
        <p>
          {t(
            "Vous voyez aussitôt la question qui a posé problème et pouvez y revenir avec la classe. Les résultats restent ensuite disponibles dans votre espace.",
            "You see straight away which question caused trouble and can go back over it with the class. The results then stay available in your space.",
          )}
        </p>
      </UseCase>
      <UseCase
        id="evaluation-ludique"
        title={t("Évaluer par le jeu", "Assessing through play")}
        scene={<ReviewScene />}
      >
        <p>
          {t(
            "En formation ou en atelier, les défis transforment un exercice en partie : les équipes réalisent un travail réel, vous le corrigez et les points suivent votre décision.",
            "In training or workshops, challenges turn an exercise into a game: teams do real work, you review it and the points follow your decision.",
          )}
        </p>
        <p>
          {t(
            "Vous pouvez valider en partie ou demander de reprendre un rendu. Le retour reste privé à chaque équipe ; seul le classement est partagé avec le groupe.",
            "You can accept a submission in part or ask for another attempt. Feedback stays private to each team; only the leaderboard is shared with the group.",
          )}
        </p>
      </UseCase>
      <UseCase
        id="formation"
        title={t("Former une équipe", "Training a team")}
        scene={<TrainingScene />}
      >
        <p>
          {t(
            "Dans une formation en entreprise, un module alterne mises en situation et vérification des acquis. Les équipes rendent leur exercice en défi, puis un quiz court confirme ce qui a été retenu.",
            "In workplace training, a module alternates role plays and knowledge checks. Teams submit their exercise as a challenge, then a short quiz confirms what was retained.",
          )}
        </p>
        <p>
          {t(
            "Vous suivez l’état de chaque rendu pendant la séance, et les résultats de la partie restent dans votre espace pour le bilan.",
            "You follow the state of each submission during the session, and the game’s results stay in your space for the review.",
          )}
        </p>
      </UseCase>
      <NextStep />
    </InfoPage>
  );
}

export function Questions() {
  const { t } = useLocale();
  return (
    <InfoPage
      title={t("Questions fréquentes", "Frequently asked questions")}
      lead={
        <>
          {t(
            "Ce que demandent le plus souvent les organisateurs et les participants. Une autre question ? ",
            "What organizers and participants ask most often. Another question? ",
          )}
          <Link to={routes.contact}>{t("Écrivez-nous", "Write to us")}</Link>.
        </>
      }
    >
      <div className="mk-faq mk-faq-page">
        <FaqList />
      </div>
    </InfoPage>
  );
}
