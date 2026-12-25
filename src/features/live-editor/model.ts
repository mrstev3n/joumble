import {
  QUIZ_CLOUD_WORDS_DEFAULT,
  QUIZ_POLL_MODE,
  QUIZ_WORDCLOUD_MODE,
  defaultQuizSettings,
  type QuizLiveContent,
  type QuizLiveMode,
  type QuizQuestion,
} from "../../../shared/quiz.ts";
import { newChoice } from "../quiz-editor/model.ts";

/** The question of a word cloud or a poll, empty. A poll starts with two answers. */
function newLiveQuestion(mode: QuizLiveMode): QuizQuestion {
  return {
    id: crypto.randomUUID(),
    questionType: mode === QUIZ_WORDCLOUD_MODE ? "wordcloud" : "poll",
    // A cloud may show an image with its question; a poll is text only.
    ...(mode === QUIZ_WORDCLOUD_MODE
      ? { mediaMode: "images" as const, questionMedia: "images" as const }
      : {}),
    internalTitle: "",
    text: "",
    media: [],
    choices: mode === QUIZ_POLL_MODE ? [newChoice(), newChoice()] : [],
    correctChoiceId: null,
    explanation: "",
    explanationMedia: [],
    timing: {},
  };
}

export function newLiveContent(mode: QuizLiveMode): QuizLiveContent {
  return {
    mode,
    version: 1,
    title: "",
    description: "",
    settings: { ...defaultQuizSettings },
    questions: [newLiveQuestion(mode)],
    ...(mode === QUIZ_WORDCLOUD_MODE
      ? {
          cloud: {
            wordsPerParticipant: QUIZ_CLOUD_WORDS_DEFAULT,
            durationSeconds: null,
          },
        }
      : { poll: { votes: "live" as const } }),
  };
}

/** A copy with its own question and answer ids; images keep their versions. */
export function duplicateLive(content: QuizLiveContent): QuizLiveContent {
  const copy = structuredClone(content);
  copy.questions = copy.questions.map((q) => ({
    ...q,
    id: crypto.randomUUID(),
    choices: q.choices.map((c) => ({ ...c, id: crypto.randomUUID() })),
  }));
  return copy;
}

/** Collection times the editor offers, in seconds; null leaves it open. */
export const liveDurations: (number | null)[] = [
  null,
  30,
  60,
  90,
  120,
  180,
  300,
  600,
];
