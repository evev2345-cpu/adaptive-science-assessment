import type { Student } from "./classroom.ts";
import { bank, probes, type Question } from "./bank.ts";
import { ids } from "./content.ts";
import type { Evidence } from "./engine.ts";
export type Stage = "후속" | "연습" | "재확인";
type Prior = {
  stage: Stage | "수업";
  prompt: string;
  response: string;
  mark: Evidence["mark"];
};
export type Context = { stage: Stage; explanation: string; history: Prior[] };
export type Attempt = {
  question: Question;
  answer: string;
  reason: string;
  context: Context;
};

export function attempt(
  s: Student,
  q: Question,
  stage: Stage,
  answer: string,
  reason: string,
  explanation: string,
): Attempt {
  const history: Prior[] = [];
  function add(e: Evidence, stage: Prior["stage"]) {
    if (e.id === q.id)
      history.push({
        stage,
        prompt: e.prompt,
        response: e.response,
        mark: e.mark,
      });
  }
  s.log.forEach((e, i) => add(e, i < ids.length ? "수업" : "후속"));
  if (stage === "재확인" && s.practice) add(s.practice, "연습");
  return {
    question: q,
    answer,
    reason,
    context: { stage, explanation: explanation.trim(), history },
  };
}

// Only accept questions in the server's bank. Do not accept client answer keys.
export function parseAttempt(value: unknown): Attempt | undefined {
  if (!value || typeof value !== "object") return;
  const { question, answer, reason, context } = value as Attempt;
  if (!question || !ids.includes(question.id) || !context) return;
  const pool = [...bank[question.id], probes[question.id]];
  const index = pool.findIndex((q) => q.text === question.text);
  if (
    index < 0 ||
    context.stage !== ["후속", "후속", "연습", "재확인", "후속"][index]
  )
    return;
  const q = pool[index];
  if (
    ![q.answer, q.wrong, "모르겠다"].includes(answer) ||
    ![q.why, q.trap, "모르겠다"].includes(reason)
  )
    return;
  const { explanation, history, stage } = context;
  if (
    typeof explanation !== "string" ||
    explanation.length > 500 ||
    !Array.isArray(history) ||
    history.length > 4
  )
    return;
  if (
    history.some(
      (h) =>
        !h ||
        ![h.stage, h.prompt, h.response, h.mark].every(
          (s) => typeof s === "string" && s.length <= 1200,
        ),
    )
  )
    return;
  return {
    question: q,
    answer,
    reason,
    context: {
      stage,
      explanation,
      history: history.map(({ stage, prompt, response, mark }) => ({
        stage,
        prompt,
        response,
        mark,
      })),
    },
  };
}
