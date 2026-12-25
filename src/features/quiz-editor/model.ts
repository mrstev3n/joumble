import {
  defaultQuizSettings,
  multipleChoiceKeyIssue,
  quizCorrectChoiceIds,
  quizIsQuiz,
  type QuizContent,
  type QuizQuestion,
  type QuizChoice,
  type QuizMediaRef,
  type QuizActivity,
  type QuizMediaMode,
  type QuizSelectionMode,
  type QuizQuestionType,
} from "../../../shared/quiz.ts";
import {
  QUIZ_ARRANGE_MAX,
  normalizeQuizText,
  quizIsArranged,
  quizIsTyped,
} from "../../../shared/quiz-question-types.ts";
export function replaceMediaVersion(
  previous: QuizMediaRef,
  next: Pick<QuizMediaRef, "id" | "version">,
): QuizMediaRef {
  return { ...previous, id: next.id, version: next.version };
}
export function newChoice(): QuizChoice {
  return {
    id: crypto.randomUUID(),
    text: "",
    media: [],
    explanation: "",
    explanationMedia: [],
  };
}
/** The question type chosen in the editor: answer format, then images apart. */
export interface QuestionFormat {
  selectionMode: QuizSelectionMode;
  /** True or false keeps two answers; a poll has no correct answer. */
  questionType?: QuizQuestionType;
  questionMedia: QuizMediaMode;
  choiceMedia: QuizMediaMode;
}
export function questionHasImages(q: QuizQuestion): boolean {
  return (
    q.media.length > 0 ||
    q.explanationMedia.length > 0 ||
    q.choices.some((c) => c.media.length > 0 || c.explanationMedia.length > 0)
  );
}
/** Does the editor offer an image for the question itself? */
export function questionTakesImages(q: QuizQuestion): boolean {
  if (q.media.length > 0) return true;
  if (q.questionMedia) return q.questionMedia === "images";
  return q.mediaMode === "images";
}
/** Does the editor offer an image for each answer? */
export function choicesTakeImages(q: QuizQuestion): boolean {
  if (q.choices.some((c) => c.media.length > 0)) return true;
  return q.choiceMedia === "images";
}
export function questionFormat(q: QuizQuestion): QuestionFormat {
  return {
    selectionMode: q.selectionMode === "multiple" ? "multiple" : "single",
    ...(q.questionType ? { questionType: q.questionType } : {}),
    questionMedia: questionTakesImages(q) ? "images" : "text",
    choiceMedia: choicesTakeImages(q) ? "images" : "text",
  };
}
/**
 * The fields a question type writes. The engine accepts an image anywhere only
 * under `mediaMode: "images"`, so that mode follows any image the type allows,
 * or a correction image already there.
 */
export function formatFields(
  format: Pick<QuestionFormat, "questionMedia" | "choiceMedia">,
  q?: QuizQuestion,
): Pick<QuizQuestion, "questionMedia" | "choiceMedia" | "mediaMode"> {
  const images =
    format.questionMedia === "images" ||
    format.choiceMedia === "images" ||
    Boolean(q && questionHasImages(q));
  return {
    questionMedia: format.questionMedia,
    choiceMedia: format.choiceMedia,
    mediaMode: images ? "images" : "text",
  };
}

/** The two answers of a true or false question, in the editor's language. */
export function trueFalseChoices(
  labels: [string, string],
  choices: QuizChoice[] = [],
): QuizChoice[] {
  return labels.map((label, i) => {
    const choice = choices[i] ?? newChoice();
    return choice.text.trim() ? choice : { ...choice, text: label };
  });
}

