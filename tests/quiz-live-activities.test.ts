import { test } from "node:test";
import assert from "node:assert/strict";
import { database, HOST } from "./db/database.ts";
import { QuizService } from "../worker/quiz/service.ts";
import { postgresQuizStore, type QuizActor } from "../worker/quiz/store.ts";
import { quizAccessHooks } from "../worker/quiz-access/hooks.ts";
import {
  QUIZ_POLL_MODE,
  QUIZ_WORDCLOUD_MODE,
  defaultQuizSettings,
  quizIsLive,
  quizLiveIssues,
  type QuizActivity,
  type QuizContent,
  type QuizListing,
  type QuizLiveContent,
} from "../shared/quiz.ts";
import {
  validateActivityShape,
  validateLiveShape,
  validateQuizShape,
} from "../worker/quiz/validation.ts";
import {
  duplicateLive,
  newLiveContent,
} from "../src/features/live-editor/model.ts";

const owner: QuizActor = { id: HOST, kind: "organizer" };

function cloud(): QuizLiveContent {
  const c = newLiveContent(QUIZ_WORDCLOUD_MODE);
  c.title = "Aller aux champs";
  c.questions[0].text = "Qu’est-ce qui vous vient à l’esprit ?";
  return c;
}
function poll(): QuizLiveContent {
  const c = newLiveContent(QUIZ_POLL_MODE);
  c.title = "Avis sur la séance";
  c.questions[0].text = "Comment s’est passée la matinée ?";
  c.questions[0].choices[0].text = "Très bien";
  c.questions[0].choices[1].text = "Bien";
  return c;
}
function quiz(): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: "Quiz",
    description: "",
    settings: { ...defaultQuizSettings },
    questions: [
      {
        id: "q1",
        internalTitle: "",
        text: "Capitale ?",
        media: [],
        choices: ["Paris", "Lyon"].map((text, i) => ({
          id: "c" + i,
          text,
          media: [],
          explanation: "",
          explanationMedia: [],
        })),
        correctChoiceId: "c0",
        explanation: "",
        explanationMedia: [],
        timing: {},
      },
    ],
  };
}
const refused = (value: unknown) =>
  assert.throws(() => validateActivityShape(value), /invalid_payload/);
const edit = (
  base: () => QuizLiveContent,
  change: (c: QuizLiveContent & Record<string, unknown>) => void,
) => {
  const c = base() as QuizLiveContent & Record<string, unknown>;
  change(c);
  return c;
};

test("a word cloud saves with one question, its word count, time and shape", () => {
  const c = cloud();
  assert.equal(c.cloud?.wordsPerParticipant, 3);
  assert.equal(c.cloud?.durationSeconds, null);
  validateLiveShape(c);
  validateActivityShape(c);
  for (const words of [1, 5])
    validateLiveShape(
      edit(
        cloud,
        (x) => (x.cloud = { ...x.cloud!, wordsPerParticipant: words }),
      ),
    );
  validateLiveShape(
    edit(cloud, (x) => {
      x.cloud = { wordsPerParticipant: 2, durationSeconds: 90 };
      x.questions[0].cloudShape = "heart";
    }),
  );
  // An empty draft still saves; what a game would need is listed apart.
  const empty = newLiveContent(QUIZ_WORDCLOUD_MODE);
  validateLiveShape(empty);
  assert.deepEqual(
    quizLiveIssues(empty).map((i) => i.path),
    ["title", "questions.0.text"],
  );
  assert.deepEqual(quizLiveIssues(c), []);
});

