import { concepts, ids, predictions, promptP } from "./content.ts";
import { amps, type Mark } from "./engine.ts";
import type { AIProvider } from "./provider.ts";
export const mock: AIProvider<false> = {
  diagnose({ choice, reason, rows, explain }) {
    const text = (reason + " " + explain).replaceAll(/\s/g, "").toLowerCase();
    const matches = [
      ...text.matchAll(
        /(\d+(?:\.\d+)?)(?:v|볼트).{0,5}?(\d+(?:\.\d+)?)(?:a|암페어)/g,
      ),
    ];
    const cited = rows.filter((a) =>
      matches.some(
        (m) => +m[1] === a.v && Math.abs(+m[2] - amps(a.v, a.r)) < 0.00051,
      ),
    );
    const observed = cited.some((a) =>
      cited.some((b) => a.r === b.r && a.v !== b.v),
    );
    const calc = text.match(
      /(\d+(?:\.\d+)?)[/÷](\d+(?:\.\d+)?)=(\d+(?:\.\d+)?)/,
    );
    const slip =
      calc &&
      +calc[2] > 0 &&
      Math.abs(+calc[1] / +calc[2] - +calc[3]) > 0.00051;
    return ids.map((id) => {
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
        (concepts[id].pattern.test(text) || (id === "data" && observed)) &&
        !/아니|않|아님/.test(text);
      const mark: Mark = error
        ? "개념 오류 의심"
        : id === "apply" && slip && supported
          ? "계산 실수"
          : supported
            ? "근거 있음"
            : !/[가-힣a-z0-9]/.test(text)
              ? "판독 불가"
              : "근거 부족";
      return {
        id,
        prompt: promptP,
        response: [choice, reason, explain].join(" · "),
        correct:
          id === "voltage"
            ? choice === predictions[0]
            : id === "apply" && slip
              ? false
              : null,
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
