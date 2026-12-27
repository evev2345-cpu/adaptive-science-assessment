import test from "node:test";
import assert from "node:assert/strict";
import { bank } from "../src/bank.ts";
import { evaluateAttempt } from "../server/assessment.ts";
import type { Stage } from "../src/attempt.ts";
import type { Evidence } from "../src/engine.ts";
const original =
  "답은 절반으로 골랐는데 사실 저항이 커지면 전류도 커지는지 줄어드는지 헷갈려요";
function assess(
  explanation: string,
  mark: Evidence["mark"] = "근거 있음",
  stage: Stage = "후속",
  id: "voltage" | "resistance" = "resistance",
  quote = explanation,
) {
  const q = bank[id][stage === "연습" ? 2 : stage === "재확인" ? 3 : 0];
  return evaluateAttempt(
    "fixture",
    {
      question: q,
      answer: q.answer,
      reason: q.why,
      context: {
        stage,
        explanation,
        history: [
          {
            stage: "수업",
            prompt: "이전 설명",
            response: "저항이 커지면 전류도 커진다",
            mark: "개념 오류 의심",
          },
        ],
      },
    },
    { mark, quote, note: "모의 후보" },
  );
}
for (const mark of ["근거 있음", "근거 부족", "개념 오류 의심"] as const) {
  test("학생 10 · 모델 후보 " + mark + "보다 미결 질문을 우선한다", () => {
    const e = assess(original, mark, "후속", "resistance", "전류도 커지는지");
    assert.deepEqual(
      [e.correct, e.mark, e.verification],
      [true, "근거 부족", "교사 확인"],
    );
    assert.ok(e.response.endsWith(original));
    assert.ok(!e.quote || e.quote === original);
  });
}
for (const [stage, text] of [
  ["후속", "저항이 커지면 전류가 줄어드는지, 커지는지 헷갈림"],
  ["후속", "전류가 늘지 줄지 모르겠어요"],
  ["연습", "전류가 증가하는지 감소하는지"],
  ["재확인", "저항을 올리면 전류가 커질까 작아질까"],
  ["후속", "전류가 더 흐르는 건지 덜 흐르는 건지 혼란스러워요"],
  ["후속", "저항이 커지면 전류가 커지는 건가요"],
  ["후속", "전류가 늘어나는지 그대로인지 확신이 없어요"],
  ["후속", "전류가 두 배인지 절반인지 헷갈려요"],
] as const) {
  test(stage + " · " + text, () => {
    const e = assess(text, "근거 있음", stage);
    assert.equal(e.mark, "근거 부족");
    assert.equal(e.verification, "교사 확인");
  });
}
test("전압 문항도 방향 양자택일을 단정하지 않는다", () => {
  assert.equal(
    assess(
      "전압을 올리면 전류가 늘어나는지 줄어드는지",
      "개념 오류 의심",
      "후속",
      "voltage",
    ).verification,
    "교사 확인",
  );
});
test("명시적 오개념과 타당한 주장 유지", () => {
  assert.equal(assess("저항이 커지면 전류도 커진다").mark, "개념 오류 의심");
  assert.equal(
    assess("전압이 일정하면 저항과 전류는 반비례한다").mark,
    "근거 있음",
  );
});
test("이전의 혼란을 명시적으로 해소한 현재 설명은 보존", () => {
  const now = "전압이 일정하면 저항과 전류는 반비례한다";
  const e = assess(
    "처음에는 늘지 줄지 헷갈렸지만 지금은 " + now,
    "근거 있음",
    "후속",
    "resistance",
    now,
  );
  assert.equal(e.mark, "근거 있음");
});

import { structuredChatBackend } from "../server/structuredChat.ts";
import { createProvider } from "../server/assessment.ts";
import { ProviderError } from "../server/backend.ts";
test("외부 호환 모의 요청도 학생 10의 선택과 불확실성을 구분한다", async () => {
  const name = "external:qa";
  let invoked = 0;
  const backend = structuredChatBackend(
    name,
    "fixture-v1",
    ["check"],
    async (body, { signal }) => {
      invoked++;
      assert.equal(signal.aborted, false);
      assert.equal(body.model, "fixture-v1");
      assert.equal(body.response_format.json_schema.name, "science_check");
      assert.equal(body.response_format.json_schema.strict, true);
      assert.equal(
        JSON.parse(body.messages[1].content).current.explanation,
        original,
      );
      return {
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                mark: "개념 오류 의심",
                quote: "전류도 커지는지",
                note: "모의 후보",
              }),
            },
          },
        ],
      };
    },
  );
  const q = bank.resistance[0];
  const e = await createProvider(backend, name).check(q, q.answer, q.why, {
    stage: "후속",
    history: [],
    explanation: original,
  });
  assert.equal(invoked, 1);
  assert.deepEqual(
    [e.correct, e.mark, e.verification, e.quote],
    [true, "근거 부족", "교사 확인", original],
  );
});
test("거절, 잘림, 복수 후보는 완전한 JSON이어도 채점하지 않는다", async () => {
  const name = "external:qa",
    content = '{"choice":"A"}';
  const ok = { finish_reason: "stop", message: { content } };
  for (const choices of [
    [{ ...ok, finish_reason: "length" }],
    [{ finish_reason: "stop", message: { content, refusal: "denied" } }],
    [ok, ok],
    [],
  ]) {
    const backend = structuredChatBackend(
      name,
      "fixture-v1",
      ["briefing"],
      async () => ({ choices }),
    );
    await assert.rejects(
      createProvider(backend, name).choosePrompt({
        topic: "R",
        direct: 2,
        selected: 0,
        repeat: 0,
      }),
      ProviderError,
    );
  }
});
test("과거 혼란 뒤 명시한 새 오류도 무효화하지 않는다", () => {
  const e = assess(
    "처음에 늘지 줄지 헷갈렸는데 지금은 저항이 커지면 전류도 커진다고 생각해요",
  );
  assert.equal(e.mark, "개념 오류 의심");
});
test("측정 과정 설명의 간접의문은 현재 결론과 구분한다", () => {
  const text = "전류가 어떻게 변하는지 실험해 보니 저항이 커지면 전류도 커진다";
  assert.equal(assess(text).mark, "개념 오류 의심");
});
