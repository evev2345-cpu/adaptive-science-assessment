import test from "node:test";
import assert from "node:assert/strict";
import { makeRoom, next, submit } from "../src/classroom.ts";
import { mock } from "../src/mock.ts";
import { change, groups, verdict, advice } from "../src/inquiry.ts";
import { observations } from "../src/observations.ts";
import { predictions, ids } from "../src/content.ts";
import { probes, bank } from "../src/bank.ts";
import { parseAttempt, attempt } from "../src/attempt.ts";
import { parseEvidence } from "../server/ollama.ts";

const rows = [
  { v: 3, r: 6 },
  { v: 6, r: 6 },
  { v: 6, r: 12 },
];
const pairV = "3V에서 0.5A, 6V에서 1A";
const pairR = "6Ω에서 1A, 12Ω에서 0.5A";
function example(explain: string, choice = predictions[2]) {
  const room = makeRoom("가상", false);
  const s = room.students[0];
  Object.assign(s, {
    choice,
    reason: "전압이 높아지면 전류가 작아진다.",
    rows,
    explain,
  });
  submit(s);
  return { room, s };
}
test("고정 변인별 그래프 분리와 두 축의 독립적인 원문 확인", () => {
  const { s } = example(
    pairR +
      ". " +
      pairV +
      ". 저항과 전류는 반비례한다. 전압과 전류는 정비례한다.",
  );
  assert.deepEqual(groups([...rows, rows[1]], "v")[0].points, rows.slice(0, 2));
  assert.deepEqual(groups(rows, "r")[0].points, rows.slice(1));
  assert.equal(groups([rows[0], rows[2]], "r").length, 0);
  assert.equal(observations(s).verified.get("v"), pairV);
  assert.equal(observations(s).verified.get("r"), pairR);
  const raw = Object.fromEntries(
    ids.map((id) => [id, { mark: "근거 부족", quote: "", note: "" }]),
  );
  const log = parseEvidence(JSON.stringify(raw), s, "test");
  assert.deepEqual(
    log.slice(1, 4).map((e) => e.mark),
    Array(3).fill("근거 있음"),
  );
  assert.deepEqual(
    observations({ ...s, explain: pairV + ". " + pairR + "는 잘못된 값이다." })
      .axes,
    ["v"],
  );
  assert.equal(
    observations({ ...s, explain: "저항과 전류는 반비례한다." }).verified.size,
    0,
  );
});
test("예측 오류와 설명 수정, 예측 유보, 남은 오류와 자료만 쓴 경우", () => {
  const text =
    pairV +
    ". 전압이 2배가 되면 전류도 2배가 된다. 저항이 증가하면 전류도 증가한다.";
  const { s } = example(text);
  assert.match(change(s)!, /처음 예측과 달리/);
  assert.equal(s.log[1].correct, false);
  assert.equal(s.log[2].mark, "개념 오류 의심");
  assert.match(change(example(text, predictions[3]).s)!, /보류/);
  assert.match(change(example(pairV).s)!, /더 확인/);
  assert.match(
    change(example("전압과 전류는 반비례한다.", predictions[0]).s)!,
    /예측은 맞았지만/,
  );
});
test("같은 개념에서 계산, 혼동, 미확인의 문항 구별과 재사용 차단", () => {
  const { s, room } = example("I=V/R, 6/3=3. 저항이 증가하면 전류도 증가한다.");
  room.config.required = ["apply"];
  assert.equal(next(s, room.config), probes.apply);
  assert.match(advice(room, s, "apply"), /단위/);
  room.config.required = ["resistance"];
  const q = next(s, room.config)!;
  assert.equal(q, probes.resistance);
  assert.equal(next(example("모르겠다").s, room.config), bank.resistance[0]);
  s.log.push(mock.check(q, q.wrong, q.trap));
  assert.notEqual(next(s, room.config)?.text, q.text);
  for (const probe of Object.values(probes)) {
    const check = attempt(s, probe, "후속", probe.answer, probe.why, "");
    assert.deepEqual(parseAttempt(check), check);
    assert.equal(
      parseAttempt({
        ...check,
        context: { ...check.context, stage: "재확인" },
      }),
      undefined,
    );
  }
  assert.equal(
    verdict(mock.check(q, "모르겠다", "모르겠다")),
    "모르겠다고 응답",
  );
});
