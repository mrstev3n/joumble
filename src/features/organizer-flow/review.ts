import type { Pending } from "../../../shared/contracts.ts";

// Remount the correction form only when its server-owned evaluation changes.
export function reviewIdentity(review: Pending) {
  return JSON.stringify([
    review.id,
    review.status,
    review.basePoints,
    review.feedback,
    review.maxPoints,
  ]);
}

// A display name can belong to more than one person. Old snapshots cannot
// reconstruct this association, but individual submissions remain reviewable.
export function participantReviews(reviews?: Pending[]) {
  if (!reviews) return undefined;
  const byPerson = new Map<string, Map<string, Pending>>();
  for (const review of reviews) {
    if (!review.participantId) return undefined;
    const byTask =
      byPerson.get(review.participantId) ?? new Map<string, Pending>();
    if (review.attempt >= (byTask.get(review.taskId)?.attempt ?? 0)) {
      byTask.set(review.taskId, review);
    }
    byPerson.set(review.participantId, byTask);
  }
  return byPerson;
}
