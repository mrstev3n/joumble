import type { QuizControlAction, QuizSnapshot } from "../../../shared/quiz.ts";
export function availableQuizCommands(data: QuizSnapshot): QuizControlAction[] {
  if (data.session.phase === "finished") return [];
  if (!data.control?.canDrive)
    return data.control?.canClaimDriver === false ? [] : ["claim_driver"];
  const { phase, paused, hold } = data.session;
  const actions: QuizControlAction[] = [];
  if (phase === "draft") return ["open"];
  if (phase === "lobby") actions.push("start");
  if (
    ["countdown", "question", "reveal", "intermission", "results"].includes(
      phase,
    )
  )
    actions.push(paused ? "resume" : "pause");
  if (!paused && phase === "question")
    actions.push("close_question", "cancel_question");
  if (!paused && phase === "results")
    actions.push(hold ? "release_hold" : "hold");
  if (!paused && phase === "reveal")
    actions.push(hold ? "release_hold" : "hold", "next", "cancel_question");
  if (!["draft", "results", "finished"].includes(phase)) actions.push("stop");
  return actions;
}
