import { text, type QuizTemplate } from "./template-types.ts";

const whichCountry = text(
  "À quel pays appartient ce drapeau ?",
  "Which country does this flag belong to?",
);
const whatTime = text("Quelle heure est-il ?", "What time is it?");
const howManySides = text(
  "Combien de côtés a cette figure ?",
  "How many sides does this shape have?",
);
const whichFraction = text(
  "Quelle part du disque est coloriée ?",
  "What part of the disc is coloured?",
);
const whatSign = text(
  "Que signale ce panneau ?",
  "What does this sign indicate?",
);

/** Quizzes written for Joumble; facts checked against common references. */
export const quizTemplates: QuizTemplate[] = [
  {
    id: "drapeaux-sosies",
    theme: "monde",
    motif: "globe",
    kind: "quiz",
    media: "images",
    title: text(
      "Drapeaux : Afrique et sosies",
      "Flags: Africa and look-alikes",
    ),
    summary: text(
      "Huit drapeaux en grand sur l’écran, dont deux pièges : des drapeaux presque jumeaux.",
      "Eight flags shown large on screen, including two traps: near-twin flags.",
    ),
    questions: [
      {
        text: whichCountry,
        picture: {
          kind: "flag",
          direction: "vertical",
          bands: ["#14b53a", "#fcd116", "#ce1126"],
        },
        alt: text(
          "Trois bandes verticales verte, jaune et rouge, sans emblème",
          "Three vertical green, yellow and red bands, no emblem",
        ),
        choices: [
          text("Sénégal", "Senegal"),
          text("Mali", "Mali"),
          text("Guinée", "Guinea"),
          text("Cameroun", "Cameroon"),
        ],
        correct: 1,
        explanation: text(
          "Le Sénégal porte les mêmes couleurs avec une étoile verte ; la Guinée les place dans l’ordre rouge, jaune, vert.",
          "Senegal has the same colours with a green star; Guinea puts them in red, yellow, green order.",
        ),
      },
      {
        text: whichCountry,
        picture: {
          kind: "flag",
          direction: "vertical",
          bands: ["#007a5e", "#ce1126", "#fcd116"],
          star: { color: "#fcd116" },
        },
        alt: text(
          "Bandes verticales verte, rouge et jaune, étoile jaune au centre",
          "Vertical green, red and yellow bands, yellow star in the centre",
        ),
        choices: [
          text("Cameroun", "Cameroon"),
          text("Ghana", "Ghana"),
          text("Togo", "Togo"),
          text("Burkina Faso", "Burkina Faso"),
        ],
        correct: 0,
      },
      {
        text: whichCountry,
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#ef2b2d", "#009e49"],
          star: { color: "#fcd116" },
        },
        alt: text(
          "Moitié haute rouge, moitié basse verte, étoile jaune au centre",
          "Red top half, green bottom half, yellow star in the centre",
        ),
        choices: [
          text("Éthiopie", "Ethiopia"),
          text("Guinée-Bissau", "Guinea-Bissau"),
          text("Burkina Faso", "Burkina Faso"),
          text("Vietnam", "Vietnam"),
        ],
        correct: 2,
      },
      {
        text: whichCountry,
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#009e60", "#fcd116", "#3a75c4"],
        },
        alt: text(
          "Trois bandes horizontales verte, jaune et bleue",
          "Three horizontal green, yellow and blue bands",
        ),
        choices: [
          text("Rwanda", "Rwanda"),
          text("Gabon", "Gabon"),
          text("Sierra Leone", "Sierra Leone"),
          text("Brésil", "Brazil"),
        ],
        correct: 1,
        explanation: text(
          "La Sierra Leone a aussi trois bandes horizontales, mais verte, blanche et bleue.",
          "Sierra Leone also has three horizontal bands, but green, white and blue.",
        ),
      },
      {
        text: whichCountry,
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#4189dd"],
          star: { color: "#ffffff", size: 0.22 },
        },
        alt: text(
          "Fond bleu ciel avec une grande étoile blanche au centre",
          "Light blue field with a large white star in the centre",
        ),
        choices: [
          text("Somalie", "Somalia"),
          text("Djibouti", "Djibouti"),
          text("Érythrée", "Eritrea"),
          text("Honduras", "Honduras"),
        ],
        correct: 0,
      },
      {
        text: whichCountry,
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#da251d"],
          star: { color: "#ffff00", size: 0.3 },
        },
        alt: text(
          "Fond rouge avec une grande étoile jaune au centre",
          "Red field with a large yellow star in the centre",
        ),
        choices: [
          text("Chine", "China"),
          text("Maroc", "Morocco"),
          text("Vietnam", "Vietnam"),
          text("Turquie", "Turkey"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Ce drapeau est celui du Tchad. Quel pays a un drapeau presque identique ?",
          "This is the flag of Chad. Which country has an almost identical flag?",
        ),
        picture: {
          kind: "flag",
          direction: "vertical",
          bands: ["#002664", "#fecb00", "#c60c30"],
        },
        alt: text(
          "Trois bandes verticales bleue, jaune et rouge",
          "Three vertical blue, yellow and red bands",
        ),
        choices: [
          text("Belgique", "Belgium"),
          text("Roumanie", "Romania"),
          text("Colombie", "Colombia"),
          text("France", "France"),
        ],
        correct: 1,
        explanation: text(
          "Seule la nuance de bleu les distingue : celui du Tchad est un peu plus sombre.",
          "Only the shade of blue tells them apart: Chad’s is slightly darker.",
        ),
      },
      {
        text: text(
          "Ce drapeau est celui de l’Indonésie. Quel pays a presque le même ?",
          "This is the flag of Indonesia. Which country has almost the same one?",
        ),
        picture: {
          kind: "flag",
          direction: "horizontal",
          bands: ["#ce1126", "#ffffff"],
        },
        alt: text(
          "Moitié haute rouge, moitié basse blanche",
          "Red top half, white bottom half",
        ),
        choices: [
          text("Pologne", "Poland"),
          text("Autriche", "Austria"),
          text("Monaco", "Monaco"),
          text("Japon", "Japan"),
        ],
        correct: 2,
        explanation: text(
          "Monaco a les mêmes bandes, dans des proportions un peu différentes. Le drapeau polonais les inverse : blanc en haut, rouge en bas.",
          "Monaco has the same bands in slightly different proportions. The Polish flag reverses them: white on top, red below.",
        ),
      },
    ],
  },
  {
    id: "heures-formes",
    theme: "sciences",
    motif: "pen",
    kind: "quiz",
    media: "images",
    title: text("Heures, formes et fractions", "Clocks, shapes and fractions"),
    summary: text(
      "Lire l’heure, compter des côtés, reconnaître une fraction : huit images pour les classes et les familles.",
      "Read a clock, count sides, spot a fraction: eight pictures for classes and families.",
    ),
    questions: [
      {
        text: whatTime,
        picture: { kind: "clock", hours: 7, minutes: 30 },
        alt: text(
          "Horloge : la petite aiguille entre 7 et 8, la grande sur le 6",
          "Clock: the short hand between 7 and 8, the long hand on 6",
        ),
        choices: [
          text("6 h 35", "6:35"),
          text("7 h 30", "7:30"),
          text("8 h 30", "8:30"),
          text("6 h 07", "6:07"),
        ],
        correct: 1,
      },
      {
        text: whatTime,
        picture: { kind: "clock", hours: 10, minutes: 15 },
        alt: text(
          "Horloge : la petite aiguille juste après le 10, la grande sur le 3",
          "Clock: the short hand just past 10, the long hand on 3",
        ),
        choices: [
          text("3 h 50", "3:50"),
          text("10 h 03", "10:03"),
          text("10 h 15", "10:15"),
          text("11 h 15", "11:15"),
        ],
        correct: 2,
        explanation: text(
          "La grande aiguille sur le 3 indique un quart d’heure : 15 minutes.",
          "The long hand on 3 means a quarter past: 15 minutes.",
        ),
      },
      {
        text: whatTime,
        picture: { kind: "clock", hours: 4, minutes: 45 },
        alt: text(
          "Horloge : la petite aiguille presque sur le 5, la grande sur le 9",
          "Clock: the short hand almost on 5, the long hand on 9",
        ),
        choices: [
          text("4 h 45", "4:45"),
          text("5 h 45", "5:45"),
          text("9 h 20", "9:20"),
          text("4 h 09", "4:09"),
        ],
        correct: 0,
        explanation: text(
          "La petite aiguille approche du 5 sans l’atteindre : il est encore 4 heures passées.",
          "The short hand nears 5 without reaching it: it is still past 4.",
        ),
      },
      {
        text: howManySides,
        picture: { kind: "polygon", sides: 5 },
        alt: text(
          "Figure framboise à cinq côtés égaux",
          "Raspberry-coloured shape with five equal sides",
        ),
        choices: [
          text("4", "4"),
          text("5", "5"),
          text("6", "6"),
          text("7", "7"),
        ],
        correct: 1,
        explanation: text(
          "Une figure à cinq côtés s’appelle un pentagone.",
          "A five-sided shape is called a pentagon.",
        ),
      },
      {
        text: howManySides,
        picture: { kind: "polygon", sides: 8 },
        alt: text(
          "Figure framboise à huit côtés égaux",
          "Raspberry-coloured shape with eight equal sides",
        ),
        choices: [
          text("6", "6"),
          text("7", "7"),
          text("8", "8"),
          text("10", "10"),
        ],
        correct: 2,
        explanation: text(
          "C’est un octogone, la forme du panneau stop.",
          "It is an octagon, the shape of a stop sign.",
        ),
      },
      {
        text: whichFraction,
        picture: { kind: "fraction", parts: 4, filled: 3 },
        alt: text(
          "Disque coupé en quatre parts, trois sont coloriées",
          "Disc cut into four parts, three are coloured",
        ),
        choices: [
          text("1/4", "1/4"),
          text("1/3", "1/3"),
          text("3/4", "3/4"),
          text("4/3", "4/3"),
        ],
        correct: 2,
      },
      {
        text: whichFraction,
        picture: { kind: "fraction", parts: 3, filled: 2 },
        alt: text(
          "Disque coupé en trois parts, deux sont coloriées",
          "Disc cut into three parts, two are coloured",
        ),
        choices: [
          text("2/3", "2/3"),
          text("1/2", "1/2"),
          text("3/2", "3/2"),
          text("2/5", "2/5"),
        ],
        correct: 0,
      },
      {
        text: whichFraction,
        picture: { kind: "fraction", parts: 8, filled: 4 },
        alt: text(
          "Disque coupé en huit parts, quatre sont coloriées",
          "Disc cut into eight parts, four are coloured",
        ),
        choices: [
          text("4/4", "4/4"),
          text("1/8", "1/8"),
          text("1/4", "1/4"),
          text("1/2", "1/2"),
        ],
        correct: 3,
        explanation: text(
          "Quatre parts sur huit, c’est la moitié du disque.",
          "Four parts out of eight is half the disc.",
        ),
      },
    ],
  },
  {
    id: "panneaux-securite",
    theme: "prevention",
    motif: "heart",
    kind: "quiz",
    media: "images",
    title: text("Panneaux de sécurité", "Safety signs"),
    summary: text(
      "Six pictogrammes des lieux de travail à décoder : forme et couleur suffisent à les comprendre.",
      "Six workplace pictograms to decode: shape and colour are enough to understand them.",
    ),
    questions: [
      {
        text: whatSign,
        picture: { kind: "sign", sign: "danger" },
        alt: text(
          "Triangle jaune bordé de noir avec un point d’exclamation",
          "Yellow triangle with a black border and an exclamation mark",
        ),
        choices: [
          text("Un danger", "A hazard"),
          text("Une obligation", "An obligation"),
          text("Une sortie", "An exit"),
          text("Une interdiction", "A prohibition"),
        ],
        correct: 0,
        explanation: text(
          "Le triangle jaune avertit d’un danger ; le pictogramme au centre précise lequel.",
          "The yellow triangle warns of a hazard; the pictogram inside says which one.",
        ),
      },
      {
        text: whatSign,
        picture: { kind: "sign", sign: "forbidden" },
        alt: text(
          "Cercle rouge barré d’une diagonale sur une flamme noire",
          "Red circle with a diagonal bar over a black flame",
        ),
        choices: [
          text("Risque d’incendie", "Fire risk"),
          text("Flamme nue interdite", "No open flame"),
          text("Extincteur", "Fire extinguisher"),
          text("Zone chauffée", "Heated area"),
        ],
        correct: 1,
        explanation: text(
          "Le cercle rouge barré interdit ce qu’il montre : ici, une flamme.",
          "The barred red circle forbids what it shows: here, a flame.",
        ),
      },
      {
        text: whatSign,
        picture: { kind: "sign", sign: "mandatory" },
        alt: text(
          "Disque bleu avec un point d’exclamation blanc",
          "Blue disc with a white exclamation mark",
        ),
        choices: [
          text("Une information", "Information"),
          text("Un danger électrique", "An electrical hazard"),
          text("Une obligation", "An obligation"),
          text("Un point de rassemblement", "An assembly point"),
        ],
        correct: 2,
        explanation: text(
          "Le disque bleu impose une action, comme porter un casque ou des gants.",
          "The blue disc requires an action, such as wearing a helmet or gloves.",
        ),
      },
      {
        text: whatSign,
        picture: { kind: "sign", sign: "first-aid" },
        alt: text(
          "Carré vert avec une croix blanche",
          "Green square with a white cross",
        ),
        choices: [
          text("Un hôpital", "A hospital"),
          text("Les premiers secours", "First aid"),
          text("Une pharmacie", "A pharmacy"),
          text("Un poste de garde", "A guard post"),
        ],
        correct: 1,
        explanation: text(
          "Le vert signale ce qui met en sécurité : trousse de secours, issue, douche de sécurité.",
          "Green marks what keeps you safe: first-aid kit, exit, safety shower.",
        ),
      },
      {
        text: whatSign,
        picture: { kind: "sign", sign: "fire" },
        alt: text(
          "Carré rouge avec une flamme blanche",
          "Red square with a white flame",
        ),
        choices: [
          text("Matières inflammables", "Flammable materials"),
          text("Barbecue autorisé", "Barbecue allowed"),
          text("Matériel de lutte contre l’incendie", "Firefighting equipment"),
          text("Sortie de secours", "Emergency exit"),
        ],
        correct: 2,
        explanation: text(
          "Le carré rouge indique un matériel incendie, comme un extincteur ou une alarme.",
          "The red square marks firefighting equipment, such as an extinguisher or alarm.",
        ),
      },
      {
        text: whatSign,
        picture: { kind: "sign", sign: "exit" },
        alt: text(
          "Rectangle vert avec une flèche blanche vers une porte",
          "Green rectangle with a white arrow towards a door",
        ),
        choices: [
          text("Accès réservé", "Restricted access"),
          text("Issue de secours", "Emergency exit"),
          text("Ascenseur", "Lift"),
          text("Vestiaire", "Changing room"),
        ],
        correct: 1,
      },
    ],
  },
  {
    id: "tour-afrique",
    theme: "monde",
    motif: "globe",
    kind: "quiz",
    media: "text",
    title: text("Tour d’Afrique", "Around Africa"),
    summary: text(
      "Fleuves, sommets, capitales et records : huit questions pour traverser le continent.",
      "Rivers, peaks, capitals and records: eight questions to cross the continent.",
    ),
    questions: [
      {
        text: text(
          "Quel est le plus haut sommet d’Afrique ?",
          "What is the highest peak in Africa?",
        ),
        choices: [
          text("Le mont Kenya", "Mount Kenya"),
          text("Le Kilimandjaro", "Kilimanjaro"),
          text("Le mont Cameroun", "Mount Cameroon"),
          text("Le Toubkal", "Toubkal"),
        ],
        correct: 1,
        explanation: text(
          "Le Kilimandjaro, en Tanzanie, culmine à environ 5 895 mètres.",
          "Kilimanjaro, in Tanzania, rises to about 5,895 metres.",
        ),
      },
      {
        text: text(
          "Quel est le plus grand pays d’Afrique par sa superficie ?",
          "Which is the largest African country by area?",
        ),
        choices: [
          text("La RD Congo", "DR Congo"),
          text("Le Soudan", "Sudan"),
          text("L’Algérie", "Algeria"),
          text("La Libye", "Libya"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Quel est le pays le plus peuplé d’Afrique ?",
          "Which is the most populous country in Africa?",
        ),
        choices: [
          text("L’Égypte", "Egypt"),
          text("Le Nigeria", "Nigeria"),
          text("L’Éthiopie", "Ethiopia"),
          text("L’Afrique du Sud", "South Africa"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel fleuve traverse Bamako et Niamey ?",
          "Which river flows through Bamako and Niamey?",
        ),
        choices: [
          text("Le Sénégal", "The Senegal"),
          text("Le Niger", "The Niger"),
          text("La Volta", "The Volta"),
          text("Le Congo", "The Congo"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel est le plus grand lac d’Afrique ?",
          "What is the largest lake in Africa?",
        ),
        choices: [
          text("Le lac Tchad", "Lake Chad"),
          text("Le lac Tanganyika", "Lake Tanganyika"),
          text("Le lac Victoria", "Lake Victoria"),
          text("Le lac Malawi", "Lake Malawi"),
        ],
        correct: 2,
        explanation: text(
          "Le lac Victoria est partagé entre l’Ouganda, le Kenya et la Tanzanie.",
          "Lake Victoria is shared by Uganda, Kenya and Tanzania.",
        ),
      },
      {
        text: text(
          "Quelle est la capitale du Burkina Faso ?",
          "What is the capital of Burkina Faso?",
        ),
        choices: [
          text("Bobo-Dioulasso", "Bobo-Dioulasso"),
          text("Niamey", "Niamey"),
          text("Ouagadougou", "Ouagadougou"),
          text("Bamako", "Bamako"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Entre quels pays se trouvent les chutes Victoria ?",
          "Between which countries are the Victoria Falls?",
        ),
        choices: [
          text("Kenya et Tanzanie", "Kenya and Tanzania"),
          text("Zambie et Zimbabwe", "Zambia and Zimbabwe"),
          text("Angola et Namibie", "Angola and Namibia"),
          text("Malawi et Mozambique", "Malawi and Mozambique"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quelle est la capitale de Madagascar ?",
          "What is the capital of Madagascar?",
        ),
        choices: [
          text("Antananarivo", "Antananarivo"),
          text("Toamasina", "Toamasina"),
          text("Moroni", "Moroni"),
          text("Port-Louis", "Port Louis"),
        ],
        correct: 0,
        explanation: text(
          "Moroni est la capitale des Comores et Port-Louis celle de Maurice.",
          "Moroni is the capital of the Comoros and Port Louis that of Mauritius.",
        ),
      },
    ],
  },
  {
    id: "histoire-inventions",
    theme: "monde",
    motif: "pyramid",
    kind: "quiz",
    media: "text",
    title: text("Histoire et inventions", "History and inventions"),
    summary: text(
      "Des royaumes africains au Web : huit dates et inventions qui ont changé le monde.",
      "From African kingdoms to the Web: eight dates and inventions that changed the world.",
    ),
    questions: [
      {
        text: text(
          "De quel royaume Abomey était-elle la capitale ?",
          "Abomey was the capital of which kingdom?",
        ),
        choices: [
          text("Le royaume du Danhomè", "The Kingdom of Dahomey"),
          text("L’empire du Mali", "The Mali Empire"),
          text("Le royaume ashanti", "The Ashanti Kingdom"),
          text("Le royaume du Kongo", "The Kingdom of Kongo"),
        ],
        correct: 0,
        explanation: text(
          "Les palais royaux d’Abomey sont inscrits au patrimoine mondial de l’UNESCO.",
          "The Royal Palaces of Abomey are a UNESCO World Heritage Site.",
        ),
      },
      {
        text: text(
          "Quelle ville du Mali est célèbre pour ses manuscrits anciens ?",
          "Which city in Mali is famous for its ancient manuscripts?",
        ),
        choices: [
          text("Ségou", "Ségou"),
          text("Tombouctou", "Timbuktu"),
          text("Kayes", "Kayes"),
          text("Sikasso", "Sikasso"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Dans quel pays se trouvent les pyramides de Gizeh ?",
          "In which country are the pyramids of Giza?",
        ),
        choices: [
          text("Soudan", "Sudan"),
          text("Égypte", "Egypt"),
          text("Mexique", "Mexico"),
          text("Libye", "Libya"),
        ],
        correct: 1,
        explanation: text(
          "Le Soudan compte pourtant plus de pyramides que l’Égypte, notamment à Méroé.",
          "Sudan actually has more pyramids than Egypt, notably at Meroë.",
        ),
      },
      {
        text: text(
          "Qui a mis au point l’imprimerie à caractères mobiles en Europe, vers 1450 ?",
          "Who developed movable-type printing in Europe around 1450?",
        ),
        choices: [
          text("Léonard de Vinci", "Leonardo da Vinci"),
          text("Johannes Gutenberg", "Johannes Gutenberg"),
          text("Galilée", "Galileo"),
          text("Isaac Newton", "Isaac Newton"),
        ],
        correct: 1,
      },
      {
        text: text(
          "En quelle année le Bénin, alors Dahomey, est-il devenu indépendant ?",
          "In which year did Benin, then Dahomey, become independent?",
        ),
        choices: [
          text("1958", "1958"),
          text("1960", "1960"),
          text("1972", "1972"),
          text("1990", "1990"),
        ],
        correct: 1,
        explanation: text(
          "L’indépendance date du 1er août 1960, jour de la fête nationale.",
          "Independence dates from 1 August 1960, now the national day.",
        ),
      },
      {
        text: text(
          "Qui a posé le premier le pied sur la Lune, en 1969 ?",
          "Who first set foot on the Moon, in 1969?",
        ),
        choices: [
          text("Youri Gagarine", "Yuri Gagarin"),
          text("Buzz Aldrin", "Buzz Aldrin"),
          text("Neil Armstrong", "Neil Armstrong"),
          text("John Glenn", "John Glenn"),
        ],
        correct: 2,
      },
      {
        text: text(
          "En quelle année Nelson Mandela est-il devenu président de l’Afrique du Sud ?",
          "In which year did Nelson Mandela become president of South Africa?",
        ),
        choices: [
          text("1990", "1990"),
          text("1994", "1994"),
          text("1999", "1999"),
          text("1985", "1985"),
        ],
        correct: 1,
        explanation: text(
          "Libéré en 1990, il est élu en 1994 lors des premières élections multiraciales.",
          "Freed in 1990, he was elected in 1994 in the first multiracial elections.",
        ),
      },
      {
        text: text(
          "Qui a inventé le World Wide Web ?",
          "Who invented the World Wide Web?",
        ),
        choices: [
          text("Bill Gates", "Bill Gates"),
          text("Steve Jobs", "Steve Jobs"),
          text("Tim Berners-Lee", "Tim Berners-Lee"),
          text("Alan Turing", "Alan Turing"),
        ],
        correct: 2,
        explanation: text(
          "Il l’a conçu au CERN, près de Genève, entre 1989 et 1991.",
          "He designed it at CERN, near Geneva, between 1989 and 1991.",
        ),
      },
    ],
  },
  {
    id: "sciences-etonnantes",
    theme: "sciences",
    motif: "flask",
    kind: "quiz",
    media: "text",
    title: text("Sciences étonnantes", "Amazing science"),
    summary: text(
      "Le corps, l’espace, la chimie et les animaux : huit questions qui font réagir la salle.",
      "The body, space, chemistry and animals: eight questions that get the room talking.",
    ),
    questions: [
      {
        text: text(
          "Combien d’os compte le squelette d’un adulte ?",
          "How many bones are in an adult skeleton?",
        ),
        choices: [
          text("106", "106"),
          text("206", "206"),
          text("306", "306"),
          text("406", "406"),
        ],
        correct: 1,
        explanation: text(
          "Un nouveau-né en a davantage : certains os se soudent en grandissant.",
          "A newborn has more: some bones fuse as we grow.",
        ),
      },
      {
        text: text(
          "Quel est le plus grand organe du corps humain ?",
          "What is the largest organ of the human body?",
        ),
        choices: [
          text("Le foie", "The liver"),
          text("Les poumons", "The lungs"),
          text("La peau", "The skin"),
          text("Le cerveau", "The brain"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Combien de temps met la lumière du Soleil pour atteindre la Terre ?",
          "How long does sunlight take to reach Earth?",
        ),
        choices: [
          text("8 secondes", "8 seconds"),
          text("Environ 8 minutes", "About 8 minutes"),
          text("8 heures", "8 hours"),
          text("8 jours", "8 days"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel est le symbole chimique de l’or ?",
          "What is the chemical symbol for gold?",
        ),
        choices: [
          text("Or", "Go"),
          text("Ag", "Ag"),
          text("Au", "Au"),
          text("Gd", "Gd"),
        ],
        correct: 2,
        explanation: text(
          "Au vient du latin aurum. Ag, c’est l’argent.",
          "Au comes from the Latin aurum. Ag is silver.",
        ),
      },
      {
        text: text(
          "Quelle est la plus grosse planète du système solaire ?",
          "What is the largest planet in the solar system?",
        ),
        choices: [
          text("Saturne", "Saturn"),
          text("Jupiter", "Jupiter"),
          text("Neptune", "Neptune"),
          text("La Terre", "Earth"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel est le plus grand animal ayant jamais vécu sur Terre ?",
          "What is the largest animal that has ever lived on Earth?",
        ),
        choices: [
          text("Le diplodocus", "Diplodocus"),
          text("L’éléphant d’Afrique", "The African elephant"),
          text("La baleine bleue", "The blue whale"),
          text("Le mégalodon", "Megalodon"),
        ],
        correct: 2,
        explanation: text(
          "Elle peut dépasser 150 tonnes, bien plus que les plus lourds dinosaures connus.",
          "It can exceed 150 tonnes, far more than the heaviest known dinosaurs.",
        ),
      },
      {
        text: text(
          "Combien de pattes a une abeille ?",
          "How many legs does a bee have?",
        ),
        choices: [
          text("4", "4"),
          text("6", "6"),
          text("8", "8"),
          text("10", "10"),
        ],
        correct: 1,
        explanation: text(
          "Comme tous les insectes, elle en a six. L’araignée, elle, en a huit.",
          "Like every insect, it has six. A spider has eight.",
        ),
      },
      {
        text: text(
          "À quelle température l’eau bout-elle au niveau de la mer ?",
          "At what temperature does water boil at sea level?",
        ),
        choices: [
          text("90 °C", "90 °C"),
          text("100 °C", "100 °C"),
          text("120 °C", "120 °C"),
          text("80 °C", "80 °C"),
        ],
        correct: 1,
        explanation: text(
          "En altitude, l’air est moins dense et l’eau bout plus tôt.",
          "At altitude the air is thinner and water boils sooner.",
        ),
      },
    ],
  },
  {
    id: "planete-climat",
    theme: "sciences",
    motif: "leaf",
    kind: "quiz",
    media: "text",
    title: text("Planète et climat", "Planet and climate"),
    summary: text(
      "Six questions pour ouvrir un atelier sur l’environnement, l’énergie et les déchets.",
      "Six questions to open a workshop on the environment, energy and waste.",
    ),
    questions: [
      {
        text: text(
          "Quel gaz à effet de serre les activités humaines émettent-elles le plus ?",
          "Which greenhouse gas do human activities emit the most?",
        ),
        choices: [
          text("L’oxygène", "Oxygen"),
          text("Le dioxyde de carbone", "Carbon dioxide"),
          text("L’hélium", "Helium"),
          text("L’azote", "Nitrogen"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Laquelle de ces énergies est renouvelable ?",
          "Which of these energy sources is renewable?",
        ),
        choices: [
          text("Le charbon", "Coal"),
          text("Le gaz naturel", "Natural gas"),
          text("Le solaire", "Solar"),
          text("Le pétrole", "Oil"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Combien de temps met une bouteille en plastique à se dégrader dans la nature ?",
          "How long does a plastic bottle take to break down in nature?",
        ),
        choices: [
          text("Quelques semaines", "A few weeks"),
          text("Environ un an", "About a year"),
          text("Une dizaine d’années", "About ten years"),
          text("Plusieurs siècles", "Several centuries"),
        ],
        correct: 3,
        explanation: text(
          "Elle se fragmente en microplastiques bien avant de disparaître.",
          "It breaks into microplastics long before it disappears.",
        ),
      },
      {
        text: text(
          "Quelle est la plus grande forêt tropicale du monde ?",
          "What is the largest tropical forest in the world?",
        ),
        choices: [
          text("La forêt du bassin du Congo", "The Congo Basin forest"),
          text("L’Amazonie", "The Amazon"),
          text("La forêt de Bornéo", "The Borneo forest"),
          text("La forêt de Taï", "The Taï forest"),
        ],
        correct: 1,
        explanation: text(
          "La forêt du bassin du Congo arrive en deuxième position.",
          "The Congo Basin forest comes second.",
        ),
      },
      {
        text: text(
          "Quelle couche de l’atmosphère nous protège des rayons ultraviolets ?",
          "Which layer of the atmosphere protects us from ultraviolet rays?",
        ),
        choices: [
          text("La couche d’ozone", "The ozone layer"),
          text("Les nuages", "The clouds"),
          text("La couche de carbone", "The carbon layer"),
          text("L’ionosphère", "The ionosphere"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Quel geste économise le plus d’eau au quotidien ?",
          "Which everyday habit saves the most water?",
        ),
        choices: [
          text(
            "Prendre un bain plutôt qu’une douche",
            "Taking a bath instead of a shower",
          ),
          text(
            "Laisser couler l’eau en se brossant les dents",
            "Leaving the tap running while brushing",
          ),
          text("Prendre une douche courte", "Taking a short shower"),
          text(
            "Laver la vaisselle à l’eau courante",
            "Washing dishes under running water",
          ),
        ],
        correct: 2,
      },
    ],
  },
  {
    id: "musiques-arts",
    theme: "culture",
    motif: "music",
    kind: "quiz",
    media: "text",
    title: text("Musiques et arts d’Afrique", "Music and arts of Africa"),
    summary: text(
      "Artistes, instruments et festivals : huit questions pour une soirée ou un atelier culturel.",
      "Artists, instruments and festivals: eight questions for an evening or a cultural workshop.",
    ),
    questions: [
      {
        text: text(
          "De quel pays Angélique Kidjo est-elle originaire ?",
          "Which country is Angélique Kidjo from?",
        ),
        choices: [
          text("Togo", "Togo"),
          text("Bénin", "Benin"),
          text("Cameroun", "Cameroon"),
          text("Mali", "Mali"),
        ],
        correct: 1,
        explanation: text(
          "Née à Ouidah, elle a remporté plusieurs Grammy Awards.",
          "Born in Ouidah, she has won several Grammy Awards.",
        ),
      },
      {
        text: text(
          "Quel musicien nigérian est considéré comme le créateur de l’afrobeat ?",
          "Which Nigerian musician is considered the creator of Afrobeat?",
        ),
        choices: [
          text("Burna Boy", "Burna Boy"),
          text("King Sunny Adé", "King Sunny Adé"),
          text("Fela Kuti", "Fela Kuti"),
          text("Wizkid", "Wizkid"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Quel instrument mandingue compte traditionnellement 21 cordes ?",
          "Which Mandinka instrument traditionally has 21 strings?",
        ),
        choices: [
          text("La kora", "The kora"),
          text("Le balafon", "The balafon"),
          text("Le djembé", "The djembe"),
          text("Le ngoni", "The ngoni"),
        ],
        correct: 0,
        explanation: text(
          "Le balafon est un xylophone et le djembé un tambour.",
          "The balafon is a xylophone and the djembe a drum.",
        ),
      },
      {
        text: text(
          "Dans quelle ville se tient le Fespaco, festival panafricain de cinéma ?",
          "In which city is FESPACO, the pan-African film festival, held?",
        ),
        choices: [
          text("Dakar", "Dakar"),
          text("Ouagadougou", "Ouagadougou"),
          text("Abidjan", "Abidjan"),
          text("Lagos", "Lagos"),
        ],
        correct: 1,
        explanation: text(
          "Son grand prix s’appelle l’Étalon de Yennenga.",
          "Its top prize is called the Golden Stallion of Yennenga.",
        ),
      },
      {
        text: text(
          "Quelle chanteuse sud-africaine était surnommée « Mama Africa » ?",
          "Which South African singer was nicknamed “Mama Africa”?",
        ),
        choices: [
          text("Brenda Fassie", "Brenda Fassie"),
          text("Miriam Makeba", "Miriam Makeba"),
          text("Yvonne Chaka Chaka", "Yvonne Chaka Chaka"),
          text("Cesária Évora", "Cesária Évora"),
        ],
        correct: 1,
      },
      {
        text: text(
          "De quel pays vient Youssou N’Dour ?",
          "Which country is Youssou N’Dour from?",
        ),
        choices: [
          text("Sénégal", "Senegal"),
          text("Guinée", "Guinea"),
          text("Gambie", "Gambia"),
          text("Mali", "Mali"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Quelle musique a été inscrite au patrimoine immatériel de l’UNESCO en 2021 ?",
          "Which music was added to UNESCO’s intangible heritage list in 2021?",
        ),
        choices: [
          text("Le highlife", "Highlife"),
          text("La rumba congolaise", "Congolese rumba"),
          text("Le makossa", "Makossa"),
          text("Le mbalax", "Mbalax"),
        ],
        correct: 1,
        explanation: text(
          "L’inscription a été portée ensemble par la RD Congo et la République du Congo.",
          "The listing was submitted jointly by DR Congo and the Republic of the Congo.",
        ),
      },
      {
        text: text(
          "Le coupé-décalé est d’abord associé à quel pays ?",
          "Coupé-décalé is first associated with which country?",
        ),
        choices: [
          text("Côte d’Ivoire", "Côte d’Ivoire"),
          text("Cameroun", "Cameroon"),
          text("Ghana", "Ghana"),
          text("Congo", "Congo"),
        ],
        correct: 0,
      },
    ],
  },
  {
    id: "sport-records",
    theme: "culture",
    motif: "ball",
    kind: "quiz",
    media: "text",
    title: text("Sport et records", "Sport and records"),
    summary: text(
      "Football, athlétisme, basket et Jeux olympiques : huit questions pour les passionnés comme pour les autres.",
      "Football, athletics, basketball and the Olympics: eight questions for fans and everyone else.",
    ),
    questions: [
      {
        text: text(
          "Combien de joueurs une équipe de football aligne-t-elle sur le terrain ?",
          "How many players does a football team field?",
        ),
        choices: [
          text("9", "9"),
          text("10", "10"),
          text("11", "11"),
          text("12", "12"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Quelle est la distance officielle d’un marathon ?",
          "What is the official distance of a marathon?",
        ),
        choices: [
          text("40 km", "40 km"),
          text("42,195 km", "42.195 km"),
          text("45 km", "45 km"),
          text("50 km", "50 km"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel pays a remporté la Coupe d’Afrique des nations jouée en 2024 ?",
          "Which country won the Africa Cup of Nations played in 2024?",
        ),
        choices: [
          text("Nigeria", "Nigeria"),
          text("Sénégal", "Senegal"),
          text("Côte d’Ivoire", "Côte d’Ivoire"),
          text("Maroc", "Morocco"),
        ],
        correct: 2,
        explanation: text(
          "Pays hôte, la Côte d’Ivoire a battu le Nigeria en finale.",
          "As hosts, Côte d’Ivoire beat Nigeria in the final.",
        ),
      },
      {
        text: text(
          "Quel est le record du monde du 100 mètres masculin ?",
          "What is the men’s 100 metres world record?",
        ),
        choices: [
          text("9,58 s", "9.58 s"),
          text("9,69 s", "9.69 s"),
          text("9,79 s", "9.79 s"),
          text("10,02 s", "10.02 s"),
        ],
        correct: 0,
        explanation: text(
          "Usain Bolt l’a établi à Berlin en 2009.",
          "Usain Bolt set it in Berlin in 2009.",
        ),
      },
      {
        text: text(
          "Combien de points vaut un panier marqué derrière la ligne à trois points ?",
          "How many points is a basket scored from behind the three-point line worth?",
        ),
        choices: [
          text("1", "1"),
          text("2", "2"),
          text("3", "3"),
          text("4", "4"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Combien d’anneaux compte le symbole olympique ?",
          "How many rings are in the Olympic symbol?",
        ),
        choices: [
          text("4", "4"),
          text("5", "5"),
          text("6", "6"),
          text("7", "7"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Sur quelle surface se joue le tournoi de Roland-Garros ?",
          "On which surface is the French Open played?",
        ),
        choices: [
          text("Gazon", "Grass"),
          text("Dur", "Hard court"),
          text("Terre battue", "Clay"),
          text("Moquette", "Carpet"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Qui a été le premier joueur africain à remporter le Ballon d’or ?",
          "Who was the first African player to win the Ballon d’Or?",
        ),
        choices: [
          text("Samuel Eto’o", "Samuel Eto’o"),
          text("Didier Drogba", "Didier Drogba"),
          text("George Weah", "George Weah"),
          text("Roger Milla", "Roger Milla"),
        ],
        correct: 2,
        explanation: text(
          "Le Libérien l’a reçu en 1995, avant de devenir président de son pays.",
          "The Liberian won it in 1995, before becoming his country’s president.",
        ),
      },
    ],
  },
  {
    id: "mots-expressions",
    theme: "culture",
    motif: "speech",
    kind: "quiz",
    media: "text",
    title: text("Mots et expressions", "Words and idioms"),
    summary: text(
      "Expressions imagées, orthographe et vocabulaire : huit questions pour jouer avec la langue française.",
      "Idioms, spelling and vocabulary: eight questions to play with the French language.",
    ),
    questions: [
      {
        text: text(
          "Que veut dire « poser un lapin » ?",
          "What does the French idiom « poser un lapin » mean?",
        ),
        choices: [
          text("Offrir un cadeau", "To give a present"),
          text("Ne pas venir à un rendez-vous", "To stand someone up"),
          text("Partir en courant", "To run away"),
          text("Raconter une blague", "To tell a joke"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Que veut dire « avoir le cafard » ?",
          "What does « avoir le cafard » mean?",
        ),
        choices: [
          text("Être triste", "To feel down"),
          text("Avoir peur", "To be scared"),
          text("Avoir faim", "To be hungry"),
          text("Être en retard", "To be late"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Que veut dire « mettre la main à la pâte » ?",
          "What does « mettre la main à la pâte » mean?",
        ),
        choices: [
          text("Faire la cuisine", "To cook"),
          text("Voler quelque chose", "To steal something"),
          text("Participer au travail", "To pitch in"),
          text("Se salir", "To get dirty"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Quel est le pluriel de « cheval » ?",
          "What is the plural of « cheval » (horse)?",
        ),
        choices: [
          text("Chevals", "Chevals"),
          text("Chevaux", "Chevaux"),
          text("Chevails", "Chevails"),
          text("Chevaus", "Chevaus"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel mot est bien orthographié ?",
          "Which word is spelled correctly?",
        ),
        choices: [
          text("Dévellopement", "Dévellopement"),
          text("Développement", "Développement"),
          text("Dévelopement", "Dévelopement"),
          text("Developpemant", "Developpemant"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Quel est le contraire de « généreux » ?",
          "What is the opposite of « généreux » (generous)?",
        ),
        choices: [
          text("Avare", "Avare (stingy)"),
          text("Riche", "Riche (rich)"),
          text("Gentil", "Gentil (kind)"),
          text("Timide", "Timide (shy)"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Que veut dire « coûter les yeux de la tête » ?",
          "What does « coûter les yeux de la tête » mean?",
        ),
        choices: [
          text("Être très cher", "To cost an arm and a leg"),
          text("Faire mal aux yeux", "To hurt the eyes"),
          text("Être introuvable", "To be impossible to find"),
          text("Être très beau", "To be very beautiful"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Quel mot est un synonyme de « rapide » ?",
          "Which word is a synonym of « rapide » (fast)?",
        ),
        choices: [
          text("Lent", "Lent"),
          text("Véloce", "Véloce"),
          text("Lourd", "Lourd"),
          text("Calme", "Calme"),
        ],
        correct: 1,
      },
    ],
  },
  {
    id: "gestes-qui-sauvent",
    theme: "prevention",
    motif: "heart",
    kind: "quiz",
    media: "text",
    title: text("Gestes qui sauvent", "Life-saving actions"),
    summary: text(
      "Six questions de premiers secours pour une sensibilisation. Adaptez les numéros d’urgence à votre pays.",
      "Six first-aid questions for an awareness session. Adapt emergency numbers to your country.",
    ),
    questions: [
      {
        text: text(
          "Face à un accident, quelle est la première chose à faire ?",
          "At the scene of an accident, what comes first?",
        ),
        choices: [
          text("Déplacer la victime", "Move the victim"),
          text(
            "Protéger la zone et soi-même",
            "Make the area and yourself safe",
          ),
          text("Donner à boire", "Give a drink"),
          text("Prendre une photo", "Take a picture"),
        ],
        correct: 1,
        explanation: text(
          "On retient l’ordre : protéger, alerter, secourir.",
          "Remember the order: protect, alert, help.",
        ),
      },
      {
        text: text(
          "Une personne est inconsciente mais respire. Que faire ?",
          "Someone is unconscious but breathing. What do you do?",
        ),
        choices: [
          text(
            "La mettre en position latérale de sécurité",
            "Put them in the recovery position",
          ),
          text("Lui donner de l’eau", "Give them water"),
          text("La laisser sur le dos", "Leave them on their back"),
          text("La secouer fort", "Shake them hard"),
        ],
        correct: 0,
        explanation: text(
          "Sur le côté, les voies respiratoires restent dégagées. Alertez ensuite les secours.",
          "On their side, the airway stays clear. Then call for help.",
        ),
      },
      {
        text: text(
          "À quel rythme fait-on les compressions thoraciques chez l’adulte ?",
          "At what rate are chest compressions given to an adult?",
        ),
        choices: [
          text("30 à 50 par minute", "30 to 50 per minute"),
          text("60 à 80 par minute", "60 to 80 per minute"),
          text("100 à 120 par minute", "100 to 120 per minute"),
          text("150 à 180 par minute", "150 to 180 per minute"),
        ],
        correct: 2,
      },
      {
        text: text(
          "Que faire en premier sur une brûlure légère ?",
          "What should you do first for a minor burn?",
        ),
        choices: [
          text("Mettre du beurre", "Apply butter"),
          text(
            "La refroidir à l’eau tempérée plusieurs minutes",
            "Cool it with lukewarm water for several minutes",
          ),
          text("Percer les cloques", "Pop the blisters"),
          text("Poser de la glace directement", "Put ice straight on it"),
        ],
        correct: 1,
      },
      {
        text: text(
          "Une plaie saigne abondamment. Quel est le bon réflexe ?",
          "A wound is bleeding heavily. What is the right reflex?",
        ),
        choices: [
          text("Appuyer fortement sur la plaie", "Press firmly on the wound"),
          text("La laver longuement", "Wash it at length"),
          text("Attendre que ça s’arrête", "Wait for it to stop"),
          text("Faire boire la victime", "Give the victim a drink"),
        ],
        correct: 0,
      },
      {
        text: text(
          "Qui peut utiliser un défibrillateur automatisé externe ?",
          "Who may use an automated external defibrillator?",
        ),
        choices: [
          text("Seulement un médecin", "Only a doctor"),
          text("Seulement un pompier", "Only a firefighter"),
          text("Tout le monde", "Anyone"),
          text(
            "Personne sans formation certifiée",
            "Nobody without certified training",
          ),
        ],
        correct: 2,
        explanation: text(
          "L’appareil guide à voix haute et ne délivre un choc que si nécessaire.",
          "The device talks you through and only shocks when needed.",
        ),
      },
    ],
  },
];