test("a word cloud refuses counts, times and fields outside its rules", () => {
  for (const words of [0, 6, 2.5, "3"])
    refused(
      edit(
        cloud,
        (x) =>
          (x.cloud = { ...x.cloud!, wordsPerParticipant: words as number }),
      ),
    );
  for (const seconds of [0, 9, 3601, 30.5])
    refused(
      edit(cloud, (x) => (x.cloud = { ...x.cloud!, durationSeconds: seconds })),
    );
  refused(edit(cloud, (x) => delete x.cloud));
  refused(edit(cloud, (x) => (x.poll = { votes: "live" })));
  refused(edit(cloud, (x) => (x.questions = [])));
  refused(
    edit(
      cloud,
      (x) => (x.questions = [x.questions[0], { ...x.questions[0], id: "b" }]),
    ),
  );
  refused(edit(cloud, (x) => (x.questions[0].questionType = "poll")));
  refused(edit(cloud, (x) => (x.questions[0].questionType = "short")));
  refused(edit(cloud, (x) => (x.questions[0].points = 2)));
  refused(edit(cloud, (x) => (x.questions[0].timing = { answerSeconds: 30 })));
  refused(edit(cloud, (x) => (x.questions[0].cloudShape = "star" as never)));
  refused(
    edit(cloud, (x) => (x.settings = { ...x.settings, jokers: ["hint"] })),
  );
  refused(edit(cloud, (x) => (x.settings = { ...x.settings, pace: "self" })));
  refused(edit(cloud, (x) => (x.extra = true)));
  const image = { id: crypto.randomUUID(), version: 1, alt: "" };
  validateLiveShape(edit(cloud, (x) => (x.questions[0].media = [image])));
  refused(edit(cloud, (x) => (x.questions[0].media = [image, image])));
});

test("a poll saves two to six answers, one or several choices, votes live or at the close", () => {
  const c = poll();
  assert.equal(c.poll?.votes, "live");
  validateLiveShape(c);
  validateLiveShape(
    edit(poll, (x) => {
      x.questions[0].selectionMode = "multiple";
      x.poll = { votes: "close" };
      x.questions[0].choices = Array.from({ length: 6 }, (_, i) => ({
        ...x.questions[0].choices[0],
        id: "c" + i,
      }));
    }),
  );
  assert.deepEqual(quizLiveIssues(c), []);
  assert.deepEqual(
    quizLiveIssues(
      edit(poll, (x) => (x.questions[0].choices[1].text = " ")),
    ).map((i) => i.path),
    ["questions.0.choices.1"],
  );
});

test("a poll refuses an answer key, too few or too many answers and foreign fields", () => {
  const seven = edit(poll, (x) => {
    x.questions[0].choices = Array.from({ length: 7 }, (_, i) => ({
      ...x.questions[0].choices[0],
      id: "c" + i,
    }));
  });
  refused(seven);
  refused(
    edit(
      poll,
      (x) => (x.questions[0].choices = x.questions[0].choices.slice(0, 1)),
    ),
  );
  refused(
    edit(
      poll,
      (x) => (x.questions[0].choices[1].id = x.questions[0].choices[0].id),
    ),
  );
  refused(
    edit(
      poll,
      (x) => (x.questions[0].correctChoiceId = x.questions[0].choices[0].id),
    ),
  );
  refused(edit(poll, (x) => (x.questions[0].correctChoiceIds = [])));
  refused(
    edit(poll, (x) => (x.questions[0].selectionMode = "several" as never)),
  );
  refused(edit(poll, (x) => (x.poll = { votes: "never" as never })));
  refused(edit(poll, (x) => delete x.poll));
  refused(
    edit(
      poll,
      (x) => (x.cloud = { wordsPerParticipant: 3, durationSeconds: null }),
    ),
  );
  refused(edit(poll, (x) => (x.questions[0].cloudShape = "heart")));
  refused(edit(poll, (x) => (x.questions[0].questionType = "wordcloud")));
  refused(
    edit(
      poll,
      (x) => (x.questions[0].choices[0].pair = { id: "p", text: "P" }),
    ),
  );
});

test("a quiz and a live activity never pass for one another", () => {
  validateActivityShape(quiz());
  assert.throws(() => validateQuizShape(cloud()), /invalid_payload/);
  assert.throws(() => validateQuizShape(poll()), /invalid_payload/);
  assert.throws(() => validateLiveShape(quiz()), /invalid_payload/);
  refused({ ...cloud(), mode: "live-quiz" });
  assert.equal(quizIsLive(cloud()), true);
  assert.equal(quizIsLive(quiz()), false);
});

