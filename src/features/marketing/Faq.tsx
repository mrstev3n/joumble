import { useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { Minus, Plus } from "lucide-react";
import { useLocale } from "../../lib/i18n.tsx";
import { foldSound } from "../../lib/sound.ts";
import { routes } from "./site.ts";

/** The questions organizers and participants ask, with their answers. */
export function useFaqQuestions(): [string, ReactNode][] {
  const { t } = useLocale();
  return [
    [
      t(
        "Faut-il un compte pour participer ?",
        "Do participants need an account?",
      ),
      t(
        "Non. Le code de la partie et un pseudo suffisent. Rien à installer : le navigateur du téléphone fait l’affaire.",
        "No. The game code and a display name are enough. Nothing to install: the phone’s browser does the job.",
      ),
    ],
    [
      t("Qui peut lancer une partie ?", "Who can run a game?"),
      <>
        {t(
          "Les organisateurs dont le compte a été accepté. L’accès est restreint pour le moment ; vous pouvez ",
          "Organizers whose account has been accepted. Access is limited for now; you can ",
        )}
        <Link to="/login?mode=request">
          {t("demander un compte", "ask for an account")}
        </Link>
        .
      </>,
    ],
    [
      t(
        "Quelle différence entre un défi et un quiz ?",
        "What is the difference between a challenge and a quiz?",
      ),
      t(
        "Un défi se réalise dans la salle : vous vérifiez le travail rendu et attribuez les points. Un quiz enchaîne des questions projetées, chacun répond depuis son téléphone et le classement suit les réponses.",
        "A challenge happens in the room: you review the work and award the points. A quiz runs through projected questions, everyone answers from their phone and the leaderboard follows the answers.",
      ),
    ],
    [
      t("Où réalise-t-on les défis ?", "Where do challenges happen?"),
      t(
        "Dans la salle, sur papier ou dans vos outils habituels. Joumble sert à suivre les rendus, à valider et à afficher le classement.",
        "In the room, on paper or in your usual tools. Joumble tracks submissions, reviews and the leaderboard.",
      ),
    ],
    [
      t(
        "Combien de participants par partie ?",
        "How many participants per game?",
      ),
      t(
        "Jusqu’à 100. Chaque participant rejoint avec son propre téléphone.",
        "Up to 100. Each participant joins from their own phone.",
      ),
    ],
    [
      t("Que faut-il prévoir dans la salle ?", "What do I need in the room?"),
      t(
        "Un écran ou un vidéoprojecteur pour afficher la partie, une connexion internet, et un téléphone par participant.",
        "A screen or projector to show the game, an internet connection, and one phone per participant.",
      ),
    ],
    [
      t(
        "Les participants voient-ils les corrections des autres ?",
        "Can participants see each other’s reviews?",
      ),
      t(
        "Non. Le classement est partagé avec le groupe, mais chaque retour de correction reste privé.",
        "No. The leaderboard is shared with the group, but each review stays private.",
      ),
    ],
    [
      t("Joumble est-il payant ?", "Does Joumble cost anything?"),
      t(
        "Non, l’accès est gratuit pendant cette phase d’ouverture restreinte.",
        "No, access is free during this limited opening.",
      ),
    ],
    [
      t(
        "Que deviennent les réponses des participants ?",
        "What happens to participants’ answers?",
      ),
      <>
        {t(
          "Elles restent attachées à la partie jusqu’à ce que l’organisateur la supprime. Le détail figure dans la ",
          "They stay with the game until the organizer deletes it. The details are in the ",
        )}
        <Link to={routes.privacy}>
          {t("politique de confidentialité", "privacy policy")}
        </Link>
        .
      </>,
    ],
  ];
}

/**
 * One answer open at a time: the shared name closes the previous one, as a
 * native exclusive accordion. Opening sounds, closing sounds, and opening a
 * question that closes another sounds only once.
 */
export function FaqList({ limit }: { limit?: number }) {
  const questions = useFaqQuestions();
  const opened = useRef(0);
  return (
    <div className="mk-faq-list">
      {questions.slice(0, limit).map(([question, answer]) => (
        <details
          key={question}
          {...{ name: "faq" }}
          onToggle={(event) => {
            if (event.currentTarget.open) {
              opened.current = performance.now();
              foldSound(true);
            } else
              // The close that comes with another question's opening stays silent.
              setTimeout(() => {
                if (performance.now() - opened.current > 120) foldSound(false);
              }, 40);
          }}
        >
          <summary>
            <span>{question}</span>
            <span className="mk-faq-icon" aria-hidden="true">
              <Plus className="mk-faq-plus" size={18} strokeWidth={1.75} />
              <Minus className="mk-faq-minus" size={18} strokeWidth={1.75} />
            </span>
          </summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  );
}
