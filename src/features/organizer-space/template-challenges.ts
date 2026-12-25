import { text, type ChallengeTemplate } from "./template-types.ts";

/** Challenge sets written for Joumble: photo ones ask for a picture as proof. */
export const challengeTemplates: ChallengeTemplate[] = [
  {
    id: "chasse-objets",
    theme: "equipe",
    motif: "magnifier",
    kind: "challenge",
    media: "photo",
    title: text("Chasse aux objets", "Scavenger hunt"),
    summary: text(
      "Cinq objets ou scènes à trouver et à photographier. Idéal pour réveiller une salle après la pause.",
      "Five objects or scenes to find and photograph. Ideal to wake up a room after the break.",
    ),
    durationMinutes: 25,
    tasks: [
      {
        title: text("Rond et rouge", "Round and red"),
        description: text(
          "Photographiez un objet à la fois rond et rouge, trouvé sur place.",
          "Photograph an object that is both round and red, found on site.",
        ),
        points: 5,
      },
      {
        title: text("L’arc-en-ciel", "The rainbow"),
        description: text(
          "Alignez cinq objets de couleurs différentes dans l’ordre de l’arc-en-ciel.",
          "Line up five objects of different colours in rainbow order.",
        ),
        points: 15,
      },
      {
        title: text("Plus vieux que nous", "Older than us"),
        description: text(
          "Trouvez un objet fabriqué avant l’an 2000 et photographiez la preuve de son âge.",
          "Find an object made before the year 2000 and photograph the proof of its age.",
        ),
        points: 10,
      },
      {
        title: text("La lettre humaine", "The human letter"),
        description: text(
          "Formez avec vos corps la première lettre du nom de votre équipe.",
          "Form the first letter of your team name with your bodies.",
        ),
        points: 15,
      },
      {
        title: text("Le reflet", "The reflection"),
        description: text(
          "Une photo de toute l’équipe prise dans un reflet : vitre, miroir ou flaque.",
          "A photo of the whole team taken in a reflection: window, mirror or puddle.",
        ),
        points: 10,
      },
    ],
  },
  {
    id: "cohesion-express",
    theme: "equipe",
    motif: "people",
    kind: "challenge",
    media: "photo",
    title: text("Cohésion express", "Quick team building"),
    summary: text(
      "Quatre défis en photo qui obligent l’équipe à se coordonner, sans matériel.",
      "Four photo challenges that make the team coordinate, with no equipment.",
    ),
    durationMinutes: 20,
    tasks: [
      {
        title: text("Tous en l’air", "All in the air"),
        description: text(
          "Une photo où personne ne touche le sol au même instant. Sautez prudemment.",
          "A photo where nobody touches the ground at the same moment. Jump safely.",
        ),
        points: 15,
      },
      {
        title: text("Le tableau vivant", "The living painting"),
        description: text(
          "Reproduisez une œuvre, une affiche de film ou une pochette d’album célèbre.",
          "Recreate a famous artwork, film poster or album cover.",
        ),
        points: 20,
      },
      {
        title: text("Mains ensemble", "Hands together"),
        description: text(
          "Dessinez une forme avec les mains de toute l’équipe, sans montrer les visages.",
          "Draw a shape with the whole team’s hands, without showing any faces.",
        ),
        points: 10,
      },
      {
        title: text("Du plus petit au plus grand", "Smallest to tallest"),
        description: text(
          "Rangez-vous par taille, puis par date d’anniversaire, et photographiez le second classement.",
          "Line up by height, then by birthday, and photograph the second line-up.",
        ),
        points: 10,
      },
    ],
  },
  {
    id: "eco-defis",
    theme: "sciences",
    motif: "leaf",
    kind: "challenge",
    media: "photo",
    title: text("Défis éco-gestes", "Eco challenges"),
    summary: text(
      "Repérer le gaspillage, trier, réemployer : quatre défis pour une journée sur l’environnement.",
      "Spot waste, sort, reuse: four challenges for a day on the environment.",
    ),
    durationMinutes: 30,
    tasks: [
      {
        title: text("Le gaspillage caché", "Hidden waste"),
        description: text(
          "Photographiez une lumière allumée pour rien, un appareil en veille ou un robinet qui fuit.",
          "Photograph a light left on, a device on standby or a dripping tap.",
        ),
        points: 15,
      },
      {
        title: text("Bien trié", "Well sorted"),
        description: text(
          "Montrez un déchet trouvé sur place à côté de la poubelle qui lui convient.",
          "Show a piece of waste found on site next to the right bin for it.",
        ),
        points: 10,
      },
      {
        title: text("Seconde vie", "Second life"),
        description: text(
          "Transformez un objet destiné à être jeté en quelque chose d’utile.",
          "Turn an object headed for the bin into something useful.",
        ),
        points: 20,
      },
      {
        title: text("La nature s’invite", "Nature drops in"),
        description: text(
          "Trouvez une plante ou un animal là où on ne l’attend pas.",
          "Find a plant or animal where you would not expect it.",
        ),
        points: 10,
      },
    ],
  },
  {
    id: "defis-ecriture",
    theme: "culture",
    motif: "pen",
    kind: "challenge",
    media: "text",
    title: text("Défis d’écriture", "Writing challenges"),
    summary: text(
      "Histoire en six mots, acrostiche, slogan et haïku : quatre contraintes pour écrire à plusieurs.",
      "Six-word story, acrostic, slogan and haiku: four constraints for writing together.",
    ),
    durationMinutes: 20,
    tasks: [
      {
        title: text("Six mots", "Six words"),
        description: text(
          "Racontez une histoire complète en six mots exactement.",
          "Tell a complete story in exactly six words.",
        ),
        points: 10,
      },
      {
        title: text("L’acrostiche", "The acrostic"),
        description: text(
          "Écrivez un acrostiche avec le nom de votre équipe : chaque ligne commence par une de ses lettres.",
          "Write an acrostic of your team name: each line starts with one of its letters.",
        ),
        points: 10,
      },
      {
        title: text("Le slogan", "The slogan"),
        description: text(
          "Proposez un slogan pour le thème de la journée, en moins de huit mots.",
          "Suggest a slogan for the theme of the day, in fewer than eight words.",
        ),
        points: 10,
      },
      {
        title: text("Le haïku", "The haiku"),
        description: text(
          "Un poème de trois lignes, de cinq, sept puis cinq syllabes, sur ce que vous voyez par la fenêtre.",
          "A three-line poem of five, seven, then five syllables about what you see out of the window.",
        ),
        points: 15,
      },
    ],
  },
  {
    id: "accueil-nouveaux",
    theme: "atelier",
    motif: "badge",
    kind: "challenge",
    media: "text",
    title: text("Accueil des nouveaux", "Welcoming newcomers"),
    summary: text(
      "Un parcours pour la première semaine : rencontrer l’équipe, apprendre le vocabulaire maison, savoir qui appeler.",
      "A first-week path: meet the team, learn the in-house vocabulary, know whom to call.",
    ),
    durationMinutes: 40,
    tasks: [
      {
        title: text("Le meilleur conseil", "The best advice"),
        description: text(
          "Trouvez la personne présente depuis le plus longtemps et notez le conseil qu’elle vous donne.",
          "Find the person who has been here the longest and write down the advice they give you.",
        ),
        points: 15,
      },
      {
        title: text("Trois sigles", "Three acronyms"),
        description: text(
          "Relevez trois sigles utilisés ici et expliquez ce qu’ils veulent dire.",
          "Note three acronyms used here and explain what they mean.",
        ),
        points: 10,
      },
      {
        title: text("Qui appeler ?", "Whom to call?"),
        description: text(
          "Indiquez qui contacter pour un souci informatique, une question de paie et un badge perdu.",
          "Say whom to contact for an IT issue, a payroll question and a lost badge.",
        ),
        points: 10,
      },
      {
        title: text("Le lieu préféré", "The favourite spot"),
        description: text(
          "Demandez à deux collègues leur endroit préféré dans les locaux, et pourquoi.",
          "Ask two colleagues for their favourite spot in the building, and why.",
        ),
        points: 10,
      },
    ],
  },
  {
    id: "bilan-formation",
    theme: "atelier",
    motif: "checklist",
    kind: "challenge",
    media: "text",
    title: text("Bilan de fin de formation", "End-of-training review"),
    summary: text(
      "Quatre réponses écrites pour ancrer ce qui a été appris et recueillir les retours avant de partir.",
      "Four written answers to anchor what was learned and collect feedback before leaving.",
    ),
    durationMinutes: 15,
    tasks: [
      {
        title: text("Trois idées", "Three ideas"),
        description: text(
          "Les trois idées que vous retenez de la journée.",
          "The three ideas you take away from the day.",
        ),
        points: 10,
      },
      {
        title: text("Dès lundi", "From Monday"),
        description: text(
          "Une chose que vous appliquerez dès votre retour au travail.",
          "One thing you will apply as soon as you are back at work.",
        ),
        points: 10,
      },
      {
        title: text("La question ouverte", "The open question"),
        description: text(
          "La question qui vous reste et que vous aimeriez approfondir.",
          "The question you still have and would like to explore.",
        ),
        points: 5,
      },
      {
        title: text("Un conseil pour nous", "One tip for us"),
        description: text(
          "Ce que nous pourrions changer pour améliorer la prochaine session.",
          "What we could change to improve the next session.",
        ),
        points: 5,
      },
    ],
  },
];
