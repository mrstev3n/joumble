import { text, type QuizTemplate } from "./template-types.ts";

const whichAnimal = text("Quel est cet animal ?", "What is this animal?");
const whichCountry = text(
  "Dans quel pays se trouve ce lieu ?",
  "In which country is this place?",
);

/**
 * Photo quizzes. Each photo was chosen on Wikimedia Commons by Joumble: real
 * photos under a free licence, credited under the image. The Worker imports
 * them into the organizer's quiz space when the template is used, as the
 * editor's image search does.
 */
export const photoQuizTemplates: QuizTemplate[] = [
  {
    id: "animaux-afrique-photos",
    theme: "sciences",
    motif: "paw",
    kind: "quiz",
    media: "images",
    title: text("Animaux d’Afrique en photos", "African animals in photos"),
    summary: text(
      "Huit photos d’animaux rares ou surprenants à reconnaître sur grand écran.",
      "Eight photos of rare or surprising animals to recognise on the big screen.",
    ),
    questions: [
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:54371344",
          credit: "Melvin TOULLEC · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Animal brun aux pattes rayées de blanc, dans un feuillage vert",
          "Brown animal with white-striped legs in green foliage",
        ),
        choices: [
          text("Un zèbre", "A zebra"),
          text("Un okapi", "An okapi"),
          text("Une antilope bongo", "A bongo antelope"),
          text("Un tapir", "A tapir"),
        ],
        correct: 1,
        explanation: text(
          "Malgré ses rayures, l’okapi est un proche parent de la girafe. Il vit dans les forêts de la RD Congo.",
          "Despite its stripes, the okapi is a close relative of the giraffe. It lives in the forests of DR Congo.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:53722091",
          credit: "A.Savin · Wikimedia Commons · FAL",
        },
        alt: text(
          "Grand oiseau gris au bec énorme en forme de sabot",
          "Large grey bird with a huge clog-shaped bill",
        ),
        choices: [
          text("Un pélican", "A pelican"),
          text("Un marabout", "A marabou stork"),
          text("Un bec-en-sabot", "A shoebill"),
          text("Un héron", "A heron"),
        ],
        correct: 2,
        explanation: text(
          "Il vit dans les marais d’Afrique de l’Est et peut rester immobile des heures pour pêcher.",
          "It lives in East African swamps and can stand still for hours to fish.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:59312626",
          credit: "Anass ERRIHANI · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Petit renard couleur sable aux très grandes oreilles",
          "Small sand-coloured fox with very large ears",
        ),
        choices: [
          text("Un chacal", "A jackal"),
          text("Un fennec", "A fennec fox"),
          text("Un caracal", "A caracal"),
          text("Un suricate", "A meerkat"),
        ],
        correct: 1,
        explanation: text(
          "Ses grandes oreilles l’aident à évacuer la chaleur du Sahara.",
          "Its large ears help it shed the heat of the Sahara.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:158840774",
          credit: "Hobbyfotowiki · Wikimedia Commons · CC0",
        },
        alt: text(
          "Grand oiseau gris aux longues pattes, plumes noires dressées sur la tête",
          "Tall grey bird with long legs and black feathers raised on its head",
        ),
        choices: [
          text("Une grue couronnée", "A crowned crane"),
          text("Un messager sagittaire", "A secretary bird"),
          text("Une outarde", "A bustard"),
          text("Un aigle bateleur", "A bateleur eagle"),
        ],
        correct: 1,
        explanation: text(
          "Ce rapace chasse à pied et tue les serpents à coups de pattes.",
          "This bird of prey hunts on foot and kills snakes by kicking them.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:438429",
          credit: "Malene Thyssen · Wikimedia Commons · CC BY 2.5",
        },
        alt: text(
          "Singe au museau rouge vif bordé de bleu",
          "Monkey with a bright red muzzle edged with blue",
        ),
        choices: [
          text("Un babouin", "A baboon"),
          text("Un chimpanzé", "A chimpanzee"),
          text("Un mandrill", "A mandrill"),
          text("Un gorille", "A gorilla"),
        ],
        correct: 2,
        explanation: text(
          "Le mandrill vit dans les forêts du Gabon, du Cameroun et du Congo. C’est le plus grand des singes, grands singes mis à part.",
          "The mandrill lives in the forests of Gabon, Cameroon and Congo. It is the largest of all monkeys.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:37060053",
          credit: "Charles J. Sharp · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Canidé au pelage tacheté noir, brun et blanc, aux grandes oreilles rondes",
          "Canine with a black, brown and white mottled coat and large round ears",
        ),
        choices: [
          text("Une hyène", "A hyena"),
          text("Un lycaon", "An African wild dog"),
          text("Un chacal", "A jackal"),
          text("Un serval", "A serval"),
        ],
        correct: 1,
        explanation: text(
          "Aussi appelé chien sauvage d’Afrique, il chasse en meute et compte parmi les carnivores les plus menacés du continent.",
          "Also called the painted wolf, it hunts in packs and is among the continent’s most endangered carnivores.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:16320995",
          credit: "Purves, M. · Wikimedia Commons · CC BY-SA 3.0",
        },
        alt: text(
          "Reptile vert aux yeux mobiles agrippé à une branche",
          "Green reptile with swivelling eyes gripping a branch",
        ),
        choices: [
          text("Un iguane", "An iguana"),
          text("Un gecko", "A gecko"),
          text("Un caméléon", "A chameleon"),
          text("Un varan", "A monitor lizard"),
        ],
        correct: 2,
        explanation: text(
          "Celui-ci est un caméléon panthère, originaire de Madagascar, où vivent près de la moitié des espèces de caméléons.",
          "This one is a panther chameleon from Madagascar, home to nearly half of all chameleon species.",
        ),
      },
      {
        text: whichAnimal,
        photo: {
          image: "wikimedia:37065293",
          credit: "Charles J. Sharp · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Animal trapu au pelage gris, défenses recourbées et verrues sur le museau",
          "Stocky grey animal with curved tusks and warts on its snout",
        ),
        choices: [
          text("Un sanglier", "A wild boar"),
          text("Un phacochère", "A warthog"),
          text("Un tapir", "A tapir"),
          text("Un potamochère", "A red river hog"),
        ],
        correct: 1,
        explanation: text(
          "Il s’agenouille sur ses pattes avant pour brouter l’herbe rase de la savane.",
          "It kneels on its front legs to graze the short savannah grass.",
        ),
      },
    ],
  },
  {
    id: "merveilles-photos",
    theme: "monde",
    motif: "pyramid",
    kind: "quiz",
    media: "images",
    title: text(
      "Merveilles du monde en photos",
      "Wonders of the world in photos",
    ),
    summary: text(
      "Huit monuments et paysages célèbres, d’Afrique et d’ailleurs, à situer en photo.",
      "Eight famous monuments and landscapes, from Africa and beyond, to place from a photo.",
    ),
    questions: [
      {
        text: whichCountry,
        photo: {
          image: "wikimedia:123439848",
          credit:
            "Dr. Ondřej Havelka (cestovatel) · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Grande mosquée en terre crue hérissée de pièces de bois",
          "Large mud-brick mosque bristling with wooden beams",
        ),
        choices: [
          text("Niger", "Niger"),
          text("Mali", "Mali"),
          text("Burkina Faso", "Burkina Faso"),
          text("Mauritanie", "Mauritania"),
        ],
        correct: 1,
        explanation: text(
          "C’est la grande mosquée de Djenné, le plus grand édifice en terre crue du monde. Ses murs sont recrépis chaque année lors d’une fête.",
          "It is the Great Mosque of Djenné, the largest mud-brick building in the world. Its walls are replastered every year during a festival.",
        ),
      },
      {
        text: whichCountry,
        photo: {
          image: "wikimedia:28202879",
          credit: "Bernard Gagnon · Wikimedia Commons · CC BY-SA 3.0",
        },
        alt: text(
          "Église en forme de croix taillée dans la roche, vue d’en haut",
          "Cross-shaped church carved into the rock, seen from above",
        ),
        choices: [
          text("Égypte", "Egypt"),
          text("Soudan", "Sudan"),
          text("Éthiopie", "Ethiopia"),
          text("Érythrée", "Eritrea"),
        ],
        correct: 2,
        explanation: text(
          "Les églises de Lalibela ont été creusées d’un seul bloc dans la roche, il y a environ huit siècles.",
          "The churches of Lalibela were carved from a single block of rock about eight centuries ago.",
        ),
      },
      {
        text: text(
          "Comment s’appellent ces chutes ?",
          "What are these waterfalls called?",
        ),
        photo: {
          image: "wikimedia:150989117",
          credit: "Saraessop · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Large rideau de chutes d’eau avec un arc-en-ciel dans la brume",
          "Wide curtain of waterfalls with a rainbow in the mist",
        ),
        choices: [
          text("Les chutes du Niagara", "Niagara Falls"),
          text("Les chutes Victoria", "Victoria Falls"),
          text("Les chutes d’Iguazú", "Iguazú Falls"),
          text("Les chutes de Kalandula", "Kalandula Falls"),
        ],
        correct: 1,
        explanation: text(
          "Sur le Zambèze, entre la Zambie et le Zimbabwe. Leur nom local signifie « la fumée qui gronde ».",
          "On the Zambezi, between Zambia and Zimbabwe. Their local name means “the smoke that thunders”.",
        ),
      },
      {
        text: text(
          "Quel est ce sommet, derrière un troupeau d’éléphants ?",
          "What is this peak, behind a herd of elephants?",
        ),
        photo: {
          image: "wikimedia:154335815",
          credit: "Amoghavarsha · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Troupeau d’éléphants dans la savane devant une montagne au sommet enneigé",
          "Herd of elephants on the savannah in front of a snow-capped mountain",
        ),
        choices: [
          text("Le mont Kenya", "Mount Kenya"),
          text("Le Kilimandjaro", "Kilimanjaro"),
          text("Le mont Elgon", "Mount Elgon"),
          text("Le Ruwenzori", "The Rwenzori"),
        ],
        correct: 1,
        explanation: text(
          "La photo est prise au Kenya, dans le parc d’Amboseli, mais le Kilimandjaro se trouve en Tanzanie.",
          "The photo was taken in Kenya’s Amboseli park, but Kilimanjaro is in Tanzania.",
        ),
      },
      {
        text: whichCountry,
        photo: {
          image: "wikimedia:92090635",
          credit: "Vyacheslav Argenberg · Wikimedia Commons · CC BY 4.0",
        },
        alt: text(
          "Façade monumentale à colonnes sculptée dans une falaise de grès rose",
          "Monumental columned façade carved into a pink sandstone cliff",
        ),
        choices: [
          text("Jordanie", "Jordan"),
          text("Égypte", "Egypt"),
          text("Turquie", "Turkey"),
          text("Iran", "Iran"),
        ],
        correct: 0,
        explanation: text(
          "C’est le Trésor de Pétra, la cité des Nabatéens taillée dans la roche il y a environ deux mille ans.",
          "It is the Treasury of Petra, the Nabataean city carved into the rock about two thousand years ago.",
        ),
      },
      {
        text: whichCountry,
        photo: {
          image: "wikimedia:43170413",
          credit: "Diego Delso · Wikimedia Commons · CC BY-SA 4.0",
        },
        alt: text(
          "Cité de pierre en terrasses sur une crête, entourée de montagnes vertes",
          "Terraced stone city on a ridge, surrounded by green mountains",
        ),
        choices: [
          text("Bolivie", "Bolivia"),
          text("Pérou", "Peru"),
          text("Équateur", "Ecuador"),
          text("Mexique", "Mexico"),
        ],
        correct: 1,
        explanation: text(
          "Le Machu Picchu, cité inca du XVe siècle, perchée à environ 2 400 mètres dans les Andes.",
          "Machu Picchu, a 15th-century Inca city perched at about 2,400 metres in the Andes.",
        ),
      },
      {
        text: whichCountry,
        photo: {
          image: "wikimedia:8714732",
          credit: "Diego Delso · Wikimedia Commons · CC BY-SA 3.0",
        },
        alt: text(
          "Mausolée de marbre blanc à coupole, reflété dans un long bassin",
          "Domed white marble mausoleum reflected in a long pool",
        ),
        choices: [
          text("Pakistan", "Pakistan"),
          text("Iran", "Iran"),
          text("Inde", "India"),
          text("Turquie", "Turkey"),
        ],
        correct: 2,
        explanation: text(
          "Le Taj Mahal, à Agra, est un mausolée construit au XVIIe siècle par l’empereur Shah Jahan pour son épouse.",
          "The Taj Mahal in Agra is a mausoleum built in the 17th century by Emperor Shah Jahan for his wife.",
        ),
      },
      {
        text: whichCountry,
        photo: {
          image: "wikimedia:39661035",
          credit: "Severin.stalder · Wikimedia Commons · CC BY-SA 3.0",
        },
        alt: text(
          "Muraille crénelée et tour de guet sur des crêtes boisées au lever du soleil",
          "Crenellated wall and watchtower along wooded ridges at sunrise",
        ),
        choices: [
          text("Mongolie", "Mongolia"),
          text("Japon", "Japan"),
          text("Corée du Sud", "South Korea"),
          text("Chine", "China"),
        ],
        correct: 3,
        explanation: text(
          "La Grande Muraille de Chine s’étend sur des milliers de kilomètres, construite et reconstruite pendant plus de deux mille ans.",
          "The Great Wall of China stretches thousands of kilometres, built and rebuilt over more than two thousand years.",
        ),
      },
    ],
  },
];
