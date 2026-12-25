import type { ActivityConfig, Task } from "../../../shared/contracts.ts";

export function newTask(): Task {
  return { id: crypto.randomUUID(), title: "", description: "", points: 10 };
}

/** A copy placed right after the original, with its own identity. */
export function duplicateTask(task: Task): Task {
  return { ...task, id: crypto.randomUUID() };
}

/**
 * What the server would refuse, written as one entry per place to fix.
 * `index` is the challenge concerned; -1 is the activity name, -2 its rules.
 */
export type ChallengeIssue =
  | { index: -1; code: "title" }
  | { index: -2; code: "rules" }
  | { index: number; code: "task_title" | "task_points" };

export function challengeIssues(
  title: string,
  config: Pick<ActivityConfig, "durationMinutes" | "capacity" | "tasks">,
): ChallengeIssue[] {
  const issues: ChallengeIssue[] = [];
  if (!title.trim()) issues.push({ index: -1, code: "title" });
  const whole = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  if (
    !whole(config.durationMinutes, 1, 1440) ||
    !whole(config.capacity, 1, 100)
  )
    issues.push({ index: -2, code: "rules" });
  config.tasks.forEach((task, index) => {
    if (!task.title.trim()) issues.push({ index, code: "task_title" });
    if (!whole(task.points, 1, 10000))
      issues.push({ index, code: "task_points" });
  });
  return issues;
}

export function challengeIssueMessage(
  issue: ChallengeIssue,
  t: (fr: string, en: string) => string,
) {
  switch (issue.code) {
    case "title":
      return t("Donnez un nom à l’activité", "Name the activity");
    case "rules":
      return t(
        "Durée de 1 à 1 440 minutes, de 1 à 100 places",
        "Duration from 1 to 1,440 minutes, 1 to 100 places",
      );
    case "task_title":
      return t("À compléter : titre du défi", "To complete: challenge title");
    case "task_points":
      return t(
        "Points maximum entre 1 et 10 000",
        "Maximum points between 1 and 10,000",
      );
  }
}
