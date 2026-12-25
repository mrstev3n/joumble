import { parse, plainText, typeset, type Block } from "./markup.ts";

/**
 * Articles of the help center. Each states only what the product does today;
 * labels between « » are the exact labels of the interface. When a screen
 * changes, the article that names it changes in the same commit.
 */
export interface Article {
  slug: string;
  audience: "organizer" | "participant";
  title: { fr: string; en: string };
  summary: { fr: string; en: string };
  /** Words a reader may search for that the text does not contain. */
  keywords?: string;
  related?: string[];
  body: { fr: string; en: string };
}

const written: Article[] = [
  {
    slug: "creer-une-activite",
    audience: "organizer",
    title: { fr: "Créer une activité", en: "Create an activity" },
    summary: {
      fr: "Quiz ou défis, page vierge ou modèle : ce qu’est une activité et où la retrouver.",
      en: "Quiz or challenges, blank page or template: what an activity is and where to find it.",
    },
    keywords:
      "nouvelle activité brouillon modèle dupliquer archiver new draft template duplicate archive",
    related: ["preparer-un-quiz", "preparer-des-defis", "ouvrir-une-partie"],
    body: {
      fr: `
## Activité et partie {#activite-et-partie}
Une activité est le contenu que vous préparez : les questions d’un quiz ou la liste d’une série de défis. Une partie est une séance jouée avec un groupe, avec son propre code. Une même activité peut servir à autant de parties que vous voulez, et chaque partie garde la copie des règles qu’elle avait à sa création.

## Deux formats {#formats}
Avec un quiz, les questions s’affichent sur l’écran de la salle et chacun répond depuis son téléphone. Avec des défis, les participants réalisent un travail dans la salle, puis demandent votre validation ; vous accordez tout ou partie des points ou demandez de reprendre.

## Créer depuis une page vierge ou un modèle {#creer}
« Nouvelle activité » ouvre la fenêtre « Créer une activité ». « Créer un quiz » et « Créer des défis » ouvrent un éditeur vide. Un modèle crée votre propre copie, enregistrée tout de suite en brouillon ; l’original ne change pas. La page « Modèles » les présente en détail, avec des filtres par format et par présence d’images.

## Brouillons et enregistrement {#enregistrement}
Rien n’est écrit tant que vous ne choisissez pas « Enregistrer », en haut de l’éditeur, ou Ctrl+S (Cmd+S sur Mac). Une activité incomplète s’enregistre en brouillon. L’état s’affiche à côté, par exemple « Modifications non enregistrées », « Enregistré à 10:42 » ou « Échec de l’enregistrement ». Les flèches voisines annulent et rétablissent chaque modification, et supprimer une question ou un défi propose aussi d’annuler. Si vous quittez avec des changements en cours, l’éditeur demande « Enregistrer avant de quitter ? » et propose de les enregistrer, de garder un brouillon ou de « Quitter sans enregistrer ». Une copie reste sur l’appareil si la page se ferme avant l’enregistrement : à votre retour, l’éditeur propose « Reprendre mes modifications » ou « Garder la version enregistrée ».

## Retrouver ses activités {#retrouver}
La page « Activités » liste vos quiz et vos défis, avec des filtres d’état (en cours, prêtes, brouillons) et de format. Chaque ligne propose de reprendre ou modifier l’activité, de la dupliquer (la copie porte la mention « (copie) »), de l’archiver, de la supprimer tant qu’elle n’a jamais été jouée, ou de l’« Enregistrer comme modèle » avec un nom, un résumé, un thème et une couverture ; vos modèles s’affichent au-dessus du catalogue de la page « Modèles ». La recherche en haut de l’espace trouve aussi une activité par son titre.
`,
      en: `
## Activity and game {#activite-et-partie}
An activity is the content you prepare: the questions of a quiz or the list of a set of challenges. A game is one session played with a group, with its own code. The same activity can be used for as many games as you like, and each game keeps the copy of the rules it had when it was created.

## Two formats {#formats}
With a quiz, questions appear on the room’s screen and everyone answers from their phone. With challenges, participants do a piece of work in the room, then ask for your review; you award all or part of the points or ask for another attempt.

## Start from a blank page or a template {#creer}
“New activity” opens the “Create an activity” window. “Create a quiz” and “Create challenges” open an empty editor. A template creates your own copy, saved at once as a draft; the original does not change. The “Templates” page shows them in detail, with filters by format and by images.

## Drafts and saving {#enregistrement}
Nothing is written until you choose “Save”, at the top of the editor, or press Ctrl+S (Cmd+S on a Mac). An incomplete activity is saved as a draft. The state shows next to it, for example “Unsaved changes”, “Saved at 10:42” or “Saving failed”. The arrows beside it undo and redo each change, and deleting a question or a challenge also offers undo. If you leave with changes pending, the editor asks “Save before leaving?” and offers to save them, keep a draft or “Leave without saving”. A copy stays on the device if the page closes before saving: when you come back, the editor offers “Pick up my changes” or “Keep the saved version”.

## Find your activities {#retrouver}
The “Activities” page lists your quizzes and challenges, with filters by state (live, ready, drafts) and by format. Each row lets you resume or edit the activity, duplicate it (the copy is marked “(copy)”), archive it, delete it as long as it was never played, or “Save as a template” with a name, a summary, a theme and a cover; your templates show above the catalogue on the “Templates” page. The search at the top of the space also finds an activity by its title.
`,
    },
  },
  {
    slug: "preparer-un-quiz",
    audience: "organizer",
    title: { fr: "Préparer un quiz", en: "Prepare a quiz" },
    summary: {
      fr: "Questions, bonnes réponses, images, corrigé, rythme et jokers dans l’éditeur de quiz.",
      en: "Questions, correct answers, images, explanations, pace and jokers in the quiz editor.",
    },
    keywords:
      "question choix unique multiple vrai faux sondage vote ordre paires association réponse courte image carreaux flou indice 50/50 coup d'œil temps minuteur explication corrigé timer hint",
    related: [
      "creer-une-activite",
      "ouvrir-une-partie",
      "resultats-et-classement",
    ],
    body: {
      fr: `
## L’éditeur en un coup d’œil {#editeur}
À gauche, la liste des questions dans leur ordre de passage ; elle signale ce qui manque avant de jouer. Au centre, la question telle que la salle la verra : vous y écrivez l’énoncé et les réponses. À droite, les réglages de la question sélectionnée. Sur un petit écran, la liste devient une rangée de numéros et les réglages s’ouvrent par un bouton en bas. Pour changer l’ordre, faites glisser une question, ou sélectionnez-la et utilisez Alt avec les flèches. Les deux colonnes se replient et s’élargissent à la souris.

## Ajouter des questions {#ajouter}
« Ajouter une question » propose trois sources. « Nouvelle » ouvre une question vierge. « Depuis mes quiz » copie des questions de vos autres quiz du même espace, avec une recherche par mot, réponse ou titre. « Depuis un tableur » reçoit des lignes collées depuis Excel ou Google Sheets, ou un fichier CSV d’un mégaoctet au plus ; « Télécharger le modèle » donne un fichier déjà rempli, et les lignes fautives sont signalées par leur numéro.

## Aperçu {#apercu}
« Aperçu » replie les colonnes et montre les vrais écrans de la partie : l’écran de la salle, le téléphone et l’ordinateur ou la tablette. Vous choisissez le moment montré, question ou correction, et passez d’une question à l’autre avec les flèches du clavier. Échap revient à l’édition.

## Formats de question {#formats}
À la création d’une question, vous choisissez la réponse attendue, « Choix unique », « Choix multiples », « Vrai ou faux » ou « Sondage », puis la forme de la question, « Texte seul » ou « Avec une image », et celle des réponses, « Texte seul » ou « Avec des images ». Cochez « Bonne réponse » sur chaque bonne réponse. Une question a de deux à six choix. En choix multiples, il faut au moins deux bonnes réponses et au moins une mauvaise : un participant ne marque que s’il coche exactement toutes les bonnes réponses. « Points pour une bonne réponse » fait valoir la question de 1 à 10 points, 1 par défaut.

« Vrai ou faux » pose deux réponses déjà écrites, « Vrai » et « Faux », que vous pouvez reformuler ; il reste à cocher la bonne. Un « Sondage » n’a pas de bonne réponse : chacun vote, personne ne marque de points, et la correction montre à la salle et sur les téléphones la part de votes de chaque choix. Un sondage ne compte ni dans les séries ni pour les jokers.

« Remise en ordre » demande de replacer jusqu’à six éléments : écrivez-les dans le bon ordre, chaque téléphone les reçoit mélangés et chaque élément à sa place rapporte les points de la question. « Association de paires » fonctionne de même avec jusqu’à six paires écrites ligne à ligne : la colonne de droite arrive mélangée et chaque paire juste rapporte ses points. « Réponse courte » se joue au clavier du téléphone ; écrivez une ou plusieurs réponses acceptées, sans vous soucier des majuscules, des accents ni de la ponctuation, que Joumble ignore dans la comparaison.

## Images {#images}
Cliquez sur le cadre vide de la question ou déposez-y un fichier. Le sélecteur d’image a trois onglets : « Rechercher » dans des banques d’images libres, « Médiathèque » pour reprendre une image déjà importée, et « Importer » depuis votre appareil. Les images en PNG, JPEG ou WebP sont allégées automatiquement avant l’envoi, sans perte visible, et l’espace a un quota d’images. Pour une image trouvée en ligne, seuls les mots cherchés sont transmis ; l’image est copiée dans votre espace avec son origine (auteur, site, licence), montrée seulement une fois la question fermée. Vous choisissez de montrer l’image entière ou un recadrage centré au format 16:9. Écrivez un texte alternatif. La page « Médiathèque » rassemble toutes vos images.

## Affichage de l’image {#affichage-image}
Pour chaque question illustrée, « Affichage de l’image » règle la façon dont la salle la découvre : visible dès l’ouverture, cachée jusqu’à la correction, dévoilée par carreaux (grille de 3 × 3 ou de 5 × 5), ou floue puis nette. Le dévoilement suit le temps restant, si bien qu’une pause le fige. Dans tous les cas, l’image paraît entière à la correction. Le téléphone ne reçoit l’image que si elle est simplement visible.

## Corrigé {#corrige}
Le champ « Pourquoi cette réponse est-elle correcte ? » accompagne la correction sur la projection et sur les téléphones. Vous pouvez y joindre des images et une explication par choix. Un intitulé interne, jamais montré aux participants, aide à retrouver une question dans la liste.

## Rythme de la partie {#rythme}
Dans « Réglages », « Rythme de la partie » fixe le temps de réponse (1 à 600 secondes), la durée de la correction, la pause entre deux manches, le décompte initial et l’affichage final. La progression est manuelle (vous passez à la suite) ou automatique. Vous y réglez aussi le nombre de places (100 au plus), la taille du classement, l’admission de nouveaux participants en cours de partie et l’affichage du classement intermédiaire. Une question peut avoir son propre temps, réglé dans ses réglages ; « Rétablir tous les réglages hérités » annule ces exceptions.

## Joueur sur scène en direct {#partie-essai}
Dans le rythme de la partie, « Montrer en direct le choix du joueur sur scène » fait voir à la salle la réponse du participant que vous invitez sur scène pendant qu’il choisit. C’est utile pour apprendre le jeu à un groupe, et les scores comptent comme d’habitude.

Dans les mêmes réglages, « Musique du salon d’attente » choisit le morceau que l’écran de la salle joue pendant que les participants arrivent : Marimba, Guitare acoustique, Caña de Azúcar ou aucune. « Musique d’ambiance pendant la partie » enchaîne huit morceaux dans un ordre mélangé. La musique sort seulement de l’écran de la salle, s’efface pendant les cinq dernières secondes de chaque question et s’arrête avant le podium. Le bouton « Musique activée » de cet écran la coupe sans couper les sons du jeu.

## Séries et jokers {#jokers}
Dans « Réglages », « Activer les jokers » permet aux participants de gagner un joker toutes les trois bonnes réponses d’affilée, trois au plus en réserve. Une erreur ou une absence de réponse remet la série à zéro, et un participant joue un joker au plus par question. Vous choisissez les jokers proposés. L’indice affiche un texte que vous écrivez sous chaque question (200 caractères au plus). Le 50/50 retire la moitié des mauvaises réponses en en laissant toujours une. Le coup d’œil montre l’image pendant trois secondes sur le téléphone ; il n’est pas proposé quand l’image est déjà visible ou absente.

## Passer à la partie {#preparer}
« Préparer une partie » enregistre le quiz et crée une partie, que vous retrouvez dans « Parties ». Elle s’ouvre sur un résumé (code, questions, durée estimée) avec « Modifier » et « Ouvrir le salon » ; une partie se modifie sans toucher au quiz d’origine. La suite est décrite dans [Ouvrir une partie et projeter](/aide/ouvrir-une-partie).
`,
      en: `
## The editor at a glance {#editeur}
On the left, the list of questions in running order; it flags what is missing before playing. In the middle, the question as the room will see it: you write the question and its answers there. On the right, the settings of the selected question. On a small screen, the list becomes a row of numbers and the settings open from a button at the bottom. To reorder, drag a question, or select it and use Alt with the arrow keys. Both columns fold away and widen with the mouse.

## Add questions {#ajouter}
“Add a question” offers three sources. “New” opens a blank question. “From my quizzes” copies questions from your other quizzes in the same workspace, with a search by word, answer or title. “From a spreadsheet” takes rows pasted from Excel or Google Sheets, or a CSV file of one megabyte at most; “Download the template” gives a filled file, and faulty rows are reported by their number.

## Preview {#apercu}
“Preview” folds the columns and shows the real game screens: the room screen, the phone and the computer or tablet. You choose the moment shown, question or reveal, and move between questions with the arrow keys. Escape goes back to editing.

## Question formats {#formats}
When you create a question, you choose the expected answer, “Single choice”, “Multiple choice”, “True or false” or “Poll”, then the form of the question, “Text only” or “With an image”, and that of the answers, “Text only” or “With images”. Tick “Correct answer” on each correct option. A question has two to six options. With multiple choice, you need at least two correct answers and at least one wrong one: a participant scores only by ticking exactly all the correct answers. “Points for a correct answer” makes the question worth 1 to 10 points, 1 by default.

“True or false” comes with two answers already written, “True” and “False”, which you can reword; you then tick the correct one. A “Poll” has no correct answer: everyone votes, nobody scores, and the correction shows the room and the phones each choice’s share of the votes. A poll counts neither for streaks nor for jokers.

“Put in order” asks players to rearrange up to six items: write them in the right order, each phone gets them shuffled, and each item in its place earns the question’s points. “Match pairs” works the same way with up to six pairs written line by line: the right column arrives shuffled and each right pair earns its points. “Short answer” is typed on the phone; write one or more accepted answers without worrying about capitals, accents or punctuation, which Joumble ignores when comparing. “Word cloud” collects one word or short phrase per participant, with no correct answer or points; identical answers group together, rude words are left out and the room discovers the cloud at the reveal.

## Images {#images}
Click the empty frame of the question or drop a file on it. The image picker has three tabs: “Search” in free image banks, “Library” to reuse an image already imported, and “Upload” from your device. PNG, JPEG or WebP images are lightened automatically before sending, with no visible loss, and the space has an image quota. For an image found online, only the words you search are sent; the image is copied into your space with its origin (author, site, licence), shown only once the question is closed. You choose to show the whole image or a centered 16:9 crop. Write an alternative text. The “Media library” page gathers all your images.

## Image display {#affichage-image}
For each illustrated question, “Image display” sets how the room discovers it: visible from the start, hidden until the reveal, uncovered tile by tile (3 × 3 or 5 × 5 grid), or blurred then sharp. The uncovering follows the remaining time, so a pause freezes it. In every case the full image appears at the reveal. Phones receive the image only when it is simply visible.

## Explanation {#corrige}
The “Why is this answer correct?” field goes with the reveal on the projection and on phones. You can add images and an explanation per option. An internal label, never shown to participants, helps you find a question in the list.

## Game pace {#rythme}
In “Settings”, “Game pace” sets the answer time (1 to 600 seconds), the reveal duration, the break between rounds, the opening countdown and the final display. Progression is manual (you move on) or automatic. You also set the number of seats (100 at most), the leaderboard size, whether new participants can join during the game and whether the intermediate leaderboard shows. A question can have its own time, set in its settings; “Reset all to inherited settings” removes these exceptions.

## Stage player live {#partie-essai}
In the game pace, “Show the stage player’s choice live” lets the room see the answer of the participant you invite on stage while they choose. It helps teach the game to a group, and scores count as usual.

In the same settings, “Waiting room music” picks the track the room screen plays while participants arrive: Marimba, Acoustic guitar, Caña de Azúcar or none. “Background music during the game” plays eight tracks in shuffled order. Music only comes from the room screen, fades out over the last five seconds of each question and stops before the podium. The “Music on” button on that screen turns it off without silencing the game sounds.

## Streaks and jokers {#jokers}
In “Settings”, “Turn on jokers” lets participants earn a joker every three correct answers in a row, three at most in reserve. A wrong or missing answer resets the streak, and a participant plays one joker at most per question. You choose which jokers are offered. The hint shows a text you write under each question (200 characters at most). The 50/50 removes half of the wrong answers, always leaving one. The peek shows the image for three seconds on the phone; it is not offered when the image is already visible or missing.

## On to the game {#preparer}
“Prepare a game” saves the quiz and creates a game, which you find under “Games”. It opens on a summary (code, questions, estimated length) with “Edit” and “Open lobby”; a game can be edited without touching the original quiz. What comes next is in [Open a game and project it](/aide/ouvrir-une-partie).
`,
    },
  },
  {
    slug: "preparer-des-defis",
    audience: "organizer",
    title: { fr: "Préparer des défis", en: "Prepare challenges" },
    summary: {
      fr: "Consignes, points, durée, places et bonus de rapidité dans l’éditeur de défis.",
      en: "Instructions, points, duration, seats and speed bonus in the challenge editor.",
    },
    keywords:
      "défi consigne points bonus rapidité durée places challenge instructions speed bonus",
    related: ["creer-une-activite", "ouvrir-une-partie", "animer-des-defis"],
    body: {
      fr: `
## Écrire un défi {#ecrire}
Chaque défi a un titre et une consigne, que le participant lit sur son téléphone, et peut porter une image avec sa description. Une activité compte de 1 à 100 défis, et une consigne tient en 2 000 caractères.

## Preuve demandée {#preuve}
« Preuve demandée » fixe ce que le participant envoie. « Sur place » : il appuie sur « C’est fait » et vous vérifiez dans la salle. « Une photo » : il prend ou choisit une photo, réduite avant l’envoi, que vous voyez en validant. « Un texte » : il écrit sa réponse, 1 000 caractères au plus. Seul l’organisateur voit les preuves, effacées 30 jours après la partie. Mieux vaut demander une photo du résultat plutôt que des visages.

## Points {#points}
« Points maximum » fixe ce que vaut le défi, 10 points par défaut. En validant, vous accordez tout ou partie de ces points. Le total de l’activité, hors bonus, s’affiche au-dessus du défi.

## Réglages de l’activité {#reglages}
« Réglages » ouvre « Réglages de l’activité ». La description s’affiche sur l’écran d’accueil des participants. « Durée en minutes » fixe la durée de la partie, 30 minutes par défaut, et « Nombre de places » le nombre de participants, 100 au plus. Les parties déjà créées gardent leurs propres règles.

## Bonus de rapidité {#bonus}
« Activer le bonus de rapidité » ajoute +3, +2 et +1 point aux trois premiers envois d’un défi qui obtiennent ensuite tous les points. L’ordre retenu est celui de réception des envois, quel que soit l’ordre dans lequel vous les validez. Un envoi refusé perd sa place dans cet ordre.

## Passer à la partie {#preparer}
« Préparer une partie » enregistre l’activité, crée la partie et ouvre sa console d’animation. Voir [Ouvrir une partie et projeter](/aide/ouvrir-une-partie).
`,
      en: `
## Write a challenge {#ecrire}
Each challenge has a title and instructions, which the participant reads on their phone, and can carry an image with its description. An activity has 1 to 100 challenges, and instructions fit in 2,000 characters.

## Proof required {#preuve}
“Proof required” sets what the participant sends. “On site”: they tap “Done” and you check in the room. “A photo”: they take or pick a photo, shrunk before sending, which you see when reviewing. “A text”: they write an answer, 1,000 characters at most. Only the organizer sees proofs, erased 30 days after the game. Ask for a photo of the result rather than of faces.

## Points {#points}
“Maximum points” sets what the challenge is worth, 10 points by default. When reviewing, you award all or part of these points. The activity total, before bonus, shows above the challenge.

## Activity settings {#reglages}
“Settings” opens “Activity settings”. The description shows on the participants’ welcome screen. “Duration in minutes” sets the game length, 30 minutes by default, and “Participant limit” the number of participants, 100 at most. Games already created keep their own rules.

## Speed bonus {#bonus}
“Enable the speed bonus” adds +3, +2 and +1 points to the first three submissions of a challenge that then receive all the points. The order kept is the order in which submissions arrived, whatever order you review them in. A rejected submission loses its place in that order.

## On to the game {#preparer}
“Prepare a game” saves the activity, creates the game and opens its hosting console. See [Open a game and project it](/aide/ouvrir-une-partie).
`,
    },
  },
  {
    slug: "ouvrir-une-partie",
    audience: "organizer",
    title: {
      fr: "Ouvrir une partie et projeter l’écran",
      en: "Open a game and project the screen",
    },
    summary: {
      fr: "Salon, code, QR code, projection de la salle et appairage de l’écran du quiz.",
      en: "Lobby, code, QR code, room projection and pairing the quiz screen.",
    },
    keywords:
      "salon lobby code qr projection écran vidéoprojecteur appairage inviter lien designated screen invite",
    related: ["animer-un-quiz", "animer-des-defis", "rejoindre-une-partie"],
    body: {
      fr: `
## Le salon {#salon}
Une partie commence au salon : les participants entrent avec le code et attendent le départ. Pour des défis, la console propose « Ouvrir le salon », puis « Démarrer la partie ». Pour un quiz, la page de préparation propose « Ouvrir le salon ». Ce geste fige les questions, les corrigés, les images, l’ordre et les règles de la partie ; le quiz d’origine reste modifiable pour les parties suivantes.

## Inviter la salle {#inviter}
Au salon et pendant la partie, la console affiche le code, un QR code et le lien de participation, avec « Copier le lien ». Les participants n’ont pas de compte à créer : ils scannent le QR code ou saisissent le code sur la page Rejoindre de Joumble.

## Projeter les défis {#projection-defis}
« Ouvrir la projection » ouvre l’écran de la salle dans un nouvel onglet. Faites glisser cet onglet sur le vidéoprojecteur et passez-le en plein écran. Il montre l’invitation, puis le classement, le podium et le minuteur. Il ne comporte aucune commande.

## Projeter le quiz {#projection-quiz}
Pour le quiz, la projection joue un rôle dans la partie : c’est elle qui affiche les questions et joue les sons de la salle. « Ouvrir la projection désignée » ouvre une fenêtre et la relie à votre console. Tant qu’elle n’est pas connectée, « Démarrer le quiz » et « Reprendre la phase » restent indisponibles, et la console l’écrit. Si la liaison échoue (fenêtre bloquée ou fermée), recommencez depuis la console. « Vue publique seule » ouvre une projection sans la relier, par exemple pour un second écran.

## Le son de la salle {#son}
La projection reste muette tant que personne ne l’active. Le bouton de son se trouve sur l’écran projeté ; le choix est retenu sur cet appareil.
`,
      en: `
## The lobby {#salon}
A game starts in the lobby: participants come in with the code and wait for the start. For challenges, the console offers “Open lobby”, then “Start game”. For a quiz, the preparation page offers “Open lobby”. This freezes the game’s questions, explanations, images, order and rules; the original quiz stays editable for later games.

## Invite the room {#inviter}
In the lobby and during the game, the console shows the code, a QR code and the join link, with “Copy link”. Participants have no account to create: they scan the QR code or type the code on Joumble’s Join page.

## Project challenges {#projection-defis}
“Open projection” opens the room screen in a new tab. Drag that tab onto the projector and make it full screen. It shows the invitation, then the leaderboard, the podium and the timer. It has no controls.

## Project the quiz {#projection-quiz}
For the quiz, the projection takes part in the game: it shows the questions and plays the room’s sounds. “Open designated projection” opens a window and links it to your console. Until it is connected, “Start quiz” and “Resume this phase” are unavailable, and the console says so. If linking fails (window blocked or closed), try again from the console. “Public view only” opens a projection without linking it, for instance for a second screen.

## Room sound {#son}
The projection stays silent until someone turns sound on. The sound button is on the projected screen; the choice is kept on that device.
`,
    },
  },
  {
    slug: "animer-un-quiz",
    audience: "organizer",
    title: { fr: "Animer un quiz en direct", en: "Host a live quiz" },
    summary: {
      fr: "Démarrer, mettre en pause, fermer les réponses, passer à la suite, mettre un participant sur scène.",
      en: "Start, pause, close answers, continue, put a participant on stage.",
    },
    keywords:
      "console pause annuler question scène exclure admissions conduite maintien stage exclude",
    related: [
      "ouvrir-une-partie",
      "resultats-et-classement",
      "doublons-et-reprises",
    ],
    body: {
      fr: `
## La console {#console}
La console réunit l’aperçu de la partie, les participants, les réponses et le corrigé. L’action qui fait avancer la partie reste au même endroit, en haut, avec le minuteur. Si quelqu’un d’autre conduit la partie depuis un autre appareil et que vous en avez le droit, « Prendre la conduite » vous la confie.

## Le déroulé {#deroule}
« Démarrer le quiz » lance le décompte puis la première question. Chaque question passe par la réponse, la correction et, si elle est réglée, une pause avant la suivante. En progression manuelle, « Passer à la suite » avance ; en progression automatique, la partie avance seule. « Fermer les réponses » arrête la question avant la fin du temps et montre la correction à tous.

## Pause et maintien {#pause}
« Pause » fige le temps pour tout le monde ; les téléphones affichent une pause commune et aucune réponse n’est acceptée. « Reprendre la phase » repart d’où vous étiez. « Maintenir la correction » ou « Maintenir les résultats » garde l’écran affiché aussi longtemps que nécessaire, jusqu’à « Libérer le maintien ».

## Annuler une question ou arrêter {#annuler}
« Annuler cette question » la retire du score et du départage, par exemple après une erreur dans l’énoncé. « Arrêter le quiz » termine la partie ; seules les manches déjà révélées comptent. Ces deux gestes demandent une confirmation.

## Les participants {#participants}
L’onglet « Participants » liste la salle. « Fermer les nouvelles admissions » empêche de nouvelles entrées, « Ouvrir les nouvelles admissions » les rouvre. « Exclure » retire une personne et l’empêche de revenir. La console signale aussi les doublons et les demandes de reprise : voir [Doublons et reprises](/aide/doublons-et-reprises).

## Participant sur scène {#scene}
« Mettre sur scène » invite un participant, un seul à la fois, à apparaître sur la projection. Il accepte ou refuse depuis son téléphone. La salle voit son nom, son avatar et sa place ; pendant la question, elle lit seulement qu’il a répondu, et son choix paraît à la correction, sauf si le rythme de la partie le montre en direct. « Faire descendre de scène » le retire de la scène.
`,
      en: `
## The console {#console}
The console brings together the game overview, the participants, the answers and the explanation. The action that moves the game forward stays in the same place, at the top, with the timer. If someone else drives the game from another device and you have the right, “Take control” hands it to you.

## How it runs {#deroule}
“Start quiz” runs the countdown then the first question. Each question goes through answering, the reveal and, if set, a break before the next one. With manual progression, “Continue” moves on; with automatic progression, the game moves on by itself. “Close answers” ends the question before the time is up and shows the reveal to everyone.

## Pause and hold {#pause}
“Pause” freezes time for everyone; phones show a shared pause and no answer is accepted. “Resume this phase” picks up where you were. “Hold correction” or “Hold results” keeps the screen up as long as needed, until “Release hold”.

## Cancel a question or stop {#annuler}
“Cancel this question” removes it from the score and the tiebreak, for instance after a mistake in the question. “Stop quiz” ends the game; only rounds already revealed count. Both ask for confirmation.

## Participants {#participants}
The “Participants” tab lists the room. “Close new admissions” stops new entries, “Open new admissions” reopens them. “Exclude” removes a person and prevents them from coming back. The console also flags duplicates and seat recovery requests: see [Duplicates and recovery](/aide/doublons-et-reprises).

## Participant on stage {#scene}
“Put on stage” invites one participant at a time to appear on the projection. They accept or decline from their phone. The room sees their name, avatar and place; during the question it only reads that they answered, and their choice shows at the reveal, unless the game pace shows it live. “Take off stage” takes them off the stage.
`,
    },
  },
  {
    slug: "animer-des-defis",
    audience: "organizer",
    title: { fr: "Animer des défis", en: "Host challenges" },
    summary: {
      fr: "Valider, valider en partie ou refuser un envoi, écrire un retour, prolonger et publier les résultats.",
      en: "Accept, partly accept or reject a submission, write feedback, extend and publish results.",
    },
    keywords:
      "valider refuser validation retour privé prolonger ajouter du temps publier corrections review reject feedback extend publish",
    related: [
      "ouvrir-une-partie",
      "resultats-et-classement",
      "doublons-et-reprises",
    ],
    body: {
      fr: `
## Le déroulé {#deroule}
Une partie de défis passe par le salon, la partie en cours, les corrections et la fin. « Démarrer la partie » lance le minuteur. À la fin du temps, ou quand vous choisissez « Fermer les soumissions », plus aucun défi ne peut être envoyé et la partie passe aux corrections.

## Valider un envoi {#valider}
L’onglet « Validations » liste les demandes, avec la photo ou le texte envoyé en preuve. Pour chacune, indiquez les « Points accordés », de zéro au maximum du défi : accorder moins que le maximum vaut validation partielle. « Retour privé au participant » est facultatif (500 caractères au plus) et seul le participant le lit. « Valider » enregistre ; sur un envoi déjà validé, « Corriger » permet de revoir les points tant que les résultats ne sont pas publiés.

## Refuser un envoi {#refuser}
« Refuser » demande un motif, que le participant verra : trois motifs rapides sont proposés, ou vous écrivez le vôtre, puis « Refuser le défi ». Le participant peut renvoyer le défi tant que la partie est en cours. Un envoi refusé ne peut plus être réévalué ; c’est son nouvel envoi que vous validerez.

## Ajouter du temps {#prolonger}
Pendant la partie, « Ajouter du temps » propose +5, +10 ou +15 minutes, ou une autre durée de 1 à 60 minutes. La console annonce la nouvelle heure de fin avant confirmation, et la projection comme les téléphones affichent le temps ajouté à côté du minuteur.

## Publier les résultats {#publier}
« Publier les résultats » termine la partie et fige le classement : points et retours ne pourront plus être corrigés. Le bouton reste indisponible tant qu’une demande attend votre réponse. Une fois la partie terminée, « Image du podium » produit une image à partager, et « Archiver » range la partie.
`,
      en: `
## How it runs {#deroule}
A challenge game goes through the lobby, the running game, reviews and the end. “Start game” starts the timer. When time is up, or when you choose “Close submissions”, no more challenges can be sent and the game moves to reviews.

## Accept a submission {#valider}
The “Reviews” tab lists the requests, with the photo or text sent as proof. For each, set the “Awarded points”, from zero to the challenge maximum: awarding less than the maximum is a partial acceptance. “Private feedback to participant” is optional (500 characters at most) and only the participant reads it. “Accept” saves; on a submission already accepted, “Update” lets you revise the points until results are published.

## Reject a submission {#refuser}
“Reject” asks for a reason the participant will see: three quick reasons are offered, or you write your own, then “Reject challenge”. The participant can send the challenge again while the game is running. A rejected submission cannot be reviewed again; you review the new submission instead.

## Add time {#prolonger}
During the game, “Add time” offers +5, +10 or +15 minutes, or another duration from 1 to 60 minutes. The console states the new end time before you confirm, and the projection and phones show the added time next to the timer.

## Publish results {#publier}
“Publish results” ends the game and freezes the leaderboard: points and feedback can no longer be changed. The button stays unavailable while a request is waiting for your answer. Once the game is over, “Podium image” makes an image to share, and “Archive” puts the game away.
`,
    },
  },
  {
    slug: "resultats-et-classement",
    audience: "organizer",
    title: {
      fr: "Scores, classement et export",
      en: "Scores, leaderboard and export",
    },
    summary: {
      fr: "Comment Joumble compte les points, départage les ex æquo et exporte les résultats d’un quiz.",
      en: "How Joumble counts points, breaks ties and exports quiz results.",
    },
    keywords:
      "score points rang égalité ex aequo départage csv export résultats détaillés tie rank",
    related: ["animer-un-quiz", "animer-des-defis", "doublons-et-reprises"],
    body: {
      fr: `
## Au quiz {#quiz}
Chaque question révélée vaut ses points, 1 par défaut et jusqu’à 10 selon le réglage de la question. En choix multiples, il faut cocher toutes les bonnes réponses et uniquement celles-ci. La dernière sélection enregistrée avant la fermeture compte. Une question annulée ne compte pour personne. Le quiz n’a pas de bonus de rapidité.

## Départager au quiz {#departage}
À égalité de points, le temps cumulé des bonnes réponses départage les participants : le plus rapide passe devant. Le temps compté est celui de la question ouverte, sans les pauses. En choix multiples, le temps retenu est celui du dernier changement de sélection. Une égalité complète donne le même rang.

## Aux défis {#defis}
Le score est la somme des points accordés, bonus de rapidité compris s’il est activé. À score égal, même rang, et le rang suivant est sauté.

## Ce que voit la salle {#salle}
La projection montre les pseudos, les avatars et les scores. Les retours privés, les motifs de refus et les réponses individuelles n’y paraissent jamais. Au quiz, vous pouvez masquer le classement intermédiaire dans le rythme de la partie.

## Résultats détaillés et export {#export}
Pour un quiz, « Consulter les résultats détaillés » montre les réponses de chaque participant, manche par manche, à qui a le droit Résultats dans l’équipe du quiz. « Exporter en CSV » produit un fichier UTF-8 qui contient seulement les manches révélées ; les cellules qui ressemblent à une formule sont neutralisées pour qu’un tableur ne les exécute pas.
`,
      en: `
## In a quiz {#quiz}
Each revealed question is worth its points, 1 by default and up to 10 as set on the question. With multiple choice, you must tick all the correct answers and only those. The last selection recorded before closing counts. A cancelled question counts for nobody. The quiz has no speed bonus.

## Quiz tiebreak {#departage}
With equal points, the total time of correct answers breaks the tie: the fastest goes first. The time counted is the time the question was open, without pauses. With multiple choice, the time kept is that of the last change of selection. A complete tie gives the same rank.

## In challenges {#defis}
The score is the sum of the points awarded, including the speed bonus when enabled. Equal scores share a rank, and the next rank is skipped.

## What the room sees {#salle}
The projection shows display names, avatars and scores. Private feedback, rejection reasons and individual answers never appear there. In a quiz, you can hide the intermediate leaderboard in the game pace.

## Detailed results and export {#export}
For a quiz, “View detailed results” shows each participant’s answers, round by round, to those with the Results permission in the quiz team. “Export CSV” produces a UTF-8 file with revealed rounds only; cells that look like a formula are neutralized so that a spreadsheet does not run them.
`,
    },
  },
  {
    slug: "doublons-et-reprises",
    audience: "organizer",
    title: {
      fr: "Doublons et reprises de place",
      en: "Duplicates and seat recovery",
    },
    summary: {
      fr: "Autoriser une reprise, réunir deux participations d’une même personne, annuler une réunion.",
      en: "Allow a recovery, merge two participations of the same person, undo a merge.",
    },
    keywords:
      "doublon réunir fusion reprise code de retour pseudo déjà utilisé merge duplicate return code",
    related: ["retrouver-sa-place", "resultats-et-classement"],
    body: {
      fr: `
## Pourquoi des doublons {#pourquoi}
Un participant qui change de téléphone, vide son navigateur ou ferme l’onglet peut se retrouver avec deux places. Joumble réserve chaque pseudo dans une partie, sans tenir compte des majuscules, des accents ni des espaces, ce qui évite la plupart des doublons.

## Les demandes de reprise {#demandes}
Quand quelqu’un reprend un pseudo déjà pris sans son code de retour, il peut vous demander de lui rendre sa place. La demande apparaît dans la console avec « Autoriser » et « Refuser ». Si l’appareil d’origine est encore actif, la console vous demande de confirmer : il se peut que deux personnes différentes aient choisi le même pseudo.

## Réunir deux participations {#reunir}
« Réunir deux participations » rassemble deux places d’une même personne. Choisissez la participation à conserver et celle à réunir, puis « Voir les résultats conservés » pour vérifier avant de choisir « Confirmer la réunion ». Le meilleur résultat de chaque question ou défi est gardé ; au quiz, une bonne réponse l’emporte, et entre deux bonnes réponses la plus rapide.

## Après la partie {#apres}
Une fois la partie terminée, le même outil s’intitule « Corriger un doublon » ; le classement est recalculé et Joumble garde une trace du précédent. « Annuler la dernière réunion » reste possible tant que rien n’a changé depuis.
`,
      en: `
## Why duplicates happen {#pourquoi}
A participant who changes phone, clears their browser or closes the tab can end up with two seats. Joumble reserves each display name within a game, ignoring capitals, accents and spaces, which avoids most duplicates.

## Recovery requests {#demandes}
When someone takes back a display name already in use without their return code, they can ask you to give their seat back. The request appears in the console with “Allow” and “Refuse”. If the original device is still active, the console asks you to confirm: two different people may have chosen the same name.

## Merge two participations {#reunir}
“Merge two participations” brings together two seats of the same person. Choose the participation to keep and the one to merge, then “Preview retained results” to check before choosing “Confirm merge”. The best result of each question or challenge is kept; in a quiz, a correct answer wins, and between two correct answers the faster one.

## After the game {#apres}
Once the game is over, the same tool is called “Correct a duplicate”; the leaderboard is recalculated and Joumble keeps a record of the previous one. “Undo last merge” stays possible as long as nothing has changed since.
`,
    },
  },
  {
    slug: "equipe-et-compte",
    audience: "organizer",
    title: {
      fr: "Équipe quiz, journal, archives et préférences",
      en: "Quiz team, log, archives and preferences",
    },
    summary: {
      fr: "Partager un espace de quiz, retrouver l’historique, archiver, régler sons, langue et mot de passe.",
      en: "Share a quiz space, find the history, archive, set sounds, language and password.",
    },
    keywords:
      "équipe droits préparation animation résultats invitation journal archives restaurer supprimer profil mot de passe langue sons guides team permissions password",
    related: ["creer-une-activite", "resultats-et-classement"],
    body: {
      fr: `
## Équipe quiz {#equipe}
Un quiz appartient à un espace de gestion, que vous pouvez partager. Chaque membre reçoit trois droits indépendants : Préparation (modifier les questions et préparer une partie), Animation (conduire une partie) et Résultats (consulter les résultats détaillés et les exporter). Pour inviter quelqu’un, demandez-lui l’identifiant de son compte (« Copier mon identifiant ») ; l’invitation est nominative, expire au bout de sept jours, et aucun e-mail n’est envoyé. La personne invitée choisit « Accepter ces droits » ; « Révoquer l’accès » les retire.

## Journal {#journal}
« Journal » retrace vos actions, de la plus récente à la plus ancienne, avec un filtre par format. Il garde les 200 dernières.

## Archives {#archives}
Archiver une activité ou une partie la retire des listes sans l’effacer ; un message propose « Annuler » pendant quelques secondes. Une activité dont une partie est en cours ne peut pas être archivée. Dans « Archives », « Restaurer » la remet en place et « Supprimer définitivement » l’efface sans retour possible.

## Profil et préférences {#profil}
« Profil et préférences » rappelle le compte connecté et permet de changer le mot de passe (8 caractères au moins). La partie « Cet appareil » règle les sons de l’espace organisateur et la langue ; ces réglages ne valent que pour ce navigateur, puisque la salle n’est pas toujours la même.

## Guides de premier usage {#guides}
Des guides courts accompagnent votre première visite de l’espace, de chaque éditeur et de chaque console. Chacun s’affiche une fois par appareil ; « Passer le guide » ou Échap le ferme à tout moment. Vous pouvez les relancer depuis « Profil et préférences » ou depuis la [page d’accueil de l’aide](/aide).
`,
      en: `
## Quiz team {#equipe}
A quiz belongs to a management space, which you can share. Each member gets three separate permissions: Preparation (edit the questions and prepare a game), Hosting (drive a game) and Results (view and export detailed results). To invite someone, ask for their account identifier (“Copy my ID”); the invitation is personal, expires after seven days, and no email is sent. The invited person chooses “Accept these permissions”; “Revoke access” removes them.

## Log {#journal}
“Log” traces your actions, newest first, with a filter by format. It keeps the last 200.

## Archives {#archives}
Archiving an activity or a game removes it from the lists without erasing it; a message offers “Undo” for a few seconds. An activity with a game in progress cannot be archived. In “Archives”, “Restore” puts it back and “Delete permanently” erases it for good.

## Profile and preferences {#profil}
“Profile and preferences” shows the signed-in account and lets you change the password (at least 8 characters). The “This device” section sets the organizer space sounds and the language; these settings apply to this browser only, since the room is not always the same.

## First-use guides {#guides}
Short guides go with your first visit to the space, to each editor and to each console. Each shows once per device; “Skip the guide” or Escape closes it at any time. You can bring them back from “Profile and preferences” or from the [help home page](/aide).
`,
    },
  },
  {
    slug: "rejoindre-une-partie",
    audience: "participant",
    title: { fr: "Rejoindre une partie", en: "Join a game" },
    summary: {
      fr: "Entrer avec le code ou le QR code, choisir un pseudo et un avatar, sans créer de compte.",
      en: "Enter with the code or QR code, choose a display name and an avatar, no account needed.",
    },
    keywords:
      "code qr pseudo avatar entrer rejoindre compte partie complète admissions fermées join name full",
    related: ["repondre-a-un-quiz", "relever-des-defis", "retrouver-sa-place"],
    body: {
      fr: `
## Entrer dans la partie {#entrer}
Scannez le QR code affiché dans la salle, ou ouvrez la page Rejoindre de Joumble et saisissez le code de la partie. Aucun compte n’est nécessaire : un navigateur suffit. Choisissez ensuite un pseudo et un avatar, puis « Entrer dans la partie ».

## Ce que la salle verra {#visible}
Votre pseudo et votre avatar s’affichent sur l’écran de la salle et dans le classement, avec votre score. Choisissez un pseudo que vous acceptez de voir projeté. Vos réponses et les retours de l’organisateur restent sur votre téléphone.

## Quand l’entrée est refusée {#refus}
Joumble vous le dit quand la partie est complète, quand l’organisateur a fermé les admissions ou quand la partie est terminée. Si votre pseudo est déjà pris, c’est peut-être le vôtre, depuis un autre appareil : voir [Retrouver sa place](/aide/retrouver-sa-place). Sinon, choisissez-en un autre.

## Pendant l’attente {#attente}
Après l’entrée, l’écran d’attente montre votre pseudo et le nombre de participants. La partie démarre quand l’organisateur la lance ; votre téléphone suit tout seul.
`,
      en: `
## Enter the game {#entrer}
Scan the QR code shown in the room, or open Joumble’s Join page and type the game code. No account is needed: a browser is enough. Then choose a display name and an avatar, and “Enter the game”.

## What the room will see {#visible}
Your display name and avatar appear on the room screen and in the leaderboard, with your score. Choose a name you are happy to see projected. Your answers and the organizer’s feedback stay on your phone.

## When entry is refused {#refus}
Joumble tells you when the game is full, when the organizer has closed admissions or when the game is over. If your display name is already taken, it may be yours, from another device: see [Get your seat back](/aide/retrouver-sa-place). Otherwise, choose another one.

## While waiting {#attente}
Once in, the waiting screen shows your display name and the number of participants. The game starts when the organizer launches it; your phone follows on its own.
`,
    },
  },
  {
    slug: "repondre-a-un-quiz",
    audience: "participant",
    title: { fr: "Répondre à un quiz", en: "Answer a quiz" },
    summary: {
      fr: "Où lire la question, comment répondre, changer d’avis, jouer un joker et monter sur scène.",
      en: "Where to read the question, how to answer, change your mind, play a joker and go on stage.",
    },
    keywords:
      "réponse choix multiple changer joker indice 50/50 coup d'œil scène pause classement answer stage hint",
    related: [
      "rejoindre-une-partie",
      "retrouver-sa-place",
      "sons-langue-confidentialite",
    ],
    body: {
      fr: `
## Lire et répondre {#repondre}
La question s’affiche sur l’écran de la salle ; quand elle porte une image, regardez l’écran, le téléphone ne la montre pas toujours. Les réponses apparaissent sur votre téléphone avec la même lettre, la même forme et la même couleur que sur l’écran. Touchez votre réponse : le téléphone confirme quand elle est enregistrée.

## Changer d’avis {#changer}

Certaines questions se jouent autrement. Pour une remise en ordre ou des paires, déplacez chaque carte avec ses flèches ou faites-la glisser par sa poignée ; au clavier, Espace la saisit, les flèches la déplacent et Échap annule. Chaque déplacement est enregistré et chaque élément bien placé rapporte des points. Pour une réponse courte, écrivez votre réponse puis touchez « Envoyer » ; les majuscules et les accents ne comptent pas. Dans un quiz à votre rythme, la réponse ne s’enregistre qu’en touchant « Valider ma réponse » et ne change plus ensuite.
Vous pouvez changer de réponse jusqu’à la fermeture de la question ; votre dernier choix enregistré compte. Quand la question demande plusieurs réponses, cochez toutes les bonnes réponses, et elles seules, pour marquer le point.

## Correction et classement {#correction}
À la fermeture, la bonne réponse s’affiche avec votre résultat et, si l’organisateur en a écrit une, une explication. Le classement peut suivre, sauf si l’organisateur l’a masqué. À égalité de points, le temps mis pour les bonnes réponses départage.

## Pause {#pause}
Quand l’organisateur met la partie en pause, votre téléphone affiche une pause commune et le temps s’arrête pour tout le monde. Aucune réponse n’est acceptée pendant la pause.

## Jokers {#jokers}
Si l’organisateur les a activés, trois bonnes réponses d’affilée vous donnent un joker, trois au plus en réserve. Une erreur ou une absence de réponse remet la série à zéro. Un joker par question au plus : l’indice affiche un texte d’aide, le 50/50 retire la moitié des mauvaises réponses, le coup d’œil montre l’image pendant trois secondes. Un joker indisponible reste grisé avec sa raison.

## Monter sur scène {#scene}
L’organisateur peut vous inviter sur scène : votre téléphone demande « Monter sur scène ? » et vous pouvez accepter ou refuser. Sur scène, la salle voit votre nom, votre avatar et votre place, puis votre choix à la correction. « Quitter la scène » vous en retire à tout moment.
`,
      en: `
## Read and answer {#repondre}
The question appears on the room screen; when it has an image, look at the screen, the phone does not always show it. The answers appear on your phone with the same letter, shape and color as on the screen. Tap your answer: the phone confirms when it is recorded.

## Change your mind {#changer}

Some questions play differently. For an ordering or pairs, move each card with its arrows or drag it by its handle; from the keyboard, Space picks it up, the arrows move it and Escape cancels. Each move is recorded and each item in its place earns points. For a short answer or a word cloud, type your answer then tap “Send”; capitals and accents do not count.
You can change your answer until the question closes; your last recorded choice counts. When the question asks for several answers, tick all the correct ones, and only those, to score.

## Reveal and leaderboard {#correction}
When the question closes, the correct answer shows with your result and, if the organizer wrote one, an explanation. The leaderboard may follow, unless the organizer has hidden it. With equal points, the time taken on correct answers breaks the tie.

## Pause {#pause}
When the organizer pauses the game, your phone shows a shared pause and time stops for everyone. No answer is accepted during the pause.

## Jokers {#jokers}
If the organizer enabled them, three correct answers in a row earn you a joker, three at most in reserve. A wrong or missing answer resets the streak. One joker per question at most: the hint shows a helping text, the 50/50 removes half of the wrong answers, the peek shows the image for three seconds. An unavailable joker stays greyed out with its reason.

## Go on stage {#scene}
The organizer may invite you on stage: your phone asks “Go on stage?” and you can accept or decline. On stage, the room sees your name, avatar and place, then your choice at the reveal. “Leave the stage” takes you off at any time.
`,
    },
  },
  {
    slug: "relever-des-defis",
    audience: "participant",
    title: { fr: "Relever des défis", en: "Take on challenges" },
    summary: {
      fr: "Réaliser un défi, demander sa validation, lire le retour de l’organisateur et renvoyer après un refus.",
      en: "Do a challenge, ask for review, read the organizer’s feedback and resend after a rejection.",
    },
    keywords:
      "défi c'est fait renvoyer validé refusé à reprendre retour bonus souvenir quitter challenge done resend keepsake leave",
    related: [
      "rejoindre-une-partie",
      "retrouver-sa-place",
      "sons-langue-confidentialite",
    ],
    body: {
      fr: `
## Réaliser un défi {#realiser}
Les défis s’affichent sur votre téléphone dès le départ, avec leur consigne et leurs points. Vous les réalisez dans la salle, dans l’ordre de votre choix. Quand un défi est terminé, envoyez ce qu’il demande : « C’est fait » quand l’organisateur vérifie sur place, une photo avec « Prendre ou choisir une photo », ou un texte dans « Votre réponse », puis « Envoyer ». L’organisateur reçoit votre demande de validation, et le défi passe « En attente de validation ». Seul l’organisateur voit vos preuves ; photographiez le résultat plutôt que des visages.

## La réponse de l’organisateur {#reponse}
L’organisateur valide le défi, le valide en partie ou vous demande de le reprendre. Une fenêtre vous prévient sur le téléphone, et sa décision reste lisible dans le défi, avec son retour privé s’il en a écrit un. Si le défi est « À reprendre », corrigez votre travail et touchez « Renvoyer », tant que la partie est en cours.

## Bonus de rapidité {#bonus}
Si l’organisateur l’a activé, les trois premiers envois d’un défi qui obtiennent ensuite tous les points gagnent +3, +2 et +1 point. Votre défi indique le bonus obtenu.

## Fin de partie {#fin}
À la fin du temps, plus aucun défi ne peut être envoyé et l’organisateur termine ses validations. Quand il publie les résultats, votre bilan affiche votre rang et vos points, et « Mon souvenir de la partie » propose une image de votre résultat ou du podium, à partager ou à télécharger. Cette image est créée sur votre téléphone ; rien n’est envoyé.

## Quitter la partie {#quitter}
« Quitter la partie » demande une confirmation. Votre score reste au classement, et vous pouvez revenir avec le même navigateur tant que les admissions sont ouvertes.
`,
      en: `
## Do a challenge {#realiser}
Challenges appear on your phone from the start, with their instructions and points. You do them in the room, in any order. When a challenge is done, send what it asks for: “Done” when the organizer checks on site, a photo with “Take or choose a photo”, or a text in “Your answer”, then “Send”. The organizer receives your review request, and the challenge shows “Pending review”. Only the organizer sees your proofs; photograph the result rather than faces.

## The organizer’s answer {#reponse}
The organizer accepts the challenge, accepts it in part or asks you to redo it. A window tells you on your phone, and the decision stays readable in the challenge, with private feedback if they wrote any. If the challenge says “Please revise”, fix your work and tap “Resend”, while the game is running.

## Speed bonus {#bonus}
If the organizer enabled it, the first three submissions of a challenge that then receive all the points earn +3, +2 and +1 points. Your challenge shows the bonus earned.

## End of the game {#fin}
When time is up, no more challenges can be sent and the organizer finishes reviewing. When results are published, your summary shows your rank and points, and “My game keepsake” offers an image of your result or of the podium, to share or download. The image is made on your phone; nothing is sent.

## Leave the game {#quitter}
“Leave game” asks for confirmation. Your score stays on the leaderboard, and you can come back with the same browser while admissions are open.
`,
    },
  },
  {
    slug: "retrouver-sa-place",
    audience: "participant",
    title: {
      fr: "Retrouver sa place après une coupure",
      en: "Get your seat back after a disconnection",
    },
    summary: {
      fr: "Revenir dans la partie avec le même navigateur, avec votre code de retour ou avec l’accord de l’organisateur.",
      en: "Come back to the game with the same browser, with your return code or with the organizer’s approval.",
    },
    keywords:
      "code de retour reconnexion coupure pseudo déjà utilisé changer de téléphone reprendre return code reconnect",
    related: ["rejoindre-une-partie", "doublons-et-reprises"],
    body: {
      fr: `
## Avec le même téléphone {#meme-appareil}
Si vous fermez l’onglet ou perdez le réseau, rouvrez le lien de la partie ou saisissez à nouveau le code : le navigateur se souvient de vous et propose « Reprendre la partie ». Vos réponses et votre score sont conservés par le serveur.

## Votre code de retour {#code}
Chaque place a un code de retour de huit caractères, visible dans « Mon code de retour » sur votre téléphone. Notez-le ou photographiez-le : il permet de reprendre votre place depuis un autre appareil. Après chaque reprise, un nouveau code le remplace.

## Depuis un autre appareil {#autre-appareil}
Entrez avec le même pseudo. Joumble indique « Ce pseudo est déjà utilisé » ; choisissez « C’est moi, reprendre ma participation », puis saisissez votre code de retour et « Reprendre avec mon code ». Sans code, « Demander à l’organisateur » lui envoie une demande, qu’il accepte ou refuse depuis sa console. Si ce pseudo n’est pas le vôtre, « Choisir un autre pseudo ». Le nombre d’essais de code est limité pour protéger les places.
`,
      en: `
## With the same phone {#meme-appareil}
If you close the tab or lose the network, reopen the game link or type the code again: the browser remembers you and offers “Resume game”. Your answers and score are kept by the server.

## Your return code {#code}
Each seat has an eight-character return code, shown under “My return code” on your phone. Write it down or take a photo: it lets you take your seat back from another device. After each recovery, a new code replaces it.

## From another device {#autre-appareil}
Enter with the same display name. Joumble says “This name is already in use”; choose “That’s me, recover my participation”, then type your return code and “Recover with my code”. Without a code, “Ask the organizer” sends them a request, which they accept or refuse from their console. If the name is not yours, “Choose another name”. Code attempts are limited to protect seats.
`,
    },
  },
  {
    slug: "sons-langue-confidentialite",
    audience: "participant",
    title: {
      fr: "Sons, langue et ce qui est affiché",
      en: "Sounds, language and what is shown",
    },
    summary: {
      fr: "Couper le son, changer de langue, et savoir ce que la salle et l’organisateur voient de vous.",
      en: "Turn sound off, change language, and know what the room and the organizer see of you.",
    },
    keywords:
      "son muet langue anglais français confidentialité données vie privée sound mute language privacy data",
    related: [
      "rejoindre-une-partie",
      "repondre-a-un-quiz",
      "relever-des-defis",
    ],
    body: {
      fr: `
## Le son {#son}
Votre téléphone reste silencieux tant que vous ne l’avez pas décidé : à l’arrivée dans une partie, il demande une fois « Activer le son ? », avec « Activer le son » ou « Garder le son coupé ». Les sons brefs confirment une réponse ou annoncent une décision de l’organisateur. Le bouton de son, en bas de l’écran, permet de changer d’avis ; le choix est retenu sur ce téléphone. Les sons doublent toujours une information visible : vous ne manquez rien en les coupant. L’écran de la salle a son propre son, réglé sur la projection.

## La langue {#langue}
Les boutons FR et EN changent la langue de Joumble sur votre téléphone. Le choix est retenu dans ce navigateur. Les questions et les consignes restent dans la langue où l’organisateur les a écrites.

## Ce qui est montré à la salle {#salle}
L’écran de la salle affiche votre pseudo, votre avatar, votre score et votre rang. Au quiz, si vous êtes sur scène, votre choix y paraît à la correction. Rien d’autre : vos réponses, les retours privés de l’organisateur et votre code de retour restent sur votre téléphone.

## Ce que voit l’organisateur {#organisateur}
L’organisateur voit vos réponses, vos envois et vos preuves pour corriger et départager. Joumble ne vous demande ni compte, ni adresse e-mail, ni nom réel. Pour le détail, voir la [politique de confidentialité](/confidentialite).
`,
      en: `
## Sound {#son}
Your phone stays silent until you decide: on arriving in a game, it asks once “Turn on sound?”, with “Turn on sound” or “Keep sound off”. Short sounds confirm an answer or announce an organizer’s decision. The sound button, at the bottom of the screen, lets you change your mind; the choice is kept on this phone. Sounds always double visible information: you miss nothing by turning them off. The room screen has its own sound, set on the projection.

## Language {#langue}
The FR and EN buttons change Joumble’s language on your phone. The choice is kept in this browser. Questions and instructions stay in the language the organizer wrote them in.

## What the room sees {#salle}
The room screen shows your display name, avatar, score and rank. In a quiz, if you are on stage, your choice shows there at the reveal. Nothing else: your answers, the organizer’s private feedback and your return code stay on your phone.

## What the organizer sees {#organisateur}
The organizer sees your answers, submissions and proofs in order to review and break ties. Joumble asks for no account, no email address and no real name. For details, see the [privacy policy](/confidentialite).
`,
    },
  },
];

const both = (text: { fr: string; en: string }) => ({
  fr: typeset(text.fr),
  en: text.en,
});
export const articles: Article[] = written.map((article) => ({
  ...article,
  title: both(article.title),
  summary: both(article.summary),
}));

const bySlug = new Map(articles.map((article) => [article.slug, article]));
export const articleBySlug = (slug: string) => bySlug.get(slug);

const parsed = new Map<string, Block[]>();
export function articleBlocks(article: Article, locale: "fr" | "en") {
  const key = article.slug + ":" + locale;
  let blocks = parsed.get(key);
  if (!blocks) {
    blocks = parse(article.body[locale]);
    parsed.set(key, blocks);
  }
  return blocks;
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Every word of the query must appear in the title, summary, keywords or text. */
export function matchesArticle(
  query: string,
  article: Article,
  locale: "fr" | "en",
) {
  const haystack = normalize(
    [
      article.title[locale],
      article.summary[locale],
      article.keywords ?? "",
      plainText(articleBlocks(article, locale)),
    ].join(" "),
  );
  return normalize(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}
