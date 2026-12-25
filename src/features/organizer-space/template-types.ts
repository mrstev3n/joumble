/** Shapes shared by the template catalogue, its drawings and its pages. */
export type Text = { fr: string; en: string };
export const text = (fr: string, en: string): Text => ({ fr, en });

/** What a template is about, for the catalogue's theme filter. */
export type TemplateTheme =
  "culture" | "monde" | "sciences" | "prevention" | "equipe" | "atelier";

export const templateThemes: { id: TemplateTheme; label: Text }[] = [
  { id: "culture", label: text("Culture générale", "General knowledge") },
  {
    id: "monde",
    label: text("Géographie et histoire", "Geography and history"),
  },
  { id: "sciences", label: text("Sciences et nature", "Science and nature") },
  { id: "prevention", label: text("Prévention", "Safety") },
  { id: "equipe", label: text("Cohésion d’équipe", "Team building") },
  {
    id: "atelier",
    label: text("Ateliers et formation", "Workshops and training"),
  },
];

/** The drawing on a template's card when it has no picture of its own. */
export type TemplateMotif =
  | "book"
  | "camera"
  | "speech"
  | "magnifier"
  | "lock"
  | "globe"
  | "pyramid"
  | "flask"
  | "leaf"
  | "ball"
  | "music"
  | "pen"
  | "heart"
  | "people"
  | "badge"
  | "checklist"
  | "paw";

/** Flags made of plain bands, plus an optional star or disc. */
export interface FlagDrawing {
  direction: "vertical" | "horizontal" | "benin";
  bands: string[];
  star?: { color: string; at?: [number, number]; size?: number };
  disc?: { color: string };
}

/** A question picture drawn on the device, then imported into the quiz. */
export type QuizPicture =
  | ({ kind: "flag" } & FlagDrawing)
  | { kind: "clock"; hours: number; minutes: number }
  | { kind: "polygon"; sides: number }
  | { kind: "fraction"; parts: number; filled: number }
  | {
      kind: "sign";
      sign:
        "danger" | "forbidden" | "mandatory" | "first-aid" | "fire" | "exit";
    };

interface TemplateBase {
  id: string;
  theme: TemplateTheme;
  motif: TemplateMotif;
  title: Text;
  summary: Text;
}
export interface ChallengeTemplate extends TemplateBase {
  kind: "challenge";
  media: "photo" | "text";
  durationMinutes: number;
  tasks: { title: Text; description: Text; points: number }[];
}
export interface QuizTemplateQuestion {
  text: Text;
  choices: Text[];
  correct: number;
  explanation?: Text;
  picture?: QuizPicture;
  /**
   * A photo chosen by Joumble in the image bank ("wikimedia:<page id>"), with
   * its credit. It is fetched through the Worker when an organizer uses the
   * template, never shipped with the site.
   */
  photo?: { image: string; credit: string };
  alt?: Text;
}
export interface QuizTemplate extends TemplateBase {
  kind: "quiz";
  media: "images" | "text";
  questions: QuizTemplateQuestion[];
}
export type ActivityTemplate = ChallengeTemplate | QuizTemplate;