export function newQuestion(
  format?: Partial<QuestionFormat> & Pick<QuizQuestion, "mediaMode">,
  trueFalseLabels: [string, string] = ["Vrai", "Faux"],
): QuizQuestion {
  const { selectionMode, mediaMode, questionMedia, choiceMedia, questionType } =
    format ?? {};
  return {
    id: crypto.randomUUID(),
    ...(selectionMode ? { selectionMode } : {}),
    ...(questionType ? { questionType } : {}),
    ...(questionMedia || choiceMedia
      ? formatFields({
          questionMedia: questionMedia ?? "text",
          choiceMedia: choiceMedia ?? "text",
        })
      : mediaMode
        ? { mediaMode }
        : {}),
    ...(selectionMode === "multiple" ? { correctChoiceIds: [] } : {}),
    internalTitle: "",
    text: "",
    media: [],
    ...(questionType === "short" ? { acceptedAnswers: [""] } : {}),
    choices:
      questionType === "truefalse"
        ? trueFalseChoices(trueFalseLabels)
        : quizIsTyped({ questionType })
          ? []
          : quizIsArranged({ questionType })
            ? [1, 2, 3].map(() =>
                questionType === "match" ? withPair(newChoice()) : newChoice(),
              )
            : [newChoice(), newChoice()],
    correctChoiceId: null,
    explanation: "",
    explanationMedia: [],
    timing: {},
  };
}
export function newQuiz(): QuizContent {
  return {
    mode: "synchronized-quiz",
    version: 1,
    title: "",
    description: "",
    settings: { ...defaultQuizSettings },
    questions: [],
  };
}
export function duplicateQuestion(question: QuizQuestion): QuizQuestion {
  const copy = structuredClone(question);
  copy.id = crypto.randomUUID();
  copy.choices = copy.choices.map((c) => {
    const id = crypto.randomUUID();
    if (copy.correctChoiceId === c.id) copy.correctChoiceId = id;
    if (copy.correctChoiceIds)
      copy.correctChoiceIds = copy.correctChoiceIds.map((old) =>
        old === c.id ? id : old,
      );
    return {
      ...c,
      id,
      ...(c.pair ? { pair: { ...c.pair, id: crypto.randomUUID() } } : {}),
    };
  });
  return copy;
}

/** Question types: a choice with an empty right-hand side to match. */
export function withPair(choice: QuizChoice): QuizChoice {
  return choice.pair
    ? choice
    : { ...choice, pair: { id: crypto.randomUUID(), text: "" } };
}

/**
 * Question types: the fields to write when the organizer switches a question
 * to another type. Written choices are kept when the new type has choices;
 * a short answer starts from the former correct answer when there was one.
 */
