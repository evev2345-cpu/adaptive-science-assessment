import { concepts, ids, predictions, promptP, responsePrompt } from "./content.ts";
import { application } from "./calculation.ts";
import { relation } from "./relations.ts";
import { observations } from "./observations.ts";
import { type Mark } from "./engine.ts";
import type { AIProvider } from "./provider.ts";
export const mock: AIProvider<false> = {
  diagnose({ choice, reason, rows, explain, assessment }) {
    const text = (reason + " " + explain).replaceAll(/\s/g, "").toLowerCase();
    const poe = { choice, reason, rows, explain };
    const obs = observations(poe, true);
    const promptE = responsePrompt(assessment);

    return ids.map((id) => {
      if (id === "voltage" || id === "resistance") {
        const claim = relation({ ...poe, reason: "" }, id, obs);
        if (claim && claim.mark !== "정성적 근거") {
          return {
            id,
            prompt: promptE,
            correct: id === "voltage" ? choice === predictions[0] : null,
            ...claim,
          };
        }
      }
      if (id === "data" && obs.quote)
        return {
          id,
          stage: "설명" as const,
          prompt: promptE,
          response: obs.quote,
          correct: null,
          mark: "근거 있음" as const,
        };
      if (id === "apply") {
        const result = application(poe);
        if (result)
          return { id, prompt: promptE, stage: "설명" as const, ...result };
      }
      const error =
        (id === "resistance" &&
          /저항.{0,5}(커|크|높|증가|두배).{0,8}전류.{0,4}(커|크|증가|늘|두배)|저항.{0,5}전류.{0,3}정비례|전류.{0,5}저항.{0,3}정비례/.test(
            text,
          )) ||
        (id === "voltage" &&
          /전압.{0,5}(커|증가|높).{0,8}전류.{0,3}(감소|줄|작)|전압.{0,5}전류.{0,3}반비례|전류.{0,5}전압.{0,3}반비례/.test(
            text,
          ));
      const supported =
        id !== "data" &&
        id !== "apply" &&
        concepts[id].pattern.test(text) &&
        !/아니|않|아님/.test(text);
      const mark: Mark = error
        ? "개념 오류 의심"
        : supported
          ? "근거 있음"
          : !/[가-힣a-z0-9]/.test(text)
            ? "판독 불가"
            : "근거 부족";
      return {
        id,
        prompt: promptP,
        response: [choice, reason, explain].join(" · "),
        correct: id === "voltage" ? choice === predictions[0] : null,
        mark,
      };
    });
  },
  check(q, a, r) {
    const correct = a === q.answer;
    return {
      id: q.id,
      prompt: q.text,
      response: a + " · " + r,
      correct,
      mark:
        r === q.trap
          ? "개념 오류 의심"
          : a === "모르겠다" || r !== q.why
            ? "근거 부족"
            : correct
              ? "근거 있음"
              : q.id === "apply" || q.id === "current"
                ? "계산 실수"
                : "근거 부족",
    };
  },
};
