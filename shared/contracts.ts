import type { ImageBankProvider } from "./image-bank.ts";
import type { AvatarValue } from "./avatar.ts";
import type {
  ParticipationAction,
  ParticipationRequestView,
} from "./participation.ts";
export type SessionState =
  "draft" | "lobby" | "running" | "review" | "finished";
export type SubmissionStatus = "pending" | "accepted" | "refused";
/** How a challenge is proven: checked on site (as before), by a photo or by a text. */
export type TaskProof = "onsite" | "photo" | "text";
export const TASK_PROOF_TEXT_MAX = 1000;
export interface Task {
  id: string;
  title: string;
  description: string;
  points: number;
  /** Absent means "onsite". */
  proof?: TaskProof;
  /** An illustration the organizer sent, shown above the instructions. */
  image?: TaskImage;
}
export interface TaskImage {
  id: string;
  /** Read aloud by screen readers; may stay empty for a decorative picture. */
  alt: string;
}
export const TASK_IMAGE_ALT_MAX = 200;
export interface SubmissionProof {
  kind: Exclude<TaskProof, "onsite">;
  text: string | null;
  mime: string | null;
  /** Base64 bytes of a photo proof. */
  photo: string | null;
}
export interface ActivityConfig {
  mode: "reviewed-tasks";
  version: 1;
  durationMinutes: number;
  capacity: number;
  speedBonus: boolean;
  tasks: Task[];
}
export interface Activity {
  id: string;
  title: string;
  description: string;
  config: ActivityConfig;
  archivedAt: string | null;
}
export interface Session {
  id: string;
  code: string;
  title: string;
  description: string;
  state: SessionState;
  mode: ActivityConfig["mode"];
  version: ActivityConfig["version"];
  durationMinutes: number;
  capacity: number;
  speedBonus: boolean;
  startedAt: string | null;
  endsAt: string | null;
  revision: number;
  tasks: Task[];
  archivedAt: string | null;
}
export interface Score {
  id: string;
  name: string;
  avatar?: AvatarValue;
  score: number;
  rank: number;
}
export interface Submission {
  id: string;
  taskId: string;
  status: SubmissionStatus;
  basePoints: number | null;
  receivedAt: string;
  attempt: number;
  feedback: string;
}
export interface Pending extends Submission {
  /** Older snapshots omit the association. Names are not unique. */
  participantId?: string;
  participantName: string;
  avatar?: AvatarValue;
  taskTitle: string;
  maxPoints: number;
}
export interface Snapshot {
  serverNow?: string;
  session: Session;
  leaderboard: Score[];
  participant?: {
    id: string;
    name: string;
    avatar?: AvatarValue;
    score: number;
    submissions: Submission[];
    returnCode?: string;
  };
  reviews?: Pending[];
  participants?: {
    id: string;
    name: string;
    avatar?: AvatarValue;
    lastSeenAt: string | null;
    connected: boolean;
  }[];
  participationRequests?: ParticipationRequestView[];
  latestMergeId?: string | null;
}
export interface Listing {
  activities: Activity[];
  sessions: Session[];
}
export interface AppConfig {
  configured: boolean;
  mode: "supabase" | "neon" | "local";
  environment?: string;
  realtimeUrl?: string;
  /** Opt-in session-coordinated quiz notifications; legacy clients remain compatible. */
  quizLive?: boolean;
  supabaseUrl?: string;
  publishableKey?: string;
  turnstileSiteKey?: string;
  /** Present when the editor may search an image bank through the Worker. */
  /** Image sources the editor may search, when any is configured. */
  imageBank?: ImageBankProvider[];
  /** Present when the Worker can draft a quiz with Claude. */
  quizGeneration?: boolean;
}
export type Command =
  | "save_activity"
  | "create_session"
  | "open"
  | "start"
  | "stop"
  | "extend"
  | "join"
  | "leave"
  | "submit"
  | "evaluate"
  | "finalize"
  | "archive_activity"
  | "archive_session"
  | "restore_activity"
  | "restore_session"
  | ParticipationAction;
export const modes = [
  {
    key: "reviewed-tasks",
    version: 1,
    title: { fr: "Défis avec validation", en: "Reviewed challenges" },
  },
] as const;
