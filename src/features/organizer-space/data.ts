import { useEffect, useSyncExternalStore } from "react";
import {
  api,
  ApiError,
  appConfig,
  lastWriteAt,
  ORGANIZER_LISTS,
  organizerStorage,
  token,
} from "../../lib/client.ts";
import { quizGet } from "../../lib/quiz-client.ts";
import { loadWorkspace, type WorkspaceOverview } from "../../lib/workspace.ts";
import type { Activity, Listing, Session } from "../../../shared/contracts.ts";
import {
  QUIZ_POLL_MODE,
  QUIZ_WORDCLOUD_MODE,
  quizIsLive,
  quizLiveIssues,
  type QuizActivity,
  type QuizActivitySummary,
  type QuizListing,
  type QuizLiveMode,
  type QuizSessionView,
} from "../../../shared/quiz.ts";

/** Listing fields added by the workspace migration; absent on an older backend. */
export type ListedActivity = Activity & { createdAt?: string };
export type ListedSession = Session & {
  activityId?: string;
  createdAt?: string;
};

interface State {
  challenges?: { activities: ListedActivity[]; sessions: ListedSession[] };
  quiz?: QuizListing;
  workspace?: WorkspaceOverview;
  errors: { challenges?: unknown; quiz?: unknown; workspace?: unknown };
  loading: boolean;
  loadedAt?: number;
}
/**
 * The last lists read, kept on this device: a page shows them at once and
 * refreshes them behind, instead of starting from nothing on every visit.
 */
type Kept = Pick<State, "challenges" | "quiz" | "workspace"> & {
  savedAt: number;
  /** The account the lists belong to. */
  owner: string;
};
let keptOwner: string | undefined;
/** The account behind the organizer session, read from its token. */
async function currentOwner() {
  try {
    const access = await token("organizer");
    if (!access) return "";
    const part = access.split(".")[1];
    if (!part) return access;
    return String(
      JSON.parse(atob(part.replaceAll("-", "+").replaceAll("_", "/"))).sub ??
        "",
    );
  } catch {
    return "";
  }
}
const KEPT_LIMIT = 2_000_000;
function readKept(): Partial<State> {
  try {
    const raw = organizerStorage()?.getItem(ORGANIZER_LISTS);
    if (!raw) return {};
    const kept = JSON.parse(raw) as Kept;
    if (typeof kept.savedAt !== "number" || !kept.owner) return {};
    keptOwner = kept.owner;
    return {
      challenges: kept.challenges,
      quiz: kept.quiz,
      workspace: kept.workspace,
      loadedAt: kept.savedAt,
    };
  } catch {
    return {};
  }
}
function keep(owner: string) {
  if (!owner) return;
  try {
    const raw = JSON.stringify({
      challenges: state.challenges,
      quiz: state.quiz,
      workspace: state.workspace,
      savedAt: Date.now(),
      owner,
    } satisfies Kept);
    // Too large for the device's storage: the next visit simply loads.
    if (raw.length > KEPT_LIMIT)
      organizerStorage()?.removeItem(ORGANIZER_LISTS);
    else organizerStorage()?.setItem(ORGANIZER_LISTS, raw);
  } catch {
    // Full or refused storage only costs the next visit its head start.
  }
}
let state: State = {
  errors: {},
  loading: false,
  ...(typeof window === "undefined" ? {} : readKept()),
};
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
};
let inflight: Promise<void> | undefined;

/** Reloads the three sources together; each failure stays with its source. */
export function refreshOrganizerData() {
  if (inflight) return inflight;
  set({ loading: true });
  // A change made while the lists load is newer than them: they reload next time.
  const startedAt = Date.now();
  const errors: State["errors"] = {};
  const owner = currentOwner().then((who) => {
    // Lists kept for another account are dropped before anything else shows.
    if (keptOwner && who !== keptOwner)
      set({ challenges: undefined, quiz: undefined, workspace: undefined });
    keptOwner = who;
    return who;
  });
  // The account check comes first, so it never wipes a fresh list.
  const lists = () =>
    Promise.all([
      api<Listing>("/activities")
        .then((value) => set({ challenges: value as State["challenges"] }))
        .catch((e) => {
          errors.challenges = e;
        }),
      quizGet<QuizListing>("/activities")
        .then((value) => set({ quiz: value }))
        .catch((e) => {
          // An account without any quiz space simply has no quiz.
          if (e instanceof ApiError && (e.status === 403 || e.status === 404))
            set({ quiz: { activities: [], sessions: [] } });
          else errors.quiz = e;
        }),
      loadWorkspace()
        .then((value) => set({ workspace: value }))
        .catch((e) => {
          errors.workspace = e;
        }),
    ]);
  inflight = owner.then(async (who) => {
    await lists();
    set({ errors, loading: false, loadedAt: startedAt });
    inflight = undefined;
    if (!errors.challenges && !errors.quiz && !errors.workspace) keep(who);
  });
  return inflight;
}

