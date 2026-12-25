import { command } from "../../lib/client.ts";
import { createEditorCommands } from "../../lib/quiz-editor-client.ts";
import {
  deleteActivity,
  deleteDraft,
  deleteQuiz,
  deleteQuizGame,
  deleteSession,
} from "../../lib/workspace.ts";
import { duplicateQuiz } from "../quiz-editor/model.ts";
import { duplicateLive } from "../live-editor/model.ts";
import { quizIsLive } from "../../../shared/quiz.ts";
import {
  isLiveKind,
  liveEditorUrl,
  refreshOrganizerData,
  type CatalogItem,
  type GameItem,
} from "./data.ts";

const quiz = createEditorCommands();

/** Every action reloads the shared data, so all pages show the same state. */
async function then<T>(work: Promise<T>) {
  const value = await work;
  await refreshOrganizerData();
  return value;
}

/** Creates a game and returns the page where it is prepared or run. */
export async function launch(item: CatalogItem) {
  if (item.kind === "challenge") {
    const s = await command("create_session", { activityId: item.id });
    void refreshOrganizerData();
    return "/app/session/" + s.sessionId;
  }
  // A word cloud or a poll is prepared now; its game comes in a later version.
  if (isLiveKind(item.kind)) throw new Error("live_unavailable");
  const result = await quiz("create_session", { activityId: item.id });
  if (!result.sessionId) throw new Error("service_unavailable");
  void refreshOrganizerData();
  return "/app/quiz/prepare/" + result.sessionId;
}

function archiveCommand(
  item: CatalogItem,
  action: "archive_activity" | "restore_activity",
) {
  if (item.kind === "challenge")
    return command(action, { activityId: item.id });
  // A restore right after an archive in the same click follows its revision.
  const revision =
    action === "restore_activity" && item.status !== "archived"
      ? (item.quiz?.revision ?? 0) + 1
      : item.quiz?.revision;
  return quiz(action, { activityId: item.id, expectedRevision: revision });
}

export function archive(item: CatalogItem) {
  return then(archiveCommand(item, "archive_activity"));
}

export function restore(item: CatalogItem) {
  return then(archiveCommand(item, "restore_activity"));
}

/** Copies an activity under a new name and returns its editor. */
export async function duplicate(item: CatalogItem, suffix: string) {
  if (item.kind === "challenge" && item.challenge) {
    const a = item.challenge;
    const config = {
      ...a.config,
      tasks: a.config.tasks.map((task) => ({
        ...task,
        id: crypto.randomUUID(),
      })),
    };
    const result = await command("save_activity", {
      title: (a.title + " " + suffix).slice(0, 120),
      description: a.description,
      config,
    });
    void refreshOrganizerData();
    return "/app/edit/" + result.activityId;
  }
  if (item.quiz && quizIsLive(item.quiz.content) && isLiveKind(item.kind)) {
    const content = duplicateLive(item.quiz.content);
    content.title = (content.title + " " + suffix).slice(0, 120);
    const result = await quiz("save_activity", {
      workspaceId: item.quiz.workspaceId,
      content,
    });
    if (!result.activityId) throw new Error("service_unavailable");
    void refreshOrganizerData();
    return liveEditorUrl(item.kind, result.activityId);
  }
  if (item.kind === "quiz" && item.quiz && !quizIsLive(item.quiz.content)) {
    const content = duplicateQuiz(item.quiz.content);
    content.title = (content.title + " " + suffix).slice(0, 120);
    const result = await quiz("save_activity", {
      workspaceId: item.quiz.workspaceId,
      content,
    });
    if (!result.activityId) throw new Error("service_unavailable");
    void refreshOrganizerData();
    return "/app/quiz/edit/" + result.activityId;
  }
  throw new Error("forbidden");
}

/**
 * The database only deletes archived items. An activity never played, or a game
 * still in preparation, is archived on the way; if the deletion then fails it
 * is restored, so the list shows it where it was.
 */
async function archivedFirst(
  archived: boolean,
  toArchive: () => Promise<unknown>,
  toRestore: () => Promise<unknown>,
  erase: () => Promise<unknown>,
) {
  if (!archived) await toArchive();
  try {
    await erase();
  } catch (e) {
    if (!archived) await toRestore().catch(() => undefined);
    throw e;
  }
}

/** Permanent deletion of a draft, an archived activity or one never played. */
export function remove(item: CatalogItem) {
  if (item.draftId) return then(deleteDraft(item.draftId));
  return then(
    archivedFirst(
      item.status === "archived",
      () => archiveCommand(item, "archive_activity"),
      () => archiveCommand(item, "restore_activity"),
      () =>
        item.kind === "challenge"
          ? deleteActivity(item.id)
          : deleteQuiz(item.id),
    ),
  );
}

/** Deletion goes straight from the list only while nothing was played. */
export const canDelete = (item: CatalogItem) =>
  Boolean(item.draftId) ||
  (item.status !== "archived" &&
    item.playedGames === 0 &&
    Boolean(item.challenge || item.quiz));

function gameCommand(
  game: GameItem,
  action: "archive_session" | "restore_session",
) {
  if (game.kind === "challenge") return command(action, { sessionId: game.id });
  const revision =
    action === "restore_session" && !game.archived
      ? (game.quiz?.revision ?? 0) + 1
      : game.quiz?.revision;
  return quiz(action, { sessionId: game.id, expectedRevision: revision });
}

export function archiveGame(game: GameItem) {
  return then(gameCommand(game, "archive_session"));
}

export function restoreGame(game: GameItem) {
  return then(gameCommand(game, "restore_session"));
}

export function removeGame(game: GameItem) {
  return then(
    archivedFirst(
      game.archived,
      () => gameCommand(game, "archive_session"),
      () => gameCommand(game, "restore_session"),
      () =>
        game.kind === "challenge"
          ? deleteSession(game.id)
          : deleteQuizGame(game.id),
    ),
  );
}

/** A game still in preparation holds no answer: it can be deleted outright. */
export const canDeleteGame = (game: GameItem) =>
  game.archived || game.phase === "draft";

/** A game can be archived before it opens or once it is over. */
export const canArchiveGame = (game: GameItem) =>
  !game.archived && (game.phase === "draft" || game.phase === "finished");
