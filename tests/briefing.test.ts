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

test("다른 문장과 독립적인 오류 인용은 살리고 번복과 부정은 보류", () => {
  const room = sample();
  for (const s of room.students.slice(0, 2)) {
    const q = s.explain;
    s.explain = "전압이 커지면 전류가 증가한다. " + q + ".";
  }
  assert.equal(run(room).groups.R.length, 2);
  const s = room.students[0],
    q = s.log.find((x) => x.id === "resistance")!.response;
  for (const text of [
    q + "는 말은 틀렸어요.",
    q + ". 이건 틀렸어요.",
    q + ". 실제로는 반대로 줄어든다.",
    q + ". 저항이 증가하면 전류는 감소한다.",
    q + ". 방금 말은 취소할게요.",
  ]) {
    s.explain = text;
    assert.equal(run(room).lead, null, text);
  }
});
test("직접 작성한 후속 이유의 인용 누락만 복원", () => {
  const room = sample(),
    s = room.students[0],
    q = bank.resistance[0];
  const e = mock.check(q, q.wrong, q.trap);
  const text = "저항이 커지면 전류도 커져요";
  e.response += " · " + text;
  s.log.push(e);
  const row = run(room).groups.R[0];
  assert.equal(row.quote, text);
  assert.equal(row.kind, "직접 서술");
  assert.equal(e.response.slice(row.offset), text);
  e.quote = "없는 말";
  assert.equal(run(room).lead, null);
  delete e.quote;
  e.response += " · 이건 틀렸어요";
  assert.equal(run(room).lead, null);
});
test("배정 개념과 다른 재확인은 과거 오류를 가리거나 새로 만들 수 없다", () => {
  const room = sample(),
    s = room.students[0],
    q = bank.resistance[3];
  s.target = "voltage";
  s.retest = mock.check(q, q.answer, q.why);
  assert.equal(run(room).groups.R.length, 2);
  s.log.find((e) => e.id === "resistance")!.mark = "근거 부족";
  s.retest = mock.check(q, q.wrong, q.trap);
  assert.equal(run(room).groups.R.length, 1);
});
test("동률에서는 최다 유형만 함께 표시", () => {
  const room = sample();
  for (const s of room.students.slice(0, 2)) {
    const v = s.log.find((e) => e.id === "voltage")!;
    v.response = "전압을 올리면 전류는 줄어든다";
    v.mark = "개념 오류 의심";
    s.explain += ". " + v.response;
  }
  const result = run(room);
  assert.equal(result.lead, null);
  assert.equal(result.tie, true);
  assert.equal(result.groups.V.length, 2);
  assert.equal(result.groups.R.length, 2);
});

test("전체 설명만 저장된 경우 관련 문장 한 곳만 인용", () => {
  const room = sample(),
    s = room.students[0],
    q = s.explain;
  const e = s.log.find((x) => x.id === "resistance")!;
  e.response = s.explain = "전압이 커지면 전류가 증가한다. " + q + ".";
  const row = run(room).groups.R[0];
  assert.equal(row.quote, q);
  assert.equal(row.offset, s.explain.indexOf(q));
  e.response = s.explain += " 아니, 저항이 커지면 전류는 줄어든다.";
  assert.equal(run(room).lead, null);
});

for (const tail of [
  "아니 전압이랑 헷갈려서 틀렸어.",
  "실험해 보니 결과가 달랐다.",
  "근데 내가 헷갈렸다.",
  "그건 내 옛날 생각이다.",
  "전압으로 착각했어요.",
  "전압이랑 혼동했어.",
  "앞에서 한 말은 잘못 썼어.",
  "관찰하니 예상과 달라요.",
]) {
  test("번복·불확실성은 현재 주장 집계에서 보류 · " + tail, () => {
    const r = sample(),
      s = r.students[0];
    s.explain += ". " + tail;
    assert.equal(run(r).groups.R.length, 1);
    assert.equal(run(r).lead, null);
  });
}
test("다른 변인의 독립 설명은 허용하고 예측 뒤 명시한 설명은 설명으로 인용", () => {
  const r = sample(),
    s = r.students[0];
  const e = s.log.find((x) => x.id === "resistance")!;
  s.explain = "두 전압의 크기가 다르다. " + s.explain;
  s.reason = "모르겠어요";
  s.log.unshift({ ...e, stage: "예측", response: s.reason, mark: "근거 부족" });
  const row = run(r).groups.R.find((x) => x.student === 1);
  assert.equal(row?.stage, "설명");
  assert.equal(row?.quote, e.response);
  assert.equal(row?.repeat, false);
  assert.deepEqual(
    buildTeacherOverview(r)
      .studentProfiles[0].tracks.find((t) => t.id === "resistance")
      ?.steps.map((x) => x.phase),
    ["예측", "설명"],
  );
  const q = bank.resistance[0];
  s.log.push(mock.check(q, q.wrong, q.trap));
  const later = run(r).groups.R.find((x) => x.student === 1);
  assert.equal(later?.stage, "후속");
  assert.equal(later?.repeat, true);
});
test("최신 예측은 설명 또는 후속으로 승격하지 않음", () => {
  const r = sample(),
    s = r.students[0],
    q = bank.resistance[0];
  s.log.push({ ...mock.check(q, q.wrong, q.trap), stage: "예측" });
  assert.equal(run(r).lead, null);
});
