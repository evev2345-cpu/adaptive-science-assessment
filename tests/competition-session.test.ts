import { test } from "node:test";
import assert from "node:assert/strict";
import { makeSampleRooms } from "../src/sampleRooms.ts";
import { lessonCloseCounts, next, submit } from "../src/classroom.ts";
import { observations } from "../src/observations.ts";
import { mock } from "../src/mock.ts";

test("종료 집계는 모든 학생을 한 번씩 세고 후속 미완료는 제출자 안에서만 센다", () => {
  const [room, samples] = makeSampleRooms();
  const unfinished = structuredClone(samples.students[1]);
  const exhausted = structuredClone(unfinished);
  const prompt = next(exhausted, room.config)!;
  exhausted.log.push(...Array.from({ length: 3 }, () => mock.check(prompt, "모르겠다", "모르겠다")));
  room.students[0].reason = "작성 중";
  room.students[1].step = 1;
  room.students[2] = unfinished;
  room.students[3] = exhausted;
  const counts = lessonCloseCounts(room);
  assert.deepEqual(counts, { notStarted: 16, unfinished: 2, submitted: 2, followUpRemaining: 1 });
  assert.equal(counts.notStarted + counts.unfinished + counts.submitted, room.students.length);
});

test("Mock은 각각으로 연결된 실제 측정값만 인정하고 틀린 수치나 부정은 인정하지 않는다", () => {
  const [room] = makeSampleRooms();
  const s = room.students[0];
  s.rows = [{ v: 3, r: 6 }, { v: 6, r: 6 }];
  const quote = "3 V와 6 V에서 각각 0.5 A와 1 A";
  s.explain = quote + "가 나왔어요.";
  submit(s);
  assert.equal(observations(s, true).verified.get("v"), quote);
  assert.equal(s.log.find((e) => e.id === "data")?.mark, "근거 있음");
  for (const explain of [quote + "가 나온 건 아니에요.", quote.replace("1 A", "2 A") + "였어요."]) {
    assert.equal(observations({ ...s, explain }, true).verified.size, 0);
  }
});
