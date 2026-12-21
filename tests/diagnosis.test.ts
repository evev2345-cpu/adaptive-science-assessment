import test from "node:test";
import assert from "node:assert/strict";
import { parseEvidence } from "../server/ollama.ts";
import { makeRoom, next, summary } from "../src/classroom.ts";
import { ids, predictions, type Id } from "../src/content.ts";
import { mock } from "../src/mock.ts";
import { status, type Evidence, type Poe, type Mark } from "../src/engine.ts";

// Synthetic model messages exercise server validation. They are not Gemma traces.
const demo = makeRoom("가상", true);
const rows = [
  { v: 3, r: 6 },
  { v: 6, r: 6 },
];
function answer(explain: string, fields: Partial<Poe> = {}): Poe {
  return {
    choice: predictions[0],
    reason: "잘 모르겠다",
    rows,
    explain,
    ...fields,
  };
}
const candidate = (quote: string, mark: Mark = "근거 있음") => ({
  mark,
  quote,
  note: "모델 제안",
});
function diagnose(
  p: Poe,
  claims: Partial<Record<Id, ReturnType<typeof candidate>>> = {},
) {
  const message = Object.fromEntries(
    ids.map((id) => [id, claims[id] ?? candidate("", "근거 부족")]),
  );
  const log = parseEvidence(JSON.stringify(message), p, "test-double");
  for (const e of log) {
    if (e.response)
      assert.ok(
        (e.stage === "설명" ? p.explain : p.reason).includes(e.response),
        e.response,
      );
  }
  return log;
}
const get = (log: Evidence[], id: Id) => log.find((e) => e.id === id)!;
test("03 · 공식, 나눗셈, 실제 저항, 전이를 분리하고 후속 정답에서만 도달", () => {
  const s = structuredClone(demo.students[2]);
  s.log = diagnose(s, { apply: candidate(s.explain) });
  const e = get(s.log, "apply");
  assert.equal(e.mark, "계산 실수");
  assert.equal(e.correct, false);
  assert.ok(e.calculation?.formula);
  assert.equal(e.calculation.checks[0].expected, 2);
  assert.equal(e.calculation.checks[0].context, "unmatched");
  assert.match(e.note!, /6 Ω/);
  const c = { required: ["apply"] as Id[], min: 1, max: 2 };
  const room = { ...demo, students: [s], config: c };
  assert.equal(summary(room).achieved, 0);
  const q = next(s, c)!;
  assert.equal(q.id, "apply");
  s.log.push(mock.check(q, q.wrong, q.why));
  assert.equal(summary(room).achieved, 0);
  const second = next(s, c)!;
  assert.notEqual(second.text, q.text);
  s.log.push(mock.check(second, second.answer, second.why));
  assert.equal(summary(room).achieved, 1);
  assert.equal(next(s, c), undefined);
  assert.equal(status(s.log, "apply", 2), "추가 확인 필요");
});
test("전이 근거를 공식 암기, 기록 재계산, 임의 대입과 구별", () => {
  for (const text of [
    "I=V/R",
    "전압을 저항으로 나눈다",
    "I = V / R, 6/3=2",
    "I=V/R. 6/6=1",
    "12/4=3",
  ]) {
    const e = get(diagnose(answer(text), { apply: candidate(text) }), "apply");
    assert.equal(e.mark, "근거 부족", text);
  }
  for (const [explain, expected] of [
    ["다른 회로에서 9 V, 2 Ω이면 I=V/R, 9 ÷ 2 = 4.5 A", "근거 있음"],
    ["다른 회로에서 9 V, 2 Ω이면 I=V/R, 9 ÷ 2 = 4 A", "계산 실수"],
    ["12V / 4Ω = 3A", "근거 있음"],
    ["I=V/R, 3/6=0.5, 6/6=2", "계산 실수"],
    ["I=V/R, 6/0=0", "계산 실수"],
  ]) {
    const p = answer(explain);
    assert.equal(get(diagnose(p), "apply").mark, expected, explain);
    assert.equal(get(mock.diagnose(p), "apply").mark, expected);
  }
});
test("08·09 · 반비례 언급 복원과 전압 자료 판정은 독립적", () => {
  for (const s of demo.students.slice(7, 9)) {
    const log = diagnose(s);
    const r = get(log, "resistance");
    assert.equal(r.mark, "정성적 근거");
    assert.match(r.response, /반비례/);
    assert.doesNotMatch(r.response, /3V/);
    assert.match(r.note!, /직접 검증 자료가 아닙니다/);
    assert.equal(get(log, "data").mark, "근거 있음");
    assert.equal(next({ ...s, log }, demo.config)?.id, "resistance");
  }
});
test("12 · 예측과 수정 설명을 분리하고 남은 오류를 먼저 확인", () => {
  const p = answer(
    "3V·0.5A와 6V·1A였다. 저항 6Ω 고정, 전압 2배에 전류 2배. 일정 전압에서 저항을 높이면 전류도 커진다.",
    {
      choice: predictions[2],
      reason: "전압을 높이면 저항도 커져 전류가 그대로다.",
    },
  );
  for (const quote of ["", "전압도 전류도 두 배로 늘었다", p.reason]) {
    const log = diagnose(p, { voltage: candidate(quote, "개념 오류 의심") });
    const v = get(log, "voltage");
    assert.equal(v.correct, false);
    assert.equal(v.stage, "설명");
    assert.equal(v.mark, "근거 있음");
    assert.match(v.response, /전류 2배/);
    assert.doesNotMatch(v.response, /그대로/);
    assert.equal(get(log, "data").mark, "근거 있음");
    assert.equal(get(log, "resistance").mark, "개념 오류 의심");
    const s = { ...demo.students[1], ...p, log };
    const q = next(s, demo.config)!;
    assert.equal(q.id, "resistance");
    log.push(mock.check(q, q.answer, q.why));
    assert.equal(next(s, demo.config), undefined);
    assert.equal(summary({ ...demo, students: [s] }).achieved, 1);
  }
});
test("관계 표현과 오개념을 구별하고 한 항목의 근거를 다른 항목에 쓰지 않는다", () => {
  const cases: [Id, string, Mark][] = [
    [
      "voltage",
      "저항이 일정할 때 전압이 세 배라면 전류도 3배이다.",
      "근거 있음",
    ],
    ["voltage", "저항이 일정하면 전류는 전압에 정비례한다.", "근거 있음"],
    ["voltage", "전압을 낮추면 전류도 줄어든다.", "정성적 근거"],
    ["voltage", "전압이 증가하면 전류는 감소한다.", "개념 오류 의심"],
    [
      "voltage",
      "저항을 고정하고 전압을 3배로 하면 전류는 2배가 된다.",
      "개념 오류 의심",
    ],
    [
      "resistance",
      "같은 전압에서 저항이 두 배면 전류는 절반으로 줄어든다.",
      "근거 있음",
    ],
    ["resistance", "전압이 일정하면 전류는 저항에 반비례해요.", "근거 있음"],
    ["resistance", "저항이 작아질수록 전류가 늘어난다.", "정성적 근거"],
    [
      "resistance",
      "전압을 고정하면 전류는 저항에 정비례해요.",
      "개념 오류 의심",
    ],
    ["resistance", "저항과 전류가 반비례하는지는 모르겠다.", "근거 부족"],
    [
      "resistance",
      "전압이 일정할 때 저항과 전류는 반비례하지 않는다.",
      "근거 부족",
    ],
    [
      "resistance",
      "저항이 증가하면 전류가 감소한다. 저항을 키우면 전류가 증가한다.",
      "근거 부족",
    ],
  ];
  for (const [id, text, expected] of cases) {
    const e = get(diagnose(answer(text)), id);
    assert.equal(e.mark, expected, text);
  }
});
test("원문에 없는 인용, 무관한 실재 문구, 표만 있는 경우는 보류", () => {
  for (const explain of [
    "찍었다",
    "저항이 6Ω이다",
    "전류가 흐른다",
    "3V에서 0.5A였다.",
  ]) {
    const log = diagnose(answer(explain), {
      current: candidate(explain),
      voltage: candidate(explain),
      resistance: candidate("저항과 전류는 반비례"),
      data: candidate(explain),
      apply: candidate(explain),
    });
    for (const e of log) {
      assert.equal(e.mark, "근거 부족");
      assert.equal(e.response, "");
    }
  }
  const definition = "전류는 1초 동안 이동한 전하량이다.";
  const current = get(
    diagnose(answer(definition), {
      current: candidate("1초동안 이동한 전하량"),
    }),
    "current",
  );
  assert.equal(current.mark, "근거 있음");
  assert.equal(current.response, "1초 동안 이동한 전하량");
});
test("서로 다른 고정 변인, 잘못된 수치와 중복 측정값", () => {
  const recorded = [
    { v: 4, r: 2 },
    { v: 4, r: 4 },
  ];
  for (const [text, mark] of [
    ["2Ω에서 2A, 4Ω에서 1A", "근거 있음"],
    ["2Ω에서 1A, 4Ω에서 2A", "근거 부족"],
    ["4Ω에서 1A, 4Ω에서 1A", "근거 부족"],
  ]) {
    const log = diagnose(answer(text, { rows: recorded }), {
      data: candidate(text),
    });
    assert.equal(get(log, "data").mark, mark);
    assert.equal(get(log, "resistance").mark, "근거 부족");
  }
});
test("별도 회로 설명에서만 새로운 조건의 계산 결과 인정", () => {
  for (const [text, expected] of [
    ["다른 회로에 10볼트, 5옴을 연결하면 전류는 2암페어다.", "근거 있음"],
    ["10V에서 5Ω일 때 전류는 3A다.", "근거 부족"],
    ["이번 실험은 6V / 3Ω = 2A였다.", "근거 부족"],
    ["다른 회로로 바꾼다면 6V / 3Ω = 2A이다.", "근거 있음"],
    ["저항은 6Ω이었다. 6V에서 1A다.", "근거 부족"],
  ]) {
    assert.equal(
      get(diagnose(answer(text), { apply: candidate(text) }), "apply").mark,
      expected,
      text,
    );
  }
});
test("예측이 맞아도 뒤의 명시적 반례를 보존하며 같은 문장 내 수정도 구별", () => {
  const reason = "저항이 일정하면 전류는 전압에 정비례한다.";
  for (const [text, expected] of [
    ["전압이 높아지면 전류는 오히려 작아진다.", "개념 오류 의심"],
    ["전압과 전류가 정비례하는지는 모르겠다.", "근거 부족"],
    [
      "전압이 커지면 전류가 줄어든다고 생각했지만 실제로는 저항이 일정하면 전압이 2배일 때 전류도 두 배가 되었다.",
      "근거 있음",
    ],
  ]) {
    const v = get(
      diagnose(answer(text, { reason }), { voltage: candidate(reason) }),
      "voltage",
    );
    assert.equal(v.correct, true);
    assert.equal(v.stage, "설명");
    assert.equal(v.mark, expected, text);
  }
});
test("모델의 유효한 자연어 근거와 선택 정답만 있는 경우를 구분", () => {
  const phrase = "저항을 고정하면 전류가 전압과 같은 비율로 바뀐다";
  const v = get(
    diagnose(answer(phrase), { voltage: candidate(phrase) }),
    "voltage",
  );
  assert.equal(v.mark, "근거 있음");
  assert.equal(v.response, phrase);
  assert.equal(
    get(diagnose(answer("예측과 같다.")), "voltage").mark,
    "근거 부족",
  );
});

