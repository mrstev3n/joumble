import type { QuizContent } from "../../shared/quiz.ts";
import type { QuizPermission } from "../../shared/quiz-access.ts";
import type { QuizActor, QuizTransaction } from "../quiz/store.ts";
import { uuid } from "../identity.ts";

/** Actor must originate in the existing verified backend, never in a request body. */
async function identity(tx: QuizTransaction, actor: QuizActor) {
  if (!tx.sql) throw new Error("service_unavailable");
  if (actor.kind !== "organizer" || !uuid.test(actor.id))
    throw new Error("forbidden");
  await tx.sql.query(
    "select joumble.quiz_register_identity($1::uuid,$2::text)",
    [actor.id, actor.kind],
  );
  await tx.sql.query(
    "select set_config('joumble.actor_id',$1,true),set_config('request.jwt.claim.sub',$1,true)",
    [actor.id],
  );
  return tx.sql;
}
export async function authorizeQuizAccess(
  tx: QuizTransaction,
  actor: QuizActor,
  workspaceId: string,
  permission: QuizPermission,
) {
  if (!uuid.test(workspaceId)) throw new Error("forbidden");
  const sql = await identity(tx, actor);
  const result = await sql.query<{ authorized: boolean }>(
    "select joumble.quiz_lock_permission($1::uuid,$2::text) as authorized",
    [workspaceId, permission],
  );
  // JS denial keeps the SQL transaction usable when the engine tries another permission.
  if (!result.rows[0]?.authorized) throw new Error("forbidden");
}
export function quizContentMedia(content: QuizContent) {
  return content.questions.flatMap((q) => [
    ...q.media,
    ...q.explanationMedia,
    ...q.choices.flatMap((c) => [...c.media, ...c.explanationMedia]),
    ...(q.cloudMask ? [q.cloudMask] : []),
  ]);
}
export async function validateQuizMedia(
  tx: QuizTransaction,
  actor: QuizActor,
  workspaceId: string,
  content: QuizContent,
) {
  // Opening is an animation right; validation does not expose private content.
  // Preparation may validate its own drafts through the same helper.
  try {
    await authorizeQuizAccess(tx, actor, workspaceId, "prepare");
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "forbidden") throw error;
    await authorizeQuizAccess(tx, actor, workspaceId, "animate");
  }
  const refs = quizContentMedia(content);
  if (!refs.length) return;
  if (
    refs.some(
      (r) => !uuid.test(r.id) || !Number.isInteger(r.version) || r.version < 1,
    )
  )
    throw new Error("invalid_media");
  const result = await tx.sql!.query<{ available: boolean }>(
    "select joumble.quiz_media_available($1::uuid,$2::jsonb) as available",
    [
      workspaceId,
      JSON.stringify(refs.map(({ id, version }) => ({ id, version }))),
    ],
  );
  if (!result.rows[0]?.available) throw new Error("invalid_media");
}
export const quizAccessHooks = {
  authorize: authorizeQuizAccess,
  validateMedia: validateQuizMedia,
};