test("a copy of a live activity gets its own question and answer ids", () => {
  const original = poll();
  const copy = duplicateLive(original);
  validateLiveShape(copy);
  assert.notEqual(copy.questions[0].id, original.questions[0].id);
  assert.notEqual(
    copy.questions[0].choices[0].id,
    original.questions[0].choices[0].id,
  );
  assert.equal(copy.questions[0].choices[0].text, "Très bien");
});

test("live activities save, list and archive in the quiz engine but open no game yet", async () => {
  const db = await database();
  const service = new QuizService(postgresQuizStore(db), quizAccessHooks);
  const workspaceId = crypto.randomUUID();
  await db.query("select joumble.quiz_register_identity($1,'organizer')", [
    HOST,
  ]);
  await db.query(
    "insert into joumble.quiz_workspaces(id,owner_id,name) values($1,$2,'Atelier')",
    [workspaceId, HOST],
  );
  const cmd = (action: string, p: Record<string, unknown>) =>
    service.command(owner, action, p, crypto.randomUUID());

  const savedCloud = await cmd("save_activity", {
    workspaceId,
    content: cloud(),
  });
  const savedPoll = await cmd("save_activity", {
    workspaceId,
    content: poll(),
  });
  const savedQuiz = await cmd("save_activity", {
    workspaceId,
    content: quiz(),
  });

  // Reopened as saved, settings included.
  const read = (await service.activity(
    owner,
    savedCloud.activityId!,
  )) as QuizActivity;
  assert.equal(read.content.mode, QUIZ_WORDCLOUD_MODE);
  assert.deepEqual((read.content as QuizLiveContent).cloud, {
    wordsPerParticipant: 3,
    durationSeconds: null,
  });
  const changed = structuredClone(read.content) as QuizLiveContent;
  changed.cloud = { wordsPerParticipant: 5, durationSeconds: 120 };
  const resaved = await cmd("save_activity", {
    id: read.id,
    workspaceId,
    expectedRevision: read.revision,
    content: changed,
  });
  assert.equal(resaved.revision, read.revision + 1);

  const listing = (await service.listing(owner)) as QuizListing;
  const summary = (id: string) =>
    listing.activitySummaries!.find((a) => a.id === id)!;
  assert.equal(summary(savedCloud.activityId!).mode, QUIZ_WORDCLOUD_MODE);
  assert.equal(summary(savedPoll.activityId!).mode, QUIZ_POLL_MODE);
  assert.equal(summary(savedCloud.activityId!).ready, false);
  assert.equal(summary(savedQuiz.activityId!).mode, undefined);
  assert.equal(summary(savedQuiz.activityId!).ready, true);

  // Opening a game is refused with its own code, and leaves nothing behind.
  for (const id of [savedCloud.activityId, savedPoll.activityId])
    await assert.rejects(
      cmd("create_session", { activityId: id }),
      /live_unavailable/,
    );
  assert.equal(
    ((await service.listing(owner)) as QuizListing).sessions.length,
    0,
  );

  // A quiz still opens; its game copy never accepts a live activity.
  const game = await cmd("create_session", {
    activityId: savedQuiz.activityId,
  });
  await assert.rejects(
    cmd("save_session", {
      sessionId: game.sessionId,
      expectedRevision: 1,
      content: cloud(),
    }),
    /invalid_payload/,
  );

  // Archive and restore follow the same path as a quiz.
  const archived = await cmd("archive_activity", {
    activityId: savedPoll.activityId,
    expectedRevision: 1,
  });
  await cmd("restore_activity", {
    activityId: savedPoll.activityId,
    expectedRevision: archived.revision,
  });
  const restored = (await service.activity(
    owner,
    savedPoll.activityId!,
  )) as QuizActivity;
  assert.equal(restored.archivedAt, null);
  assert.equal(restored.content.mode, QUIZ_POLL_MODE);
});