export function questionTypeFields(
  q: QuizQuestion,
  format: QuestionFormat,
  trueFalseLabels: [string, string],
): Partial<QuizQuestion> {
  const type = format.questionType;
  const correctIds = quizCorrectChoiceIds(q);
  const written = q.choices.map(({ pair: _pair, ...c }) => c);
  const choices = (() => {
    if (quizIsTyped({ questionType: type })) return [];
    const base = written.length
      ? written
      : [
          newChoice(),
          newChoice(),
          ...(quizIsArranged({ questionType: type }) ? [newChoice()] : []),
        ];
    if (type === "truefalse") return trueFalseChoices(trueFalseLabels, base);
    if (type === "match")
      return base
        .slice(0, QUIZ_ARRANGE_MAX)
        .map((c, i) =>
          q.choices[i]?.pair ? { ...c, pair: q.choices[i].pair } : withPair(c),
        );
    if (type === "order") return base.slice(0, QUIZ_ARRANGE_MAX);
    return base;
  })();
  const keyed = !type || type === "truefalse";
  const accepted =
    type === "short"
      ? q.acceptedAnswers?.length
        ? q.acceptedAnswers
        : [q.choices.find((c) => correctIds.includes(c.id))?.text.trim() ?? ""]
      : undefined;
  return {
    selectionMode: format.selectionMode,
    questionType: type,
    ...formatFields(
      quizIsArranged({ questionType: type }) ||
        quizIsTyped({ questionType: type })
        ? { ...format, choiceMedia: "text" }
        : format,
      { ...q, choices },
    ),
    choices,
    acceptedAnswers: accepted,
    // The silhouette belongs to the word cloud alone.
    cloudShape: type === "wordcloud" ? q.cloudShape : undefined,
    cloudMask: type === "wordcloud" ? q.cloudMask : undefined,
    correctChoiceIds:
      keyed && format.selectionMode === "multiple"
        ? correctIds.filter((id) => choices.some((c) => c.id === id))
        : undefined,
    correctChoiceId:
      keyed && format.selectionMode === "single"
        ? (correctIds.find((id) => choices.some((c) => c.id === id)) ?? null)
        : null,
  };
}
export function duplicateQuiz(content: QuizContent): QuizContent {
  return {
    ...structuredClone(content),
    questions: content.questions.map(duplicateQuestion),
  };
}
/** Keep generated IDs stable until the copy operation is confirmed. */
export function createQuizDuplicator() {
  let pending:
    | { key: string; payload: { workspaceId: string; content: QuizContent } }
    | undefined;
  return {
    prepare(activity: QuizActivity) {
      const content = activity.content;
      // The quiz library lists quizzes only; a word cloud or a poll is copied elsewhere.
      if (!quizIsQuiz(content)) throw new Error("invalid_content");
      const key = activity.id + ":" + activity.revision;
      if (pending?.key !== key)
        pending = {
          key,
          payload: {
            workspaceId: activity.workspaceId,
            content: duplicateQuiz(content),
          },
        };
      return pending.payload;
    },
    confirm(payload: object) {
      if (pending?.payload === payload) pending = undefined;
    },
  };
}
export function moveItem<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= items.length) return items;
  const copy = [...items];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}
/**
 * A question that carries images is an illustrated question. Older template
 * drafts declared them as text only, which the server refuses on save.
 */
export function withConsistentMedia(content: QuizContent): QuizContent {
  if (
    !content.questions.some(
      (q) => q.mediaMode !== "images" && questionHasImages(q),
    )
  )
    return content;
  return {
    ...content,
    questions: content.questions.map((q) =>
      q.mediaMode !== "images" && questionHasImages(q)
        ? { ...q, mediaMode: "images" }
        : q,
    ),
  };
}
/** Advisory only: the server checks media availability and permissions again at open. */
export function quizReadiness(content: QuizContent): string[] {
  const issues: string[] = [];
  if (!content.title.trim()) issues.push("title");
  if (!content.questions.length) issues.push("questions");
  content.questions.forEach((q, i) => {
    if (!q.text.trim() && !q.media.length) issues.push(`questions.${i}.text`);
    if (content.settings.pace === "self" && q.questionType === "wordcloud")
      issues.push(`questions.${i}.questionType`);
    if (quizIsTyped(q)) {
      if (
        q.questionType === "short" &&
        !(q.acceptedAnswers ?? []).some((a) => normalizeQuizText(a))
      )
        issues.push(`questions.${i}.acceptedAnswers`);
      return;
    }
    if (q.choices.length < 2) issues.push(`questions.${i}.choices`);
    q.choices.forEach((c, j) => {
      if (!c.text.trim() && !c.media.length)
        issues.push(`questions.${i}.choices.${j}`);
      else if (q.questionType === "match" && !c.pair?.text.trim())
        issues.push(`questions.${i}.pairs.${j}`);
    });
    if (q.questionType === "poll" || quizIsArranged(q)) {
      // A poll has no correct answer; an ordering's key is its written order.
    } else if (q.selectionMode === "multiple") {
      const issue = multipleChoiceKeyIssue(q);
      if (issue === "missing_incorrect_choice")
        issues.push(`questions.${i}.incorrectChoice`);
      else if (issue) issues.push(`questions.${i}.correctChoiceIds`);
    } else if (!q.choices.some((c) => c.id === q.correctChoiceId))
      issues.push(`questions.${i}.correctChoiceId`);
  });
  return issues;
}
