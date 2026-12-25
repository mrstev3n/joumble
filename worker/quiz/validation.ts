import {
  QUIZ_HINT_MAX,
  QUIZ_CREDIT_MAX,
  QUIZ_POINTS_MAX,
  QUIZ_MODE,
  QUIZ_WORDCLOUD_MODE,
  QUIZ_CLOUD_WORDS_MAX,
  QUIZ_CLOUD_WORDS_MIN,
  QUIZ_LIVE_POLL_MAX,
  QUIZ_LIVE_SECONDS_MAX,
  QUIZ_LIVE_SECONDS_MIN,
  effectiveQuizTiming,
  quizIsLive,
  quizJokerKinds,
  quizLobbyMusics,
  quizSoundAdvices,
  quizDeliveries,
  multipleChoiceKeyIssue,
  quizQuestionTypes,
  type QuizActivityContent,
  type QuizContent,
  type QuizLiveContent,
  type QuizQuestion,
  type QuizValidationIssue,
  type QuizMediaRef,
  QUIZ_PAGE_SECONDS_MAX,
  QUIZ_PAGE_SECONDS_MIN,
} from "../../shared/quiz.ts";
import {
  QUIZ_ACCEPTED_MAX,
  QUIZ_ARRANGE_MAX,
  QUIZ_SHORT_ANSWER_MAX,
  normalizeQuizText,
  quizCloudShapes,
  quizIsArranged,
  quizIsTyped,
  quizIsUnscored,
} from "../../shared/quiz-question-types.ts";
function fail(): never {
  throw new Error("invalid_payload");
}
function text(v: unknown, max: number) {
  if (typeof v !== "string" || v.length > max) fail();
}
function integer(v: unknown, min: number, max: number) {
  if (!Number.isInteger(v) || Number(v) < min || Number(v) > max) fail();
}
function media(v: unknown) {
  if (!Array.isArray(v) || v.length > 8) fail();
  for (const m of v as QuizMediaRef[]) {
    if (!m || typeof m !== "object") fail();
    text(m.id, 100);
    integer(m.version, 1, 1000000);
    text(m.alt, 500);
    if (m.fit !== undefined && m.fit !== "contain" && m.fit !== "cover") fail();
    if (m.credit !== undefined) text(m.credit, QUIZ_CREDIT_MAX);
  }
}
/** Rythme libre settings; the window end is checked again when the game opens. */
function validateSelfPace(s: QuizContent["settings"]) {
  if (s.pace !== undefined && s.pace !== "synchronized" && s.pace !== "self")
    fail();
  if (s.selfPace === undefined) return;
  const v = s.selfPace;
  if (!v || typeof v !== "object" || Array.isArray(v)) fail();
  if (
    Object.keys(v).some((k) => !["closesAt", "timer", "correction"].includes(k))
  )
    fail();
  if (v.timer !== "question" && v.timer !== "none") fail();
  if (!["each", "end", "closed"].includes(v.correction)) fail();
  if (
    v.closesAt !== undefined &&
    (typeof v.closesAt !== "string" ||
      v.closesAt.length > 40 ||
      !Number.isFinite(Date.parse(v.closesAt)))
  )
    fail();
}
/** The game settings both a quiz and a live activity carry. */
function validateSettings(s: QuizContent["settings"]) {
  if (!s || typeof s !== "object" || Array.isArray(s)) fail();
  if (
    Object.keys(s).some(
      (k) =>
        ![
          "answerSeconds",
          "revealSeconds",
          "intermissionSeconds",
          "progression",
          "capacity",
          "leaderboardSize",
          "showInterimLeaderboard",
          "countdownSeconds",
          "finalSeconds",
          "admissionOpen",
          "jokers",
          "practice",
          "lobbyMusic",
          "gameMusic",
          "pageSeconds",
          "soundAdvice",
          "pace",
          "selfPace",
          "delivery",
          "assessment",
        ].includes(k),
    )
  )
    fail();
  if (
    s.showInterimLeaderboard !== undefined &&
    typeof s.showInterimLeaderboard !== "boolean"
  )
    fail();
  if (
    s.jokers !== undefined &&
    (!Array.isArray(s.jokers) ||
      new Set(s.jokers).size !== s.jokers.length ||
      s.jokers.some((kind) => !quizJokerKinds.includes(kind)))
  )
    fail();
  if (s.practice !== undefined && typeof s.practice !== "boolean") fail();
  if (s.lobbyMusic !== undefined && !quizLobbyMusics.includes(s.lobbyMusic))
    fail();
  if (s.gameMusic !== undefined && typeof s.gameMusic !== "boolean") fail();
  if (
    s.pageSeconds !== undefined &&
    (!Number.isInteger(s.pageSeconds) ||
      (s.pageSeconds as number) < QUIZ_PAGE_SECONDS_MIN ||
      (s.pageSeconds as number) > QUIZ_PAGE_SECONDS_MAX)
  )
    fail();
  if (s.soundAdvice !== undefined && !quizSoundAdvices.includes(s.soundAdvice))
    fail();
  validateSelfPace(s);
  // Launch: how the game is played, chosen on the prepared game.
  if (s.delivery !== undefined && !quizDeliveries.includes(s.delivery)) fail();
  if (s.assessment !== undefined && typeof s.assessment !== "boolean") fail();
  integer(s.capacity, 1, 100);
  integer(s.leaderboardSize, 1, 100);
  integer(s.countdownSeconds, 0, 30);
  integer(s.finalSeconds, 0, 600);
  if (typeof s.admissionOpen !== "boolean") fail();
  for (const k of ["answerSeconds", "revealSeconds"] as const)
    integer(s[k], 1, k === "answerSeconds" ? 600 : 300);
  integer(s.intermissionSeconds, 0, 120);
  if (!["manual", "automatic"].includes(s.progression)) fail();
}
export function validateQuizShape(
  value: unknown,
): asserts value is QuizContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  const c = value as QuizContent;
  if (c.mode !== QUIZ_MODE || c.version !== 1) fail();
  text(c.title, 200);
  text(c.description, 4000);
  validateSettings(c.settings);
  const s = c.settings;
  if (!Array.isArray(c.questions) || c.questions.length > 100) fail();
  const ids = new Set<string>();
  for (const q of c.questions) {
    if (
      !q ||
      typeof q !== "object" ||
      !q.timing ||
      typeof q.timing !== "object" ||
      Array.isArray(q.timing)
    )
      fail();
    if (
      Object.keys(q.timing).some(
        (k) =>
          ![
            "answerSeconds",
            "revealSeconds",
            "intermissionSeconds",
            "progression",
          ].includes(k),
      )
    )
      fail();
    text(q.id, 100);
    if (!q.id || Object.hasOwn(Object.prototype, q.id) || ids.has(q.id)) fail();
    ids.add(q.id);
    text(q.internalTitle, 200);
    text(q.text, 4000);
    text(q.explanation, 8000);
    media(q.media);
    media(q.explanationMedia);
    if (
      q.selectionMode !== undefined &&
      q.selectionMode !== "single" &&
      q.selectionMode !== "multiple"
    )
      fail();
    if (
      q.questionType !== undefined &&
      !quizQuestionTypes.includes(q.questionType)
    )
      fail();
    if (q.questionType && q.selectionMode === "multiple") fail();
    if (
      (quizIsUnscored(q) || quizIsArranged(q) || quizIsTyped(q)) &&
      (q.correctChoiceId !== null || q.correctChoiceIds !== undefined)
    )
      fail();
    validateTypedShape(q);
    if (
      q.mediaMode !== undefined &&
      q.mediaMode !== "text" &&
      q.mediaMode !== "images"
    )
      fail();
    for (const mode of [q.questionMedia, q.choiceMedia])
      if (mode !== undefined && mode !== "text" && mode !== "images") fail();
    if (
      q.imageDisplay !== undefined &&
      !["visible", "hidden", "tiles", "blur"].includes(q.imageDisplay)
    )
      fail();
    if (q.imageTiles !== undefined && q.imageTiles !== 3 && q.imageTiles !== 5)
      fail();
    if (q.hint !== undefined) text(q.hint, QUIZ_HINT_MAX);
    if (
      q.points !== undefined &&
      (!Number.isInteger(q.points) ||
        q.points < 1 ||
        q.points > QUIZ_POINTS_MAX)
    )
      fail();
    if (q.selectionMode === "multiple") {
      if (
        q.correctChoiceId !== null ||
        !Array.isArray(q.correctChoiceIds) ||
        q.correctChoiceIds.length > 6
      )
        fail();
    } else if (q.correctChoiceIds !== undefined) fail();
    if (q.correctChoiceId !== null) text(q.correctChoiceId, 100);
    if (
      !Array.isArray(q.choices) ||
      q.choices.length > (q.questionType === "truefalse" ? 2 : 6)
    )
      fail();
    const choices = new Set<string>();
    for (const a of q.choices) {
      text(a.id, 100);
      if (!a.id || choices.has(a.id)) fail();
      choices.add(a.id);
      text(a.text, 2000);
      text(a.explanation, 8000);
      media(a.media);
      media(a.explanationMedia);
    }
    if (
      q.mediaMode === "text" &&
      (q.media.length ||
        q.explanationMedia.length ||
        q.choices.some(
          (choice) => choice.media.length || choice.explanationMedia.length,
        ))
    )
      fail();
    if (
      q.correctChoiceIds &&
      (new Set(q.correctChoiceIds).size !== q.correctChoiceIds.length ||
        q.correctChoiceIds.some((id) => !choices.has(id)))
    )
      fail();
  }
  // Validate default timing even for empty drafts and every effective override.
  for (const t of [s, ...c.questions.map((q) => effectiveQuizTiming(c, q))]) {
    integer(t.answerSeconds, 1, 600);
    integer(t.revealSeconds, 1, 300);
    integer(t.intermissionSeconds, 0, 120);
    if (!["manual", "automatic"].includes(t.progression)) fail();
  }
}
/** Question types: pairs, accepted answers, no choices for typed answers. */
function validateTypedShape(q: QuizQuestion) {
  if (q.cloudShape !== undefined || q.cloudMask !== undefined) {
    if (q.questionType !== "wordcloud") fail();
    if (q.cloudShape !== undefined && !quizCloudShapes.includes(q.cloudShape))
      fail();
    if (q.cloudMask !== undefined) media([q.cloudMask]);
  }
  if (q.acceptedAnswers !== undefined) {
    if (
      q.questionType !== "short" ||
      !Array.isArray(q.acceptedAnswers) ||
      q.acceptedAnswers.length > QUIZ_ACCEPTED_MAX
    )
      fail();
    for (const a of q.acceptedAnswers) text(a, QUIZ_SHORT_ANSWER_MAX);
  }
  if (!Array.isArray(q.choices)) fail();
  if (quizIsTyped(q) && q.choices.length) fail();
  if (quizIsArranged(q) && q.choices.length > QUIZ_ARRANGE_MAX) fail();
  const pairs = new Set<string>();
  for (const c of q.choices) {
    if (!c || typeof c !== "object") fail();
    if (c.pair === undefined) {
      if (q.questionType === "match") fail();
      continue;
    }
    if (q.questionType !== "match" || !c.pair || typeof c.pair !== "object")
      fail();
    text(c.pair.id, 100);
    text(c.pair.text, 2000);
    if (!c.pair.id || pairs.has(c.pair.id)) fail();
    pairs.add(c.pair.id);
  }
}
/** Keys a live activity's question may carry; anything else is refused. */
const liveQuestionKeys = new Set([
  "id",
  "internalTitle",
  "text",
  "media",
  "choices",
  "correctChoiceId",
  "explanation",
  "explanationMedia",
  "timing",
  "questionType",
  "selectionMode",
  "mediaMode",
  "questionMedia",
  "choiceMedia",
  "cloudShape",
  "cloudMask",
]);
/**
 * A word cloud or a poll on its own: one question, no answer key, no points,
 * no quiz-only setting. Drafts may be incomplete; `quizLiveIssues` lists what
 * a game would still need.
 */
