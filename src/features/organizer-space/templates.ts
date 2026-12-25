import {
  defaultQuizSettings,
  type QuizContent,
  type QuizQuestion,
} from "../../../shared/quiz.ts";
import type { ActivityConfig } from "../../../shared/contracts.ts";

import {
  templateThemes,
  text,
  type ActivityTemplate,
  type ChallengeTemplate,
  type QuizTemplate,
} from "./template-types.ts";
import { challengeTemplates } from "./template-challenges.ts";
import { photoQuizTemplates } from "./template-photo-quizzes.ts";
import { quizTemplates } from "./template-quizzes.ts";

export * from "./template-types.ts";
export {
  pictureCoverSvg,
  pictureFile,
  pictureSvg,
} from "./template-pictures.ts";

const themeOrder = templateThemes.map((theme) => theme.id);

const coreTemplates: ActivityTemplate[] = [
  {
    id: "rallye-photo",
    theme: "equipe",
    motif: "camera",
    kind: "challenge",
    media: "photo",
    title: text("Rallye photo de l’atelier", "Workshop photo rally"),
    summary: text(
      "Des équipes réalisent des preuves en photo dans les lieux, vous validez chaque cliché.",
      "Teams bring photo proof from around the venue; you review each picture.",
    ),
    durationMinutes: 30,
    tasks: [
      {
        title: text("Photo d’équipe", "Team photo"),
        description: text(
          "Toute l’équipe sur une photo, avec un objet qui la représente.",
          "The whole team in one picture, with an object that represents it.",
        ),
        points: 10,
      },
      {
        title: text("Le détail caché", "The hidden detail"),
        description: text(
          "Photographiez un détail des lieux que personne n’a remarqué ce matin.",
          "Photograph a detail of the venue nobody noticed this morning.",
        ),
        points: 15,
      },
      {
        title: text("Mise en scène", "Staged scene"),
        description: text(
          "Reproduisez en photo le thème de la journée avec ce que vous trouvez autour de vous.",
          "Recreate the theme of the day in a picture with what you find around you.",
        ),
        points: 20,
      },
      {
        title: text("Rencontre", "Meeting someone"),
        description: text(
          "Une photo avec une personne d’une autre équipe et son prénom en légende.",
          "A picture with someone from another team, with their first name as caption.",
        ),
        points: 10,
      },
    ],
  },
  {
    id: "brise-glace",
    theme: "equipe",
    motif: "speech",
    kind: "challenge",
    media: "text",
    title: text("Brise-glace en équipe", "Team ice-breaker"),
    summary: text(
      "Des défis courts à rendre par écrit pour lancer une journée de formation.",
      "Short written challenges to open a training day.",
    ),
    durationMinutes: 15,
    tasks: [
      {
        title: text("Trois points communs", "Three things in common"),
        description: text(
          "Trouvez trois points communs inattendus entre tous les membres de l’équipe.",
          "Find three unexpected things all team members have in common.",
        ),
        points: 10,
      },
      {
        title: text("Notre devise", "Our motto"),
        description: text(
          "Inventez une devise d’équipe en moins de dix mots.",
          "Invent a team motto in fewer than ten words.",
        ),
        points: 10,
      },
      {
        title: text("La question du jour", "Question of the day"),
        description: text(
          "Écrivez la question que vous aimeriez voir traitée aujourd’hui.",
          "Write the question you would like to see answered today.",
        ),
        points: 5,
      },
    ],
  },
  {
    id: "defis-terrain",
    theme: "atelier",
    motif: "magnifier",
    kind: "challenge",
    media: "photo",
    title: text("Enquête de terrain", "Field survey"),
    summary: text(
      "Observation, entretien, synthèse : un parcours pour les ateliers de design ou d’innovation.",
      "Observation, interview, synthesis: a path for design or innovation workshops.",
    ),
    durationMinutes: 45,
    tasks: [
      {
        title: text("Observer un usage", "Observe a use"),
        description: text(
          "Photographiez une situation où un outil ou un lieu est mal utilisé et expliquez pourquoi.",
          "Photograph a situation where a tool or place is misused and explain why.",
        ),
        points: 15,
      },
      {
        title: text("Mini-entretien", "Mini interview"),
        description: text(
          "Interrogez une personne extérieure à l’atelier et rapportez sa réponse la plus surprenante.",
          "Interview someone outside the workshop and report their most surprising answer.",
        ),
        points: 20,
      },
      {
        title: text("Une idée en une phrase", "One idea, one sentence"),
        description: text(
          "Proposez une amélioration en une phrase, avec un croquis photographié.",
          "Suggest an improvement in one sentence, with a photographed sketch.",
        ),
        points: 25,
      },
    ],
  },
  {
    id: "genie-en-herbe",
    theme: "culture",
    motif: "book",
    kind: "quiz",
    media: "text",
    title: text(
      "Génie en herbe · Culture générale",
      "Quiz bowl · General knowledge",
    ),
    summary: text(
      "Huit questions de culture générale, du continent africain au monde, pour tous les âges.",
      "Eight general knowledge questions, from Africa to the world, for all ages.",
    ),
    questions: [
      {
        text: text(
          "Quelle est la capitale du Bénin ?",
          "What is the capital of Benin?",
        ),
        choices: [
          text("Cotonou", "Cotonou"),
          text("Porto-Novo", "Porto-Novo"),
          text("Parakou", "Parakou"),
          text("Abomey", "Abomey"),
        ],
        correct: 1,
        explanation: text(
          "Porto-Novo est la capitale officielle ; Cotonou abrite le siège du gouvernement.",
          "Porto-Novo is the official capital; Cotonou hosts the seat of government.",
        ),
      },
      {
        text: text(
          "Quel est le plus long fleuve d’Afrique ?",
          "What is the longest river in Africa?",
        ),
        choices: [
          text("Le Congo", "The Congo"),
          text("Le Niger", "The Niger"),
          text("Le Nil", "The Nile"),
          text("Le Zambèze", "The Zambezi"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Combien de côtés a un hexagone ?",
          "How many sides does a hexagon have?",
        ),
        choices: [
          text("5", "5"),
          text("6", "6"),
          text("7", "7"),
          text("8", "8"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quelle planète est surnommée la planète rouge ?",
          "Which planet is called the red planet?",
        ),
        choices: [
          text("Vénus", "Venus"),
          text("Jupiter", "Jupiter"),
          text("Mars", "Mars"),
          text("Saturne", "Saturn"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Qui a écrit « Une si longue lettre » ?",
          "Who wrote “So Long a Letter”?",
        ),
        choices: [
          text("Mariama Bâ", "Mariama Bâ"),
          text("Aminata Sow Fall", "Aminata Sow Fall"),
          text("Chinua Achebe", "Chinua Achebe"),
          text("Ken Bugul", "Ken Bugul"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Quel gaz les plantes absorbent-elles pour la photosynthèse ?",
          "Which gas do plants absorb for photosynthesis?",
        ),
        choices: [
          text("L’oxygène", "Oxygen"),
          text("L’azote", "Nitrogen"),
          text("Le dioxyde de carbone", "Carbon dioxide"),
          text("L’hélium", "Helium"),
        ],
        correct: 2,
      },
      {
        text: text(
          "En quelle année l’Union africaine a-t-elle succédé à l’OUA ?",
          "In which year did the African Union succeed the OAU?",
        ),
        choices: [
          text("1963", "1963"),
          text("1990", "1990"),
          text("2002", "2002"),
          text("2010", "2010"),
        ],
        correct: 2,
      },
      {
        text: text("Combien font 12 × 12 ?", "What is 12 × 12?"),
        choices: [
          text("124", "124"),
          text("144", "144"),
          text("132", "132"),
          text("156", "156"),
        ],
        correct: 1,
      },
    ],
  },
  {
    id: "drapeaux",
    theme: "monde",
    motif: "globe",
    kind: "quiz",
    media: "images",
    title: text("Drapeaux du monde", "Flags of the world"),
    summary: text(
      "Six drapeaux à reconnaître, affichés en grand sur l’écran projeté.",
      "Six flags to recognise, shown large on the projected screen.",
    ),
    questions: [
      {
        text: text(
          "À quel pays appartient ce drapeau ?",
          "Which country does this flag belong to?",
        ),
        picture: {
          kind: "flag",
          direction: "benin",
          bands: ["#008751", "#fcd116", "#e8112d"],
        },
        alt: text(
          "Drapeau à bande verte verticale, jaune et rouge horizontales",
          "Flag with a vertical green band, yellow and red horizontal bands",
        ),
        choices: [
          text("Bénin", "Benin"),
          text("Mali", "Mali"),
          text("Guinée", "Guinea"),
          text("Cameroun", "Cameroon"),
        ],
        correct: 0,
      },
      {
        text: text(
          "À quel pays appartient ce drapeau ?",
          "Which country does this flag belong to?",
        ),
        picture: {
          kind: "flag",
          direction: "vertical",
          bands: ["#009e60", "#fcd116", "#ce1126"],
          star: { color: "#009e60" },
        },
        alt: text(
          "Trois bandes verticales verte, jaune et rouge, étoile verte au centre",
          "Three vertical green, yellow and red bands, green star in the centre",
        ),
        choices: [
          text("Mali", "Mali"),
          text("Sénégal", "Senegal"),
          text("Guinée", "Guinea"),
          text("Ghana", "Ghana"),
        ],
        correct: 1,
      },
      {
        text: text(
          "À quel pays appartient ce drapeau ?",
          "Which country does this flag belong to?",
        ),
        picture: {
          kind: "flag",
          direction: "vertical",
          bands: ["#f77f00", "#ffffff", "#009e60"],
        },
        alt: text(
          "Trois bandes verticales orange, blanche et verte",
          "Three vertical orange, white and green bands",
        ),
        choices: [
          text("Irlande", "Ireland"),
          text("Niger", "Niger"),
          text("Côte d’Ivoire", "Côte d’Ivoire"),
          text("Inde", "India"),
        ],
        correct: 2,
      },
      {
        text: text(
          "À quel pays appartient ce drapeau ?",
          "Which country does this flag belong to?",
        ),
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#ce1126", "#fcd116", "#006b3f"],
          star: { color: "#000000" },
        },
        alt: text(
          "Trois bandes horizontales rouge, jaune et verte, étoile noire au centre",
          "Three horizontal red, yellow and green bands, black star in the centre",
        ),
        choices: [
          text("Ghana", "Ghana"),
          text("Togo", "Togo"),
          text("Éthiopie", "Ethiopia"),
          text("Bolivie", "Bolivia"),
        ],
        correct: 0,
      },
      {
        text: text(
          "À quel pays appartient ce drapeau ?",
          "Which country does this flag belong to?",
        ),
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#ffffff"],
          disc: { color: "#bc002d" },
        },
        alt: text(
          "Fond blanc avec un disque rouge au centre",
          "White field with a red disc in the centre",
        ),
        choices: [
          text("Corée du Sud", "South Korea"),
          text("Japon", "Japan"),
          text("Bangladesh", "Bangladesh"),
          text("Palaos", "Palau"),
        ],
        correct: 1,
      },
      {
        text: text(
          "À quel pays appartient ce drapeau ?",
          "Which country does this flag belong to?",
        ),
        picture: {
          kind: "flag",
          direction: "vertical",
          bands: ["#008751", "#ffffff", "#008751"],
        },
        alt: text(
          "Trois bandes verticales verte, blanche et verte",
          "Three vertical green, white and green bands",
        ),
        choices: [
          text("Nigeria", "Nigeria"),
          text("Pakistan", "Pakistan"),
          text("Algérie", "Algeria"),
          text("Zambie", "Zambia"),
        ],
        correct: 0,
      },
    ],
  },
  {
    id: "securite-numerique",
    theme: "prevention",
    motif: "lock",
    kind: "quiz",
    media: "text",
    title: text("Réflexes numériques", "Digital safety reflexes"),
    summary: text(
      "Six questions pour une formation sur les mots de passe, l’hameçonnage et les données.",
      "Six questions for training on passwords, phishing and data.",
    ),
    questions: [
      {
        text: text(
          "Quel mot de passe est le plus solide ?",
          "Which password is the strongest?",
        ),
        choices: [
          text("Cotonou2026", "Cotonou2026"),
          text("azerty123", "azerty123"),
          text("lampe-riviere-sable-07", "lamp-river-sand-07"),
          text("MonPrenom!", "MyName!"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Un message vous demande de confirmer votre compte bancaire par un lien. Que faire ?",
          "A message asks you to confirm your bank account through a link. What do you do?",
        ),
        choices: [
          text("Cliquer vite", "Click quickly"),
          text("Répondre avec mes codes", "Reply with my codes"),
          text("Passer par l’application officielle", "Use the official app"),
          text("Transférer à mes amis", "Forward it to friends"),
        ],
        correct: 2,
      },
      {
        text: text(
          "À quoi sert la double authentification ?",
          "What is two-factor authentication for?",
        ),
        choices: [
          text("Aller plus vite", "Going faster"),
          text(
            "Ajouter une preuve en plus du mot de passe",
            "Adding proof on top of the password",
          ),
          text("Partager son compte", "Sharing an account"),
          text("Supprimer le mot de passe", "Removing the password"),
        ],
        correct: 1,
      },
      {
        text: text("Un réseau Wi-Fi public est…", "A public Wi-Fi network is…"),
        choices: [
          text("Toujours chiffré", "Always encrypted"),
          text(
            "À éviter pour les opérations sensibles",
            "Best avoided for sensitive operations",
          ),
          text("Plus rapide que la 4G", "Faster than 4G"),
          text("Réservé aux entreprises", "For businesses only"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quelle information éviter de publier en ligne ?",
          "Which information should you avoid posting online?",
        ),
        choices: [
          text("Votre plat préféré", "Your favourite dish"),
          text("Votre date de naissance complète", "Your full date of birth"),
          text("Un paysage", "A landscape"),
          text("Un livre lu", "A book you read"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Une mise à jour du téléphone sert surtout à…",
          "A phone update mostly serves to…",
        ),
        choices: [
          text("Changer le fond d’écran", "Change the wallpaper"),
          text("Corriger des failles de sécurité", "Fix security flaws"),
          text("Vider la batterie", "Drain the battery"),
          text("Effacer les photos", "Delete photos"),
        ],
        correct: 1,
      },
    ],
  },
];

/** The catalogue in its display order: themes stay together. */
export const templates: ActivityTemplate[] = [
  ...coreTemplates,
  ...quizTemplates,
  ...photoQuizTemplates,
  ...challengeTemplates,
].sort((a, b) => themeOrder.indexOf(a.theme) - themeOrder.indexOf(b.theme));

export const templateById = (id: string | null) =>
  templates.find((template) => template.id === id);

export function challengeFromTemplate(
  template: ChallengeTemplate,
  locale: "fr" | "en",
): { title: string; description: string; config: ActivityConfig } {
  return {
    title: template.title[locale],
    description: template.summary[locale],
    config: {
      mode: "reviewed-tasks",
      version: 1,
      durationMinutes: template.durationMinutes,
      capacity: 100,
      speedBonus: true,
      tasks: template.tasks.map((task) => ({
        id: crypto.randomUUID(),
        title: task.title[locale],
        description: task.description[locale],
        points: task.points,
        // Photo templates ask for a photo, written ones for a text.
        proof: template.media,
      })),
    },
  };
}

export function quizFromTemplate(
  template: QuizTemplate,
  locale: "fr" | "en",
  images: Map<
    number,
    { id: string; version: number; credit?: string }
  > = new Map(),
): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: template.title[locale],
    description: template.summary[locale],
    settings: { ...defaultQuizSettings },
    questions: template.questions.map((q, index): QuizQuestion => {
      const choices = q.choices.map((choice) => ({
        id: crypto.randomUUID(),
        text: choice[locale],
        media: [],
        explanation: "",
        explanationMedia: [],
      }));
      const image = images.get(index);
      return {
        id: crypto.randomUUID(),
        selectionMode: "single",
        // The server refuses images on a question declared as text only.
        mediaMode: image ? "images" : "text",
        internalTitle: "",
        text: q.text[locale],
        media: image
          ? [
              {
                id: image.id,
                version: image.version,
                alt: q.alt?.[locale] ?? "",
                fit: "contain",
                ...(image.credit ? { credit: image.credit } : {}),
              },
            ]
          : [],
        choices,
        correctChoiceId: choices[q.correct].id,
        explanation: q.explanation?.[locale] ?? "",
        explanationMedia: [],
        timing: {},
      };
    }),
  };
}
