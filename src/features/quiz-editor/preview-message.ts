import {
  quizCorrectChoiceIds,
  type QuizContent,
  type QuizCorrection,
  type QuizPublicQuestion,
  type QuizSnapshot,
} from "../../../shared/quiz.ts";
import {
  quizArrangedIds,
  quizIsArranged,
  quizIsTyped,
  quizShuffledIds,
} from "../../../shared/quiz-question-types.ts";

/** What the editor sends to its preview frame, from the same origin only. */
export interface PreviewMessage {
  type: "joumble-preview";
  content: QuizContent;
  index: number;
  phase: "question" | "correction";
  view: PreviewView;
}
export type PreviewView = "room" | "phone" | "computer";

/** The size each view is drawn at before it is scaled into the editor. */
export const previewSizes: Record<PreviewView, [number, number]> = {
  room: [1920, 1080],
  phone: [390, 844],
  computer: [1280, 800],
};

export const isPreviewMessage = (value: unknown): value is PreviewMessage =>
  typeof value === "object" &&
  value !== null &&
  (value as { type?: unknown }).type === "joumble-preview";

/**
 * A game snapshot built from the draft, for the room's and the participant's
 * own components. Nothing is played: no participant, no answer, no clock. A
 * hidden image stays hidden while the question is open, as in a real game.
 */
export function previewSnapshot(message: PreviewMessage): QuizSnapshot {
  const { content, phase } = message;
  const index = Math.max(
    0,
    Math.min(message.index, content.questions.length - 1),
  );
  const q = content.questions[index];
  const display = q?.media.length ? (q.imageDisplay ?? "visible") : "visible";
  const size = q?.imageTiles === 5 ? 5 : 3;
  const question: QuizPublicQuestion | null = q
    ? {
        id: q.id,
        text: q.text,
        selectionMode: q.selectionMode,
        ...(q.questionType ? { questionType: q.questionType } : {}),
        ...(q.points && q.points > 1 ? { points: q.points } : {}),
        media:
          display === "hidden" && phase === "question"
            ? []
            : q.media.map((m) => ({ ...m })),
        choices: quizIsTyped(q)
          ? []
          : (q.questionType === "order"
              ? quizShuffledIds(
                  "preview:" + q.id,
                  q.choices.map((c) => c.id),
                ).map((id) => q.choices.find((c) => c.id === id)!)
              : q.choices
            ).map((c) => ({ id: c.id, text: c.text, media: c.media })),
        ...(q.questionType === "match"
          ? {
              pairs: quizShuffledIds("preview:" + q.id, quizArrangedIds(q)).map(
                (id) => ({
                  id,
                  text:
                    q.choices.find((c) => c.pair?.id === id)?.pair?.text ?? "",
                }),
              ),
            }
          : {}),
        ...(display === "visible" ? {} : { imageDisplay: display }),
        ...(display === "tiles"
          ? {
              imageTiles: {
                size,
                order: Array.from({ length: size * size }, (_, i) => i),
              },
            }
          : {}),
      }
    : null;
  const correction: QuizCorrection | null =
    q && phase === "correction"
      ? {
          correctChoiceId: q.correctChoiceId,
          correctChoiceIds:
            q.selectionMode === "multiple" ? q.correctChoiceIds : undefined,
          explanation: q.explanation,
          explanationMedia: q.explanationMedia,
          choices: q.choices
            .filter((c) => quizCorrectChoiceIds(q).includes(c.id))
            .map((c) => ({
              id: c.id,
              explanation: c.explanation,
              explanationMedia: c.explanationMedia,
            })),
          cancelled: false,
          ...(q.questionType === "poll"
            ? { counts: Object.fromEntries(q.choices.map((c) => [c.id, 0])) }
            : {}),
          ...(quizIsArranged(q)
            ? {
                correctOrder: quizArrangedIds(q),
                placedCounts: q.choices.map(() => 0),
              }
            : {}),
          ...(q.questionType === "short"
            ? {
                acceptedAnswers: (q.acceptedAnswers ?? []).filter((a) =>
                  a.trim(),
                ),
                acceptedCount: 0,
              }
            : {}),
          ...(q.questionType === "wordcloud" ? { words: [] } : {}),
        }
      : null;
  const answerSeconds =
    q?.timing?.answerSeconds ?? content.settings.answerSeconds;
  return {
    serverNow: new Date().toISOString(),
    role: "projection",
    session: {
      id: "preview",
      code: "",
      title: content.title,
      phase: phase === "correction" ? "reveal" : "question",
      phaseRevision: 0,
      paused: false,
      roundIndex: index,
      questionCount: content.questions.length,
      effectiveTiming: { answerSeconds },
    },
    question,
    correction,
    responseCount: 0,
    participantCount: 0,
    leaderboard: [],
    // Only the fields the room's and participant's views read are drawn here.
  } as unknown as QuizSnapshot;
}
