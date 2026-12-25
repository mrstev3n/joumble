import type { GuideDefinition, GuideId } from "./guides.ts";

/**
 * Texts of the first-use guides. Each step names the visible label of what it
 * points at, so that a step still reads well when its element is folded away.
 */
export const guideList: GuideDefinition[] = [
  {
    id: "organizer-space",
    audience: "organizer",
    name: { fr: "Votre espace", en: "Your space" },
    where: {
      fr: "Sur la vue d’ensemble de l’espace organisateur",
      en: "On the overview of the organizer space",
    },
    relaunchTo: "/app",
    steps: [
      {
        target: "new-activity",
        title: {
          fr: "Tout part d’une activité",
          en: "Everything starts with an activity",
        },
        text: {
          fr: "« Nouvelle activité » crée un quiz ou une série de défis, vide ou à partir d’un modèle. Une activité se rejoue autant de fois que vous voulez.",
          en: "“New activity” creates a quiz or a set of challenges, blank or from a template. An activity can be played as many times as you like.",
        },
      },
      {
        target: "nav-games",
        title: { fr: "Une partie par séance", en: "One game per session" },
        text: {
          fr: "Chaque fois que vous jouez une activité avec un groupe, Joumble ouvre une partie avec son propre code. Retrouvez-les toutes dans « Parties ».",
          en: "Each time you play an activity with a group, Joumble opens a game with its own code. Find them all under “Games”.",
        },
      },
      {
        target: "nav-help",
        title: { fr: "L’aide reste à portée", en: "Help stays at hand" },
        text: {
          fr: "« Aide » ouvre le centre d’aide. Dans les éditeurs et la console, le petit point d’interrogation explique le réglage qu’il accompagne sans quitter la page.",
          en: "“Help” opens the help center. In the editors and the console, the small question mark explains the setting next to it without leaving the page.",
        },
      },
    ],
  },
  {
    id: "quiz-editor",
    audience: "organizer",
    name: { fr: "Éditeur de quiz", en: "Quiz editor" },
    where: {
      fr: "À l’ouverture de l’éditeur de quiz",
      en: "When the quiz editor opens",
    },
    steps: [
      {
        target: "editor-stage",
        title: {
          fr: "La question telle que la salle la verra",
          en: "The question as the room will see it",
        },
        text: {
          fr: "Au centre, choisissez la forme de la question, puis écrivez l’énoncé et les réponses tels que la salle les verra. Cochez la ou les bonnes réponses, puis « Enregistrer » ou Ctrl+S quand vous voulez garder votre travail.",
          en: "In the middle, choose the question format, then write the question and its answers as the room will see them. Tick the correct answer or answers, then “Save” or Ctrl+S when you want to keep your work.",
        },
      },
      {
        target: "editor-panel",
        title: {
          fr: "Les réglages de la question",
          en: "The question settings",
        },
        text: {
          fr: "À droite, ou par le bouton du bas sur un petit écran : l’image et son affichage, un temps de réponse propre à la question et l’explication de la correction, question par question.",
          en: "On the right, or from the bottom button on a small screen: the image and how it shows, an answer time for this question and the explanation at the reveal, question by question.",
        },
      },
      {
        target: "editor-list",
        title: { fr: "Toutes les questions", en: "All the questions" },
        text: {
          fr: "À gauche, ou en haut sur un petit écran, la liste montre l’ordre de passage et signale ce qui manque avant de jouer. Faites glisser une question, ou utilisez Alt et les flèches, pour la déplacer.",
          en: "On the left, or at the top on a small screen, the list shows the running order and flags what is missing before playing. Drag a question, or use Alt and the arrow keys, to move it.",
        },
      },
      {
        target: "editor-settings",
        title: {
          fr: "Les règles du quiz entier",
          en: "Rules for the whole quiz",
        },
        text: {
          fr: "« Réglages » regroupe ce qui vaut pour tout le quiz : le rythme de la partie, les jokers et les règles du classement.",
          en: "“Settings” holds what applies to the whole quiz: game pace, jokers and ranking rules.",
        },
      },
      {
        target: "editor-primary",
        title: { fr: "Quand le quiz est prêt", en: "When the quiz is ready" },
        text: {
          fr: "« Préparer une partie » crée une partie à partir de ce quiz. Vous y ouvrirez ensuite le salon, puis la projection depuis la console.",
          en: "“Prepare a game” creates a game from this quiz. There you then open the lobby, and the projection from the console.",
        },
      },
    ],
  },
  {
    id: "challenge-editor",
    audience: "organizer",
    name: { fr: "Éditeur de défis", en: "Challenge editor" },
    where: {
      fr: "À l’ouverture de l’éditeur de défis",
      en: "When the challenge editor opens",
    },
    steps: [
      {
        target: "editor-stage",
        title: {
          fr: "Le défi tel que le participant le lira",
          en: "The challenge as the participant will read it",
        },
        text: {
          fr: "Au centre, donnez un titre et une consigne claire : le participant réalise le défi dans la salle, puis demande sa validation depuis son téléphone.",
          en: "In the middle, give a title and clear instructions: the participant does the challenge in the room, then asks for review from their phone.",
        },
      },
      {
        target: "editor-panel",
        title: { fr: "Points et validation", en: "Points and review" },
        text: {
          fr: "À droite, ou par le bouton du bas sur un petit écran, fixez les points maximum du défi et la preuve demandée : sur place, une photo ou un texte. En validant, vous attribuerez tout ou partie de ces points, ou demanderez de reprendre le travail.",
          en: "On the right, or from the bottom button on a small screen, set the maximum points for the challenge and the proof required: on site, a photo or a text. When reviewing, you will award all or part of them, or ask for another attempt.",
        },
      },
      {
        target: "editor-list",
        title: { fr: "Tous les défis", en: "All the challenges" },
        text: {
          fr: "La liste des défis, à gauche ou en haut sur un petit écran, donne leur ordre : faites glisser un défi, ou utilisez Alt et les flèches, pour le déplacer. « Ajouter un défi » en crée un autre.",
          en: "The list of challenges, on the left or at the top on a small screen, sets their order: drag a challenge, or use Alt and the arrow keys, to move it. “Add a challenge” creates another one.",
        },
      },
      {
        target: "editor-settings",
        title: { fr: "Durée et bonus", en: "Duration and bonus" },
        text: {
          fr: "« Réglages » fixe la durée de la partie et le bonus de rapidité, qui récompense les premiers envois validés.",
          en: "“Settings” sets the game duration and the speed bonus, which rewards the first accepted submissions.",
        },
      },
      {
        target: "editor-primary",
        title: {
          fr: "Quand les défis sont prêts",
          en: "When the challenges are ready",
        },
        text: {
          fr: "« Préparer une partie » crée la partie et ouvre la console d’animation, avec le code à donner à la salle.",
          en: "“Prepare a game” creates the game and opens the hosting console, with the code to give the room.",
        },
      },
    ],
  },
  {
    id: "quiz-console",
    audience: "organizer",
    name: { fr: "Console du quiz", en: "Quiz console" },
    where: {
      fr: "Dans la console d’un quiz, tant que la partie n’a pas démarré",
      en: "In a quiz console, until the game starts",
    },
    steps: [
      {
        target: "console-projection",
        title: { fr: "D’abord, la projection", en: "First, the projection" },
        text: {
          fr: "« Ouvrir la projection désignée » ouvre l’écran de la salle et le relie à cette console. Placez la fenêtre sur le vidéoprojecteur : le quiz ne démarre pas sans elle.",
          en: "“Open designated projection” opens the room screen and links it to this console. Put the window on the projector: the quiz does not start without it.",
        },
        remote: "skip",
      },
      {
        target: "console-invite",
        title: { fr: "Faire entrer la salle", en: "Bring the room in" },
        text: {
          fr: "Le code et le QR code s’affichent aussi sur la projection. Les participants entrent sans compte et apparaissent dans « Participants ».",
          en: "The code and the QR code also show on the projection. Participants come in without an account and appear under “Participants”.",
        },
        remote: {
          title: { fr: "Inviter les participants", en: "Invite participants" },
          text: {
            fr: "Collez le lien de participation ou le code dans votre visioconférence. Les participants entrent sans compte et apparaissent dans « Participants ». Aucune projection n’est nécessaire.",
            en: "Paste the participation link or the code in your video call. Participants come in without an account and appear under “Participants”. No projection is needed.",
          },
        },
      },
      {
        target: "console-start",
        title: {
          fr: "Lancer quand tout le monde est là",
          en: "Start when everyone is in",
        },
        text: {
          fr: "« Démarrer le quiz » lance le décompte. Ensuite, ce même emplacement porte toujours l’action suivante : fermer les réponses, passer à la suite, reprendre après une pause.",
          en: "“Start quiz” runs the countdown. From then on, this same spot always holds the next action: close answers, continue, resume after a pause.",
        },
      },
      {
        target: "console-people",
        title: { fr: "Les participants", en: "Participants" },
        text: {
          fr: "Cet onglet liste la salle et ouvre ou ferme les admissions. En salle et hors évaluation, il invite aussi un participant sur scène. Ce guide disparaît au démarrage de la partie.",
          en: "This tab lists the room and opens or closes admissions. In the room and outside an assessment, it also invites a participant on stage. This guide goes away when the game starts.",
        },
      },
    ],
  },
  {
    id: "challenge-console",
    audience: "organizer",
    name: { fr: "Console des défis", en: "Challenge console" },
    where: {
      fr: "Dans la console des défis, tant que la partie n’a pas démarré",
      en: "In a challenge console, until the game starts",
    },
    steps: [
      {
        target: "console-projection",
        title: { fr: "L’écran de la salle", en: "The room screen" },
        text: {
          fr: "« Ouvrir la projection » ouvre l’écran de la salle dans un nouvel onglet. Placez-le sur le vidéoprojecteur, en plein écran.",
          en: "“Open projection” opens the room screen in a new tab. Put it on the projector, full screen.",
        },
      },
      {
        target: "console-invite",
        title: { fr: "Faire entrer la salle", en: "Bring the room in" },
        text: {
          fr: "Les participants scannent le QR code ou saisissent ce code, choisissent un pseudo et attendent ici le départ.",
          en: "Participants scan the QR code or type this code, choose a display name and wait here for the start.",
        },
      },
      {
        target: "console-start",
        title: { fr: "Démarrer", en: "Start" },
        text: {
          fr: "« Démarrer la partie » lance le minuteur et affiche les défis sur les téléphones.",
          en: "“Start game” starts the timer and shows the challenges on the phones.",
        },
      },
      {
        target: "console-reviews",
        title: { fr: "Les validations", en: "Reviews" },
        text: {
          fr: "Chaque « C’est fait » arrive dans « Validations » : accordez tout ou partie des points, ou demandez de reprendre avec un motif. Ce guide disparaît au démarrage de la partie.",
          en: "Each “Done” arrives under “Reviews”: award all or part of the points, or ask for another attempt with a reason. This guide goes away when the game starts.",
        },
      },
    ],
  },
  {
    id: "quiz-player",
    audience: "participant",
    name: { fr: "Répondre au quiz", en: "Answering the quiz" },
    where: {
      fr: "Sur le téléphone, dans le salon d’un quiz",
      en: "On the phone, in a quiz lobby",
    },
    steps: [
      {
        title: {
          fr: "Regardez l’écran de la salle",
          en: "Watch the room screen",
        },
        text: {
          fr: "Les questions s’affichent sur l’écran de la salle. Votre téléphone montre les réponses, avec la même lettre, la même forme et la même couleur.",
          en: "Questions appear on the room screen. Your phone shows the answers, with the same letter, shape and color.",
        },
        remote: {
          title: {
            fr: "Tout se passe sur votre écran",
            en: "Everything happens on your screen",
          },
          text: {
            fr: "L’animateur mène la partie en direct. La question, son image et les réponses s’affichent ici, sur votre téléphone ou votre ordinateur.",
            en: "The host runs the game live. The question, its image and the answers show here, on your phone or computer.",
          },
        },
      },
      {
        title: {
          fr: "Vous pouvez changer d’avis",
          en: "You can change your mind",
        },
        text: {
          fr: "Touchez une réponse ; tant que la question est ouverte, vous pouvez en choisir une autre. Votre dernier choix enregistré compte.",
          en: "Tap an answer; while the question is open, you can pick another. Your last recorded choice counts.",
        },
      },
    ],
  },
  {
    id: "challenge-player",
    audience: "participant",
    name: { fr: "Relever les défis", en: "Taking on challenges" },
    where: {
      fr: "Sur le téléphone, dans le salon d’une partie de défis",
      en: "On the phone, in a challenge game lobby",
    },
    steps: [
      {
        title: {
          fr: "Envoyez ce que le défi demande",
          en: "Send what the challenge asks for",
        },
        text: {
          fr: "Une fois le défi réalisé, touchez « C’est fait », ajoutez une photo ou écrivez votre réponse, puis « Envoyer ». Seul l’organisateur voit vos preuves : photographiez le résultat plutôt que des visages.",
          en: "Once the challenge is done, tap “Done”, add a photo or write your answer, then “Send”. Only the organizer sees your proofs: photograph the result rather than faces.",
        },
      },
      {
        title: {
          fr: "Un défi à reprendre se renvoie",
          en: "A challenge to redo can be resent",
        },
        text: {
          fr: "L’organisateur valide le défi, en tout ou en partie, ou vous demande de le reprendre. Dans ce cas, corrigez votre travail et touchez « Renvoyer » tant que la partie est en cours.",
          en: "The organizer accepts the challenge, fully or in part, or asks you to redo it. In that case, fix your work and tap “Resend” while the game is running.",
        },
      },
    ],
  },
];

export const guides = Object.fromEntries(
  guideList.map((guide) => [guide.id, guide]),
) as Record<GuideId, GuideDefinition>;
