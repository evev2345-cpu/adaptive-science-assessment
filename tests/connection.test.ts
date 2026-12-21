import test from "node:test";
import assert from "node:assert/strict";
import {
  assign,
  learningState,
  makeRoom,
  next,
  submit,
  summary,
} from "../src/classroom.ts";
import { bank } from "../src/bank.ts";
import { predictions } from "../src/content.ts";
import { mock } from "../src/mock.ts";
import { attempt, parseAttempt } from "../src/attempt.ts";
import { evaluateAttempt } from "../server/ollama.ts";

function lesson() {
  const room = makeRoom("검증", false);
  room.phase = 3;
  const s = room.students[0];
  Object.assign(s, {
    choice: predictions[0],
    reason: "찍음",
    explain: "저항이 커지면 전류도 증가한다.",
  });
  submit(s);
  return { room, s };
}
test("수업을 닫아도 한 번 관찰된 오개념이 단순 미확인보다 우선한다", () => {
  const { room, s } = lesson();
  assert.equal(next(s, room.config)?.id, "resistance");
  room.config.max = 0;
  assert.equal(next(s, room.config), undefined);
  room.phase = 4;
  assign(room);
  assert.equal(s.target, "resistance");
  assert.equal(s.targetReason, "오개념 의심");
  assert.equal(learningState(room, s, "resistance"), "추가 확인 필요");
  assert.equal(summary(room).submitted, 1);
});
test("교정된 개념은 건너뛰고 다음 미확인 개념을 배정", () => {
  const { room, s } = lesson();
  const q = next(s, room.config)!;
  s.log.push(mock.check(q, q.answer, q.why));
  assert.equal(next(s, room.config)?.id, "voltage");
  room.phase = 4;
  assign(room);
  assert.equal(s.target, "voltage");
});
test("연습은 도달에 영향을 주지 않고 재확인은 학생과 교사 화면에 동일하게 반영", () => {
  const { room, s } = lesson();
  room.config.required = ["resistance"];
  room.phase = 4;
  assign(room);
  const before = summary(room);
  const [, , practice, retest] = bank.resistance;
  s.practice = mock.check(practice, practice.answer, practice.why);
  assert.deepEqual(summary(room, true), before);
  s.retest = mock.check(retest, retest.answer, retest.why);
  const after = summary(room, true);
  assert.equal(after.achieved, 1);
  assert.equal(after.pending, 0);
  assert.deepEqual(after.stats[0].counts, [1, 0, 0, 0, 0]);
  assert.equal(learningState(room, s, "resistance", true), "이해 근거 확보");
  assert.deepEqual(summary(room), before);
  room.config.min = 2;
  assert.equal(summary(room, true).achieved, 0);
  s.retest = mock.check(retest, retest.wrong, retest.trap);
  assert.equal(summary(room, true).stats[0].counts[3], 1);
});
test("같은 항목의 이력만 제공하고 과거 답 인용과 오답의 승격을 막는다", () => {
  const { s } = lesson();
  const [follow, , practice, retest] = bank.resistance;
  s.log.push(mock.check(follow, follow.wrong, follow.trap));
  s.practice = mock.check(practice, practice.answer, practice.why);
  const text = "전압이 같으면 저항이 4배일 때 전류는 1/4배다.";
  const input = attempt(s, retest, "재확인", retest.answer, retest.why, text);
  assert.deepEqual(
    input.context.history.map((h) => h.stage),
    ["수업", "후속", "연습"],
  );
  assert.deepEqual(parseAttempt(input), input);
  assert.equal(
    parseAttempt({ ...input, context: { ...input.context, stage: "연습" } }),
    undefined,
  );
  const proposal = { mark: "근거 있음", quote: practice.why, note: "확인" };
  // Reject the old quote. The current response independently proves the ratio.
  const verified = evaluateAttempt("fixture", input, proposal);
  assert.equal(verified.quote, text);
  assert.equal(verified.verification, "설명 검증");
  assert.equal(verified.mark, "근거 있음");
  const vague = attempt(
    s,
    retest,
    "재확인",
    retest.answer,
    retest.why,
    "처음과 같아요.",
  );
  assert.equal(evaluateAttempt("fixture", vague, proposal).mark, "근거 부족");
  assert.equal(evaluateAttempt("fixture", vague, proposal).quote, undefined);
  proposal.quote = text;
  assert.equal(evaluateAttempt("fixture", input, proposal).mark, "근거 있음");
  assert.notEqual(
    evaluateAttempt("fixture", { ...input, answer: retest.wrong }, proposal)
      .mark,
    "근거 있음",
  );
  assert.equal(
    evaluateAttempt("fixture", input, { ...proposal, mark: "근거 부족" }).mark,
    "근거 있음",
  );
});
