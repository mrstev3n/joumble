import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createAnswerIntent,
  type AnswerContext,
  type AnswerRequest,
  type AnswerReceipt,
} from "../src/features/quiz-play/answer-intent.ts";
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const context = (extra: Partial<AnswerContext> = {}): AnswerContext => ({
  scope: "round-1:1",
  roundId: "round-1",
  phaseRevision: 1,
  editable: true,
  multiple: false,
  choiceIds: [],
  answerRevision: 0,
  ...extra,
});
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
test("quiz intent serializes rapid A→B→A and preserves the latest wish", async () => {
  const calls: AnswerRequest[] = [];
  const first = deferred<AnswerReceipt>();
  const intent = createAnswerIntent(
    async (request) => {
      calls.push(request);
      return first.promise;
    },
    () => "id",
  );
  intent.sync(context());
  intent.choose("A");
  intent.choose("B");
  intent.choose("A");
  assert.equal(calls.length, 1);
  assert.equal(intent.getSnapshot().status, "sending");
  first.resolve({ choiceIds: ["A"], answerRevision: 1 });
  await settle();
  assert.equal(calls.length, 1);
  assert.deepEqual(intent.getSnapshot().confirmed, ["A"]);
});
test("quiz intent sends newer wish after acknowledgment with updated revision", async () => {
  const calls: AnswerRequest[] = [];
  const first = deferred<AnswerReceipt>();
  const second = deferred<AnswerReceipt>();
  const intent = createAnswerIntent((request) => {
    calls.push(request);
    return calls.length === 1 ? first.promise : second.promise;
  });
  intent.sync(context());
  intent.choose("A");
  intent.choose("B");
  first.resolve({ choiceIds: ["A"], answerRevision: 1 });
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(intent.getSnapshot().receiptCount, 0);
  assert.equal(calls[1].expectedAnswerRevision, 1);
  assert.deepEqual(calls[1].choiceIds, ["B"]);
  second.resolve({ choiceIds: ["B"], answerRevision: 2 });
  await settle();
  assert.deepEqual(intent.getSnapshot().confirmed, ["B"]);
  assert.equal(intent.getSnapshot().receiptCount, 1);
  assert.equal(intent.getSnapshot().showReceipt, true);
});
test("quiz intent retry keeps exact operation identity, then recovery restores truth", async () => {
  const calls: AnswerRequest[] = [];
  const first = deferred<AnswerReceipt>();
  const second = deferred<AnswerReceipt>();
  const intent = createAnswerIntent((request) => {
    calls.push(request);
    return calls.length === 1 ? first.promise : second.promise;
  });
  intent.sync(context());
  intent.choose("A");
  first.reject(new TypeError("offline"));
  await settle();
  assert.equal(intent.getSnapshot().status, "uncertain");
  intent.choose("B");
  assert.deepEqual(intent.getSnapshot().desired, ["A"]);
  intent.retry();
  assert.deepEqual(calls[1], calls[0]);
  second.reject(new TypeError("offline"));
  await settle();
  intent.sync(context({ choiceIds: ["A"], answerRevision: 1 }));
  assert.equal(intent.getSnapshot().status, "idle");
  assert.equal(intent.getSnapshot().receiptCount, 0);
  assert.deepEqual(intent.getSnapshot().confirmed, ["A"]);
});
test("quiz intent ignores delayed acknowledgments across pause/phase and older revisions", async () => {
  const pending = deferred<AnswerReceipt>();
  const intent = createAnswerIntent(() => pending.promise);
  intent.sync(context());
  intent.choose("A");
  intent.sync(context({ choiceIds: ["B"], answerRevision: 2 }));
  pending.resolve({ choiceIds: ["A"], answerRevision: 1 });
  await settle();
  assert.deepEqual(intent.getSnapshot().confirmed, ["B"]);
  intent.sync(
    context({
      scope: "round-1:2",
      phaseRevision: 2,
      editable: false,
      choiceIds: ["B"],
      answerRevision: 2,
    }),
  );
  intent.choose("A");
  assert.deepEqual(intent.getSnapshot().desired, ["B"]);
  intent.sync(
    context({ scope: "round-2:3", roundId: "round-2", phaseRevision: 3 }),
  );
  assert.deepEqual(intent.getSnapshot().confirmed, []);
});
test("a late acknowledgment cannot submit an empty single answer for the next round", async () => {
  const pending = deferred<AnswerReceipt>();
  const calls: AnswerRequest[] = [];
  const intent = createAnswerIntent((request) => {
    calls.push(request);
    assert.equal(calls.length, 1, "only the original answer should be sent");
    return pending.promise;
  });
  intent.sync(context());
  intent.choose("A");
  const next = context({
    scope: "round-2:2",
    roundId: "round-2",
    phaseRevision: 2,
  });
  intent.sync(next);
  intent.sync({ ...next, choiceIds: ["B"] });
  pending.resolve({ choiceIds: ["A"], answerRevision: 1 });
  await settle();
  assert.deepEqual(
    calls.map((request) => request.choiceIds),
    [["A"]],
  );
  assert.deepEqual(intent.getSnapshot().confirmed, ["B"]);
});

