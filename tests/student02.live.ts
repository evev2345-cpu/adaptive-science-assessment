// Opt-in local Gemma replay. No browser storage is read or modified.
import assert from "node:assert/strict";
import test from "node:test";
import { ollama } from "../server/ollama.ts";
import { attempt } from "../src/attempt.ts";
import { bank } from "../src/bank.ts";
import { makeRoom, next, summary } from "../src/classroom.ts";
import { predictions } from "../src/content.ts";

const model = process.env.GEMMA_MODEL || "gemma4:e4b";
const provider = ollama(model);
const room = makeRoom("PDF 재구성", false);
room.phase = 3;
const s = room.students[1];
Object.assign(s, {
  step: 3,
  choice: predictions[3],
  reason: "모르겠어용",
  explain: "전압이랑 전류랑은 비례관계에 있어요\n저항이랑은 반비례 같아요",
  rows: [
    { v: 3, r: 6 },
    { v: 6, r: 6 },
    { v: 6, r: 12 },
  ],
});
const cases = [
  ["voltage", "전류와 전압은 비례해요", true],
  ["resistance", "반비례하는것 같아요", true],
  ["data", "C는 혼자 10옴이에용", true],
  ["voltage", "전압이 커지면 전류는 줄어들어요", false],
  ["resistance", "저항이 커지면 전류도 커져요", false],
  ["resistance", "잘 모르겠어요", false],
  ["data", "오늘 점심은 맛있어요", false],
  ["data", "전압과 저항을 모두 바꿔야 해요", false],
] as const;
test(model + " · 학생 02의 직접 설명과 대조 응답", async (t) => {
  s.log = await provider.diagnose(s);
  const replay = structuredClone(s);
  for (const [id, text, positive] of cases) {
    await t.test(id + " · " + text, async () => {
      const q = bank[id][0];
      const { context } = attempt(replay, q, "후속", q.answer, q.why, text);
      const result = await provider.check(q, q.answer, q.why, context);
      console.log({
        text,
        mark: result.mark,
        quote: result.quote,
        verification: result.verification,
        note: result.note,
      });
      if (positive) {
        const question = next(s, room.config);
        s.log.push(result);
        assert.equal(question?.text, q.text);
        assert.equal(result.mark, "근거 있음");
        assert.ok(result.quote && text.includes(result.quote));
      } else assert.notEqual(result.mark, "근거 있음");
    });
  }
  assert.equal(summary(room).achieved, 1);
  assert.equal(summary(room).pending, 0);
});
