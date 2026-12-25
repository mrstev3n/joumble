import { useEffect, useRef, useState } from "react";
import type { Submission, Task } from "../../../shared/contracts.ts";

export interface ReviewNotice {
  key: string;
  taskId: string;
  taskTitle: string;
  status: "accepted" | "refused";
  points: number | null;
  maxPoints: number;
  feedback: string;
}

const storeKey = (sessionId: string) => `joumble_reviews_seen_${sessionId}`;
const noticeKey = (s: Submission) =>
  `${s.id}:${s.status}:${s.basePoints ?? ""}:${s.feedback}`;

function readSeen(sessionId: string) {
  try {
    const raw = localStorage.getItem(storeKey(sessionId));
    return raw ? new Set<string>(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
function writeSeen(sessionId: string, seen: Set<string>) {
  try {
    localStorage.setItem(
      storeKey(sessionId),
      JSON.stringify([...seen].slice(-200)),
    );
  } catch {
    // Without storage, a reload may show a decision again: harmless.
  }
}

/**
 * Decisions the participant has not seen yet, in the order they arrived.
 * A decision made while the phone was locked shows when it comes back.
 */
export function useReviewNotices(
  sessionId: string | undefined,
  submissions: Submission[] | undefined,
  tasks: Task[] | undefined,
) {
  const [queue, setQueue] = useState<ReviewNotice[]>([]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!sessionId || !submissions || !tasks) return;
    if (!seen.current) {
      const stored = readSeen(sessionId);
      // First visit on this phone: past decisions are history, not news.
      seen.current =
        stored ??
        new Set(
          submissions.filter((s) => s.status !== "pending").map(noticeKey),
        );
      if (!stored) writeSeen(sessionId, seen.current);
    }
    const known = seen.current;
    const fresh = submissions
      .filter((s) => s.status !== "pending" && !known.has(noticeKey(s)))
      .map((s): ReviewNotice | null => {
        const task = tasks.find((x) => x.id === s.taskId);
        if (!task) return null;
        return {
          key: noticeKey(s),
          taskId: s.taskId,
          taskTitle: task.title,
          status: s.status as "accepted" | "refused",
          points: s.basePoints,
          maxPoints: task.points,
          feedback: s.feedback,
        };
      })
      .filter((x): x is ReviewNotice => x !== null);
    if (!fresh.length) return;
    for (const notice of fresh) known.add(notice.key);
    writeSeen(sessionId, known);
    setQueue((current) => [...current, ...fresh]);
  }, [sessionId, submissions, tasks]);
  const dismiss = () => setQueue((current) => current.slice(1));
  return { notice: queue[0], remaining: queue.length, dismiss };
}