// Signing out empties the lists, so the next account never sees them.
if (typeof window !== "undefined")
  window.addEventListener("joumble:signed-out", () =>
    set({
      challenges: undefined,
      quiz: undefined,
      workspace: undefined,
      errors: {},
      loadedAt: undefined,
    }),
  );

/** A quiz already read with the lists: its editor can open on it at once. */
export const knownQuizActivity = (id: string) =>
  state.quiz?.activities.find((a) => a.id === id);

export function useOrganizerData() {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
  useEffect(() => {
    // A page reads fresh data when the last load is older than 20 seconds, or
    // older than a change this tab just made (a game prepared, a quiz saved).
    if (
      !state.loading &&
      (!state.loadedAt ||
        Date.now() - state.loadedAt > 20000 ||
        lastWriteAt() >= state.loadedAt)
    )
      void refreshOrganizerData();
  }, []);
  return value;
}

/** A word cloud and a poll are activities of their own, on the quiz engine. */
export type ItemKind = "challenge" | "quiz" | "wordcloud" | "poll";
export type LiveKind = Extract<ItemKind, "wordcloud" | "poll">;
export const liveKind = (mode: QuizLiveMode): LiveKind =>
  mode === QUIZ_WORDCLOUD_MODE ? "wordcloud" : "poll";
export const liveMode = (kind: LiveKind): QuizLiveMode =>
  kind === "wordcloud" ? QUIZ_WORDCLOUD_MODE : QUIZ_POLL_MODE;
export const isLiveKind = (kind: ItemKind): kind is LiveKind =>
  kind === "wordcloud" || kind === "poll";
export type ItemStatus = "live" | "ready" | "draft" | "archived";
/** One row of the activity table, whatever the format. */
export interface CatalogItem {
  key: string;
  kind: ItemKind;
  id: string;
  title: string;
  description: string;
  status: ItemStatus;
  size: number;
  games: number;
  liveGames: number;
  /** Games that went past preparation: their results forbid a direct deletion. */
  playedGames: number;
  date: string | null;
  /** Last change, for the default order of the Activities table. */
  edited: string | null;
  draftId?: string;
  challenge?: ListedActivity;
  quiz?: QuizActivity;
  quizSummary?: QuizActivitySummary;
}
export interface GameItem {
  key: string;
  kind: ItemKind;
  id: string;
  code: string;
  title: string;
  phase: string;
  live: boolean;
  finished: boolean;
  archived: boolean;
  date: string | null;
  challenge?: ListedSession;
  quiz?: QuizSessionView;
}

const liveChallenge = (s: Session) =>
  !s.archivedAt && ["lobby", "running", "review"].includes(s.state);
const liveQuiz = (s: QuizSessionView) =>
  !s.archivedAt && !["draft", "finished"].includes(s.phase);