export function validateLiveShape(
  value: unknown,
): asserts value is QuizLiveContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail();
  const c = value as QuizLiveContent;
  if (!quizIsLive(c) || c.version !== 1) fail();
  if (
    Object.keys(c).some(
      (k) =>
        ![
          "mode",
          "version",
          "title",
          "description",
          "settings",
          "questions",
          "cloud",
          "poll",
        ].includes(k),
    )
  )
    fail();
  text(c.title, 200);
  text(c.description, 4000);
  validateSettings(c.settings);
  const s = c.settings;
  if (
    s.jokers?.length ||
    (s.pace !== undefined && s.pace !== "synchronized") ||
    s.selfPace !== undefined ||
    s.delivery !== undefined ||
    s.assessment ||
    s.practice
  )
    fail();
  if (!Array.isArray(c.questions) || c.questions.length !== 1) fail();
  const q = c.questions[0];
  if (!q || typeof q !== "object" || Array.isArray(q)) fail();
  if (Object.keys(q).some((k) => !liveQuestionKeys.has(k))) fail();
  text(q.id, 100);
  if (!q.id || Object.hasOwn(Object.prototype, q.id)) fail();
  text(q.internalTitle, 200);
  text(q.text, 4000);
  text(q.explanation, 8000);
  media(q.media);
  media(q.explanationMedia);
  if (q.media.length > 1 || q.explanationMedia.length) fail();
  if (
    !q.timing ||
    typeof q.timing !== "object" ||
    Array.isArray(q.timing) ||
    Object.keys(q.timing).length
  )
    fail();
  if (q.correctChoiceId !== null || q.explanation) fail();
  for (const mode of [q.mediaMode, q.questionMedia, q.choiceMedia])
    if (mode !== undefined && mode !== "text" && mode !== "images") fail();
  if (q.media.length && q.mediaMode !== "images") fail();
  if (!Array.isArray(q.choices)) fail();
  if (c.mode === QUIZ_WORDCLOUD_MODE) {
    if (q.questionType !== "wordcloud" || c.poll !== undefined) fail();
    if (q.selectionMode !== undefined || q.choices.length) fail();
    if (q.cloudShape !== undefined && !quizCloudShapes.includes(q.cloudShape))
      fail();
    if (q.cloudMask !== undefined) media([q.cloudMask]);
    const cloud = c.cloud;
    if (!cloud || typeof cloud !== "object" || Array.isArray(cloud)) fail();
    if (
      Object.keys(cloud).some(
        (k) => k !== "wordsPerParticipant" && k !== "durationSeconds",
      )
    )
      fail();
    integer(
      cloud.wordsPerParticipant,
      QUIZ_CLOUD_WORDS_MIN,
      QUIZ_CLOUD_WORDS_MAX,
    );
    if (cloud.durationSeconds !== null)
      integer(
        cloud.durationSeconds,
        QUIZ_LIVE_SECONDS_MIN,
        QUIZ_LIVE_SECONDS_MAX,
      );
  } else {
    if (q.questionType !== "poll" || c.cloud !== undefined) fail();
    if (q.cloudShape !== undefined || q.cloudMask !== undefined) fail();
    if (
      q.selectionMode !== undefined &&
      q.selectionMode !== "single" &&
      q.selectionMode !== "multiple"
    )
      fail();
    if (q.choices.length < 2 || q.choices.length > QUIZ_LIVE_POLL_MAX) fail();
    const ids = new Set<string>();
    for (const a of q.choices) {
      if (!a || typeof a !== "object" || Array.isArray(a)) fail();
      if (a.pair !== undefined) fail();
      text(a.id, 100);
      if (!a.id || ids.has(a.id)) fail();
      ids.add(a.id);
      text(a.text, 2000);
      media(a.media);
      media(a.explanationMedia);
      if (a.media.length || a.explanationMedia.length || a.explanation) fail();
    }
    const poll = c.poll;
    if (!poll || typeof poll !== "object" || Array.isArray(poll)) fail();
    if (Object.keys(poll).some((k) => k !== "votes")) fail();
    if (poll.votes !== "live" && poll.votes !== "close") fail();
  }
}
/** What an activity save accepts: a quiz, a word cloud or a poll. */
export function validateActivityShape(
  value: unknown,
): asserts value is QuizActivityContent {
  if (
    value &&
    typeof value === "object" &&
    quizIsLive(value as { mode: string })
  )
    validateLiveShape(value);
  else validateQuizShape(value);
}
export function quizLaunchIssues(content: QuizContent): QuizValidationIssue[] {
  const issues: QuizValidationIssue[] = [];
  if (!content.title.trim()) issues.push({ path: "title", code: "required" });
  if (!content.questions.length)
    issues.push({ path: "questions", code: "required" });
  content.questions.forEach((q, i) => {
    const path = `questions.${i}`;
    if (!q.text.trim() && !q.media.length)
      issues.push({ path: path + ".text", code: "required" });
    // A word cloud gathers a room's words: alone with a phone it has no place.
    if (content.settings.pace === "self" && q.questionType === "wordcloud")
      issues.push({ path: path + ".questionType", code: "self_pace" });
    if (quizIsTyped(q)) {
      // A typed answer has no choices; a short answer needs a spelling.
      if (
        q.questionType === "short" &&
        !(q.acceptedAnswers ?? []).some((a) => normalizeQuizText(a))
      )
        issues.push({ path: path + ".acceptedAnswers", code: "required" });
      return;
    }
    if (q.choices.length < 2)
      issues.push({ path: path + ".choices", code: "minimum_choices" });
    if (q.questionType === "match")
      q.choices.forEach((a, j) => {
        if (!a.pair?.text.trim())
          issues.push({ path: `${path}.choices.${j}.pair`, code: "required" });
      });
    if (q.questionType === "poll" || quizIsArranged(q)) {
      // A poll has no correct answer; an ordering's key is its written order.
    } else if (q.selectionMode === "multiple") {
      const code = multipleChoiceKeyIssue(q);
      if (code) issues.push({ path: path + ".correctChoiceIds", code });
    } else if (!q.choices.some((a) => a.id === q.correctChoiceId))
      issues.push({ path: path + ".correctChoiceId", code: "required" });
    q.choices.forEach((a, j) => {
      if (!a.text.trim() && !a.media.length)
        issues.push({ path: `${path}.choices.${j}`, code: "required" });
    });
  });
  return issues;
}
