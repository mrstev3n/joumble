import { test } from "node:test";
import assert from "node:assert/strict";
import { runtimeLoader } from "./quiz-runtime-fixture.ts";

class TestApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
test("catalogue follows bounded pages and retains every accessible item without duplicates", async () => {
  const calls: string[] = [];
  const load = runtimeLoader({
    "/lib/client.ts": {
      ApiError: TestApiError,
      api: async (path: string) => {
        calls.push(path);
        return calls.length === 1
          ? {
              activities: [{ id: "a", revision: 1 }],
              activitySummaries: [{ id: "a" }],
              sessions: [{ id: "s1" }],
              nextCursor: "100",
            }
          : {
              activities: [{ id: "a", revision: 2 }, { id: "b" }],
              activitySummaries: [{ id: "b" }],
              sessions: [{ id: "s2" }],
            };
      },
    },
  });
  const { quizGet } = load("src/lib/quiz-client.ts");
  const listing = await quizGet("/activities");
  assert.deepEqual(calls, ["/quiz/activities", "/quiz/activities?cursor=100"]);
  assert.deepEqual(
    listing.activities.map((x: any) => x.id),
    ["a", "b"],
  );
  assert.equal(listing.activities[0].revision, 2);
  assert.deepEqual(
    listing.sessions.map((x: any) => x.id),
    ["s1", "s2"],
  );
  assert.equal(listing.nextCursor, undefined);
});
test("an invalid repeating catalogue cursor fails instead of looping", async () => {
  let calls = 0;
  const load = runtimeLoader({
    "/lib/client.ts": {
      ApiError: TestApiError,
      api: async () => {
        calls++;
        return { activities: [], sessions: [], nextCursor: "100" };
      },
    },
  });
  const { quizGet } = load("src/lib/quiz-client.ts");
  await assert.rejects(quizGet("/activities"), /service_unavailable/);
  assert.equal(calls, 2);
});
