import test from "node:test";
import assert from "node:assert/strict";
import { makeSampleRooms } from "../src/sampleRooms.ts";
import { summary } from "../src/classroom.ts";

test("1반은 빈 20명, 2반은 다양한 가상 응답 20명", () => {
  const [first, second] = makeSampleRooms();
  assert.deepEqual([first.name, second.name], ["2학년 1반", "2학년 2반"]);
  assert.equal(first.students.length, 20);
  assert.equal(second.students.length, 20);
  assert.ok(first.students.every((s) =>
    s.step === 0 && !s.choice && !s.reason && !s.explain &&
    s.rows.length === 0 && s.log.length === 0
  ));
  assert.equal(summary(first).submitted, 0);
  assert.equal(summary(second).submitted, 20);
  assert.ok(second.students.every((s) => s.step === 3 && s.log.length === 5));
  assert.ok(second.students.some((s) => s.explain.includes("야르")));
  assert.ok(second.students.some((s) => s.explain.includes("6/3=3")));
  assert.ok(second.students.some((s) => s.explain.includes("처음 생각이 틀렸")));
  assert.ok(second.students.every((s) => s.log.every((e) => !e.model)));
});