export function catalog(data: State): CatalogItem[] {
  const items: CatalogItem[] = [];
  const sessions = data.challenges?.sessions ?? [];
  for (const a of data.challenges?.activities ?? []) {
    const games = sessions.filter((s) =>
      s.activityId ? s.activityId === a.id : s.title === a.title,
    );
    const live = games.filter(liveChallenge).length;
    items.push({
      playedGames: games.filter((s) => s.state !== "draft").length,
      key: "challenge:" + a.id,
      kind: "challenge",
      id: a.id,
      title: a.title,
      description: a.description,
      status: a.archivedAt ? "archived" : live ? "live" : "ready",
      size: a.config.tasks.length,
      games: games.length,
      liveGames: live,
      date: a.archivedAt ?? a.createdAt ?? null,
      edited: a.createdAt ?? null,
      challenge: a,
    });
  }
  const quizSessions = data.quiz?.sessions ?? [];
  const seen = new Set<string>();
  for (const a of data.quiz?.activities ?? []) {
    seen.add(a.id);
    const games = quizSessions.filter((s) =>
      s.activityId ? s.activityId === a.id : s.title === a.content.title,
    );
    const live = games.filter(liveQuiz).length;
    const played = games.filter((s) => s.phase !== "draft").length;
    const ready = quizIsLive(a.content)
      ? quizLiveIssues(a.content).length === 0
      : a.content.questions.length > 0 &&
        a.content.questions.every(
          (q) =>
            q.text.trim() && (q.correctChoiceId || q.correctChoiceIds?.length),
        );
    items.push({
      key: "quiz:" + a.id,
      kind: quizIsLive(a.content) ? liveKind(a.content.mode) : "quiz",
      id: a.id,
      title: a.content.title,
      description: a.content.description,
      status: a.archivedAt
        ? "archived"
        : live
          ? "live"
          : ready
            ? "ready"
            : "draft",
      size: a.content.questions.length,
      games: games.length,
      liveGames: live,
      playedGames: played,
      date: a.archivedAt ?? a.updatedAt ?? null,
      edited: a.updatedAt ?? null,
      quiz: a,
    });
  }
  for (const a of data.quiz?.activitySummaries ?? []) {
    if (seen.has(a.id)) continue;
    items.push({
      key: "quiz:" + a.id,
      kind: a.mode ? liveKind(a.mode) : "quiz",
      id: a.id,
      title: a.title,
      description: a.description,
      status: a.archivedAt ? "archived" : a.ready ? "ready" : "draft",
      size: a.questionCount,
      games: 0,
      liveGames: 0,
      playedGames: 0,
      date: a.archivedAt ?? a.updatedAt ?? null,
      edited: a.updatedAt ?? null,
      quizSummary: a,
    });
  }
  for (const d of data.workspace?.drafts ?? []) {
    // A draft of a saved activity is shown on the activity itself.
    if (d.activityId) continue;
    const payload = d.payload as {
      config?: { tasks?: unknown[] };
      content?: { questions?: unknown[]; description?: string };
      description?: string;
    };
    items.push({
      key: "draft:" + d.id,
      kind: d.kind,
      id: d.id,
      title: d.title,
      description:
        (d.kind === "quiz"
          ? payload.content?.description
          : payload.description) ?? "",
      status: "draft",
      size:
        (d.kind === "quiz"
          ? payload.content?.questions?.length
          : payload.config?.tasks?.length) ?? 0,
      games: 0,
      liveGames: 0,
      playedGames: 0,
      date: d.updatedAt,
      edited: d.updatedAt,
      draftId: d.id,
    });
  }
  return items.sort((a, b) =>
    (b.edited ?? b.date ?? "").localeCompare(a.edited ?? a.date ?? ""),
  );
}

export function gameList(data: State): GameItem[] {
  const games: GameItem[] = [];
  for (const s of data.challenges?.sessions ?? [])
    games.push({
      key: "challenge:" + s.id,
      kind: "challenge",
      id: s.id,
      code: s.code,
      title: s.title,
      phase: s.state,
      live: liveChallenge(s),
      finished: s.state === "finished",
      archived: Boolean(s.archivedAt),
      date: s.archivedAt ?? s.startedAt ?? s.createdAt ?? null,
      challenge: s,
    });
  for (const s of data.quiz?.sessions ?? [])
    games.push({
      key: "quiz:" + s.id,
      kind: "quiz",
      id: s.id,
      code: s.code,
      title: s.title,
      phase: s.phase,
      live: liveQuiz(s),
      finished: s.phase === "finished",
      archived: Boolean(s.archivedAt),
      date: s.archivedAt ?? s.phaseStartedAt ?? null,
      quiz: s,
    });
  return games.sort(
    (a, b) =>
      Number(b.live) - Number(a.live) ||
      (b.date ?? "").localeCompare(a.date ?? ""),
  );
}

export const gameUrl = (game: GameItem) =>
  game.kind === "challenge"
    ? "/app/session/" + game.id
    : game.phase === "draft"
      ? "/app/quiz/prepare/" + game.id
      : "/app/quiz/session/" + game.id;
/** The editor of a word cloud or a poll, new or saved. */
/**
 * Word clouds and polls cannot open a game yet: their creation tiles show on
 * the local bench only, never in a published build. Their editors stay
 * reachable by address.
 */
export const liveFormatsOffered = () => appConfig().mode === "local";

export const liveEditorUrl = (kind: LiveKind, id?: string) =>
  (kind === "wordcloud" ? "/app/nuage/" : "/app/sondage/") +
  (id ? "edit/" + id : "new");
export const editUrl = (item: CatalogItem) =>
  isLiveKind(item.kind)
    ? liveEditorUrl(item.kind, item.id)
    : item.draftId
      ? (item.kind === "quiz" ? "/app/quiz/new" : "/app/new") +
        "?brouillon=" +
        item.draftId
      : item.kind === "quiz"
        ? "/app/quiz/edit/" + item.id
        : "/app/edit/" + item.id;