test("quiz intent business rejection needs server refresh and cannot loop", async () => {
  let calls = 0;
  const intent = createAnswerIntent(async () => {
    calls++;
    throw Object.assign(new Error("revision_conflict"), { status: 409 });
  });
  intent.sync(context());
  intent.choose("A");
  await settle();
  intent.retry();
  intent.choose("B");
  assert.equal(calls, 1);
  const rejection = intent.getSnapshot().error;
  intent.sync(context({ choiceIds: ["B"], answerRevision: 2 }));
  intent.sync(context({ choiceIds: ["B"], answerRevision: 2 }));
  assert.equal(intent.getSnapshot().error, rejection);
  assert.equal(intent.getSnapshot().status, "idle");
  assert.deepEqual(intent.getSnapshot().confirmed, ["B"]);
  assert.deepEqual(intent.getSnapshot().desired, ["B"]);
  intent.choose("B");
  assert.equal(intent.getSnapshot().error, undefined);
});

test("multiple answers reconcile server order, toggle rapidly and can be cleared", async () => {
  const calls: AnswerRequest[] = [];
  const pending = deferred<AnswerReceipt>();
  const intent = createAnswerIntent(async (request) => {
    calls.push(request);
    if (calls.length === 1) return pending.promise;
    return {
      choiceIds: [...request.choiceIds].sort(),
      answerRevision: request.expectedAnswerRevision + 1,
    };
  });
  intent.sync(context({ multiple: true, choiceIds: ["B"], answerRevision: 1 }));
  intent.choose("A");
  intent.choose("B");
  intent.choose("B");
  assert.deepEqual(calls[0].choiceIds, ["B", "A"]);
  pending.resolve({ choiceIds: ["A", "B"], answerRevision: 2 });
  await settle();
  assert.equal(calls.length, 1);
  intent.choose("A");
  intent.choose("B");
  await settle();
  assert.deepEqual(
    calls.map((call) => call.choiceIds),
    [["B", "A"], ["B"], []],
  );
  assert.deepEqual(intent.getSnapshot().confirmed, []);
  intent.sync(
    context({
      multiple: true,
      editable: false,
      scope: "reveal",
      choiceIds: [],
      answerRevision: 4,
    }),
  );
  intent.choose("A");
  assert.equal(calls.length, 3);
});
test("idle player syncs another tab's selection before applying a toggle", async () => {
  const requests: AnswerRequest[] = [];
  const intent = createAnswerIntent(async (request) => {
    requests.push(request);
    return {
      choiceIds: request.choiceIds,
      answerRevision: request.expectedAnswerRevision + 1,
    };
  });
  intent.sync(context({ multiple: true }));
  intent.sync(
    context({ multiple: true, choiceIds: ["A", "B"], answerRevision: 1 }),
  );
  intent.choose("A");
  await settle();
  assert.deepEqual(requests[0].choiceIds, ["B"]);
});

test("a locally acknowledged removal pulses once, including when the final selection is empty", async () => {
  const removal = deferred<AnswerReceipt>();
  const intent = createAnswerIntent(() => removal.promise);
  intent.sync(context({ multiple: true, choiceIds: ["A"], answerRevision: 1 }));
  intent.choose("A");
  assert.equal(intent.getSnapshot().showReceipt, false);
  assert.equal(intent.getSnapshot().receiptCount, 0);
  assert.deepEqual(intent.getSnapshot().desired, []);
  assert.deepEqual(intent.getSnapshot().confirmed, ["A"]);
  removal.resolve({ choiceIds: [], answerRevision: 2 });
  await settle();
  assert.deepEqual(intent.getSnapshot().confirmed, []);
  assert.equal(intent.getSnapshot().showReceipt, true);
  assert.equal(intent.getSnapshot().receiptCount, 1);
  intent.sync(context({ multiple: true, choiceIds: [], answerRevision: 2 }));
  assert.equal(intent.getSnapshot().receiptCount, 1);
  intent.sync(context({ multiple: true, choiceIds: ["B"], answerRevision: 3 }));
  assert.equal(intent.getSnapshot().showReceipt, false);
  assert.equal(intent.getSnapshot().receiptCount, 1);
});
