import test from "node:test";
import assert from "node:assert/strict";
import { evaluateAttempt, parseEvidence } from "../server/ollama.ts";
import { attempt } from "../src/attempt.ts";
import { bank, probes } from "../src/bank.ts";
import { makeRoom } from "../src/classroom.ts";
import { mock } from "../src/mock.ts";
import { ids } from "../src/content.ts";
import { advice, change } from "../src/inquiry.ts";
import type { Mark } from "../src/engine.ts";

const room = makeRoom("QA", true);
const s = room.students[3];
const check = (
  text: string,
  quote = "",
  mark: Mark = "근거 부족",
  q = probes.resistance,
) => {
  const stage =
    q === bank.resistance[2]
      ? "연습"
      : q === bank.resistance[3]
        ? "재확인"
        : "후속";
  return evaluateAttempt(
    "fixture",
    attempt(s, q, stage, q.answer, q.why, text),
    { quote, mark, note: "과거 오류" },
  );
};
test("QA · 과거 오개념이나 인용 실패와 현재 근거를 분리", () => {
  const text = "같은 전압에서 저항이 2배가 되면 전류는 절반이 된다.";
  assert.equal(check(text).mark, "근거 있음");
  assert.equal(check(text, text.replaceAll(" ", ""), "근거 있음").quote, text);
  assert.equal(
    check("", bank.resistance[2].why, "개념 오류 의심", bank.resistance[2])
      .mark,
    "근거 있음",
  );
  const final = "같은 전압에서 저항이 네 배이면 전류는 4분의 1이 된다.";
  const e = check(final, "과거에 쓴 답", "근거 부족", bank.resistance[3]);
  assert.equal(e.mark, "근거 있음");
  assert.equal(e.quote, final);
});
test("QA · 선택이 맞아도 반대 설명, 틀린 배수, 불명확한 설명은 승격하지 않음", () => {
  for (const text of [
    "저항이 커지면 전류도 커진다",
    "같은 전압에서 저항이 두 배면 전류는 3분의 1이 된다.",
    "잘 모르겠다",
    "같은 전압에서 저항이 2배면 전류는 절반이 아니다.",
    "전압이 같으면 저항이 2배면 전류는 절반이다. 저항과 전류는 정비례한다.",
  ]) {
    assert.notEqual(check(text, text, "근거 있음").mark, "근거 있음", text);
  }
  assert.equal(check("무관한 문장", "과거 답", "근거 있음").mark, "근거 부족");
});
test("QA · 과거 예상의 부정과 측정값 자체의 부정 구분", () => {
  const pair = "3V에서 0.5A, 6V에서 1A";
  const raw = JSON.stringify(
    Object.fromEntries(
      ids.map((id) => [id, { quote: "", note: "", mark: "근거 부족" }]),
    ),
  );
  for (const [explain, valid] of [
    [`전류가 변하지 않을 줄 알았는데 ${pair}였다.`, true],
    [`처음엔 아닐 거라 생각했지만 실제로는 ${pair}였다.`, true],
    [`${pair}라는 값은 잘못됐다.`, false],
    [`변하지 않을 줄 알았는데 ${pair}라는 결과는 아니다.`, false],
    [`잘못된 측정값은 ${pair}였다.`, false],
  ] as const) {
    const p = { ...s, reason: "변하지 않을 것 같다", explain };
    for (const log of [mock.diagnose(p), parseEvidence(raw, p, "fixture")])
      assert.equal(log[3].mark === "근거 있음", valid, explain);
  }
});
test("QA · 03 예측 근거 보존과 측정값 기반 발문", () => {
  assert.match(change(room.students[2])!, /예측.*정비례/);
  const student = { ...s, rows: [...s.rows, { v: 6, r: 12 }] };
  assert.match(advice(room, student, "resistance"), /1 A.*0.5 A/);
});
