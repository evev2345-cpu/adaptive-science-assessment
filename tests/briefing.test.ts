import { test } from "node:test";
import assert from "node:assert/strict";
import { briefing } from "../src/briefing.ts";
import { makeRoom, type Room } from "../src/classroom.ts";
import { buildTeacherOverview } from "../src/teacherOverview.ts";
import { bank } from "../src/bank.ts";
import { mock } from "../src/mock.ts";
import { ids } from "../src/content.ts";
import { briefingInput } from "../server/ollama.ts";
function sample() {
  const r = makeRoom("합성", false);
  r.phase = 4;
  for (const s of r.students.slice(0, 2)) {
    s.step = 3;
    s.explain = "저항이 커지면 전류도 커진다";
    s.log = ids.map((id) => ({
      id,
      prompt: "설명",
      response: id === "resistance" ? s.explain : "",
      stage: "설명",
      mark: id === "resistance" ? "개념 오류 의심" : "근거 부족",
      correct: null,
    }));
  }
  return r;
}
const run = (r: Room) => briefing(r, buildTeacherOverview(r));
test("종료 뒤 오류 보존, 연습 제외, 불확실한 재확인 보류", () => {
  const r = sample(),
    s = r.students[0],
    q = bank.resistance[2];
  s.target = "resistance";
  s.practice = mock.check(q, q.answer, q.why);
  assert.equal(run(r).lead, "R");
  s.retest = mock.check(bank.resistance[3], "모르겠다", "모르겠다");
  assert.equal(run(r).lead, null);
  assert.equal(run(r).unresolved, 1);
});
test("재관찰은 한 명으로 세고 이유 선택과 직접 작성을 분리", () => {
  const r = sample(),
    q = bank.resistance[0];
  r.students[0].log.push(mock.check(q, q.wrong, q.trap));
  const g = run(r).groups.R;
  assert.equal(g.length, 2);
  assert.equal(g[0].repeat, true);
  assert.equal(g[0].kind, "선택한 이유");
  assert.equal(g[1].kind, "직접 서술");
});
test("부정·위조·검토 중인 인용과 선택 개념 제외", () => {
  const r = sample(),
    s = r.students[0],
    text = s.explain;
  for (const value of [text + "는 주장은 틀렸어요", "모르겠다"]) {
    s.explain = value;
    assert.equal(run(r).lead, null);
  }
  s.explain = text;
  const e = s.log.find((x) => x.id === "resistance")!;
  e.verification = "교사 확인";
  assert.equal(run(r).lead, null);
  delete e.verification;
  r.config.required = ["voltage"];
  assert.equal(run(r).groups.R.length, 0);
});
test("서버는 검증된 주제와 정수 집계만 허용", () => {
  const value = { topic: "R", direct: 1, selected: 1, repeat: 0 };
  assert.ok(briefingInput(value));
  for (const patch of [
    { topic: "__proto__" },
    { quote: "원문" },
    { repeat: 3 },
    { direct: -1 },
    { selected: 0.3 },
    { direct: 0 },
  ])
    assert.ok(!briefingInput({ ...value, ...patch }));
});
