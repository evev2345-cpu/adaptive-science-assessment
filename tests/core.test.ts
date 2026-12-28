import { mock } from "../src/mock.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { amps, status, statuses } from "../src/engine.ts";
import {
  assign,
  openNext,
  stageProgress,
  submitStage,
  blank,
  makeRoom,
  next,
  submit,
  summary,
} from "../src/classroom.ts";
import { predictions, ids } from "../src/content.ts";
import { bank } from "../src/bank.ts";
function sample(explain: string) {
  const s = blank();
  s.choice = predictions[0];
  s.reason = "예상";
  s.rows = [
    { v: 3, r: 6 },
    { v: 6, r: 6 },
  ];
  s.explain = explain;
  submit(s);
  return s;
}
const config = makeRoom("시험", false).config;
test("모든 슬라이더 조건에서 V=IR, 전압과 저항 변화", () => {
  for (let v = 1; v <= 12; v++)
    for (let r = 1; r <= 12; r++)
      assert.ok(Math.abs(amps(v, r) * r - v) < 1e-10);
  assert.equal(amps(3, 6), 0.5);
  assert.equal(amps(6, 6), 1);
  assert.equal(amps(6, 12), 0.5);
});
test("정답만 제시하면 확인 필요", () => {
  const s = sample("찍었다");
  assert.equal(s.log[1].correct, true);
  assert.equal(status(s.log, "voltage", 1), statuses[1]);
  assert.equal(next(s, config)?.id, "voltage");
});
test("공식은 이해했지만 계산 실수", () => {
  const e = sample("I=V/R, 6/3=3").log[4];
  assert.equal(e.mark, "계산 실수");
  assert.equal(e.correct, false);
});
test("저항 혼동을 우선 확인하고 반복 시 보충 지도", () => {
  const s = sample("저항이 커지면 전류가 증가한다");
  assert.equal(status(s.log, "resistance", 1), statuses[2]);
  const q = next(s, config)!;
  assert.equal(q.id, "resistance");
  s.log.push(mock.check(q, q.wrong, q.trap));
  assert.equal(status(s.log, "resistance", 1), statuses[3]);
});
test("관찰 기록만으로 관계 이해를 추정하지 않음", () => {
  const s = sample("3V에서 0.5A, 6V에서 1A였다");
  assert.equal(status(s.log, "data", 1), statuses[0]);
  assert.equal(status(s.log, "voltage", 1), statuses[1]);
  assert.equal(
    status(sample("3V에서 0.4A, 6V에서 1A").log, "data", 1),
    statuses[1],
  );
});
test("후속 응답과 최소 근거 수 및 최대 문항 제한", () => {
  const s = sample("모름"),
    q = next(s, config)!;
  s.log.push(mock.check(q, q.answer, q.why));
  assert.equal(status(s.log, "voltage", 1), statuses[0]);
  assert.equal(status(s.log, "voltage", 2), statuses[1]);
  assert.equal(next(s, { ...config, max: 1 }), undefined);
  assert.notEqual(
    next(s, { required: ["voltage"], min: 2, max: 3 })?.text,
    q.text,
  );
});
test("종료 시 미확인과 미제출 분리, 과제 전후 집계", () => {
  const room = makeRoom("시험", false);
  room.config.required = ["resistance"];
  room.students[0] = sample("저항이 커지면 전류가 증가한다");
  room.students[1] = sample("저항과 전류는 반비례한다");
  assert.deepEqual(summary(room).stats[0].counts, [1, 0, 1, 0, 0]);
  assign(room);
  assert.equal(room.assigned, false);
  room.phase = 4;
  assign(room);
  assert.equal(summary(room).submitted, 2);
  assert.deepEqual(summary(room).stats[0].counts, [1, 1, 0, 0, 0]);
  const q = bank.resistance[3];
  room.students[0].retest = mock.check(q, q.answer, q.why);
  assert.equal(summary(room, true).achieved, 2);
  assert.equal(summary(room).achieved, 1);
});
test("문항 은행 중복과 정답 및 오개념 경로", () => {
  for (const id of ids) {
    assert.equal(new Set(bank[id].map((x) => x.text)).size, 4);
    for (const q of bank[id]) {
      assert.notEqual(q.answer, q.wrong);
      assert.equal(mock.check(q, q.answer, q.why).mark, "근거 있음");
      assert.equal(mock.check(q, q.wrong, q.trap).mark, "개념 오류 의심");
    }
  }
});
test("미완료 판독 불가, 종료 시 추가 확인 및 학생별 배부", () => {
  const r = makeRoom("시험", false);
  const s = blank();
  s.reason = "???";
  s.explain = "...";
  submit(s);
  assert.equal(status(s.log, "voltage", 1), statuses[4]);
  assert.equal(status(s.log, "voltage", 1, true), statuses[1]);
  r.students[0] = s;
  r.students[1] = sample("전압과 전류는 정비례한다");
  r.phase = 4;
  assign(r);
  assert.equal(s.target, "voltage");
  assert.equal(r.students[1].target, "resistance");
});
test("교사가 연 단계까지만 제출하며 늦은 학생도 예측을 건너뛰지 않는다", () => {
  const r = makeRoom("시험", false),
    [s, late] = r.students;
  assert.equal(r.phase, 0);
  submitStage(s, r);
  assert.equal(s.step, 0);
  s.reason = "예상";
  s.choice = predictions[0];
  submitStage(s, r);
  assert.equal(stageProgress(r).count, 1);
  s.rows = [
    { v: 3, r: 6 },
    { v: 6, r: 6 },
  ];
  submitStage(s, r);
  assert.equal(s.step, 1);
  openNext(r);
  assert.equal(stageProgress(r).count, 0);
  submitStage(s, r);
  assert.equal(s.step, 2);
  assert.equal(late.step, 0);
  openNext(r);
  s.explain = "설명";
  submitStage(s, r);
  assert.equal(stageProgress(r).count, 1);
  assert.equal(r.phase, 2);
  assert.equal(s.step, 2);
  openNext(r);
  openNext(r);
  assert.equal(r.phase, 3);
  assert.equal(stageProgress(r).count, 0);
  submitStage(s, r);
  assert.equal(s.step, 3);
  assert.equal(s.assessment, "exit-v1");
  assert.equal(stageProgress(r).count, 1);
  r.phase = 4;
  openNext(r);
  late.choice = "선택";
  late.reason = "이유";
  submitStage(late, r);
  assert.equal(late.step, 0);
  assert.equal(r.phase, 4);
});