test("실제 문장을 인용해도 고정한 저항과 전압 변화는 저항 변화의 증거가 아니다", () => {
  const phrase = "저항을 6Ω으로 고정하고 전압이 커지면 전류도 커진다.";
  const log = diagnose(answer(phrase), {
    resistance: candidate(phrase),
    voltage: candidate(phrase),
  });
  assert.equal(get(log, "resistance").response, "");
  assert.equal(get(log, "resistance").mark, "근거 부족");
  assert.equal(get(log, "voltage").mark, "정성적 근거");
});

// These are constructed model proposals from the read-only review, not
// transcripts of previous live Gemma sessions.
test("모의 모델의 과대 판정 · 단위 접두사와 전류 환산을 검증", () => {
  for (const [text, expected] of [
    ["새 회로에서 12V/4Ω=3mA", "계산 실수"],
    ["12 V ÷ 4 Ω = 3 밀리암페어", "계산 실수"],
    ["12V/4Ω=3A", "근거 있음"],
    ["12V/4Ω=3000 mA", "근거 있음"],
    ["12V/4Ω=3000000 µA", "근거 있음"],
    ["12V/4Ω=3MA", "계산 실수"],
    ["12V/4Ω=3V", "계산 실수"],
  ]) {
    const e = get(diagnose(answer(text), { apply: candidate(text) }), "apply");
    assert.equal(e.mark, expected, text);
    assert.ok(e.response.endsWith(text.split("=")[1].trim()), text);
    assert.equal(e.correct, expected === "근거 있음");
  }
});
test("모의 모델의 과대 판정 · 측정 쌍 바깥에 있는 부정 표현도 확인", () => {
  const pair = "3V에서 0.5A와 6V에서 1A";
  for (const text of [
    pair + "는 잘못된 값이다.",
    pair + "는 맞지 않는다.",
    "틀린 기록은 " + pair + "다.",
    pair + "가 아니다.",
  ]) {
    const log = diagnose(answer(text), { data: candidate(pair) });
    assert.equal(get(log, "data").mark, "근거 부족", text);
    assert.equal(get(log, "data").response, "");
  }
  for (const text of [
    pair + "였다. 처음 예상은 틀렸다.",
    "3V에서 500mA, 6V에서 1A",
  ]) {
    assert.equal(get(diagnose(answer(text)), "data").mark, "근거 있음", text);
  }
});
