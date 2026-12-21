// Opt-in only. Uses synthetic inputs, never a browser's saved student data.
import test from "node:test";
import assert from "node:assert/strict";
import { ollama } from "../server/ollama.ts";
import { makeRoom } from "../src/classroom.ts";
import { predictions, type Id } from "../src/content.ts";
import type { Mark, Poe } from "../src/engine.ts";

const students = makeRoom("로컬 검증", true).students;
const model = process.env.GEMMA_MODEL || "gemma4:e4b";
const cases: [string, Poe, Partial<Record<Id, Mark>>][] = [
  ["03", students[2], { apply: "계산 실수" }],
  ["08", students[7], { resistance: "정성적 근거", data: "근거 있음" }],
  ["09", students[8], { resistance: "정성적 근거", data: "근거 있음" }],
  [
    "12 유형 (재구성)",
    {
      choice: predictions[2],
      reason: "전압이 높아지면 저항도 커져서 전류는 그대로일 것이다.",
      rows: [
        { v: 3, r: 6 },
        { v: 6, r: 6 },
      ],
      explain:
        "저항을 6Ω으로 고정했더니 3V에서 0.5A, 6V에서 1A였다. 전압이 두 배일 때 전류도 두 배가 됐다. 같은 전압에서 저항을 높이면 전류도 커진다.",
    },
    { voltage: "근거 있음", data: "근거 있음", resistance: "개념 오류 의심" },
  ],
];
for (const [name, p, expected] of cases) {
  test(model + " 실제 요청 · " + name, async () => {
    const log = await ollama(model).diagnose(p);
    console.table(
      log.map(({ id, stage, correct, mark, response, note }) => ({
        id,
        stage,
        correct,
        mark,
        response,
        note,
      })),
    );
    for (const e of log) {
      if (e.response)
        assert.ok(
          (e.stage === "예측" ? p.reason : p.explain).includes(e.response),
        );
      if (expected[e.id]) assert.equal(e.mark, expected[e.id], e.id);
    }
  });
}

test(model + " 실제 요청 · 같은 개념 후속 → 보충 → 재확인", async () => {
  const provider = ollama(model);
  const s = structuredClone(students[3]);
  s.log = await provider.diagnose(s);
  const { attempt } = await import("../src/attempt.ts");
  const { bank } = await import("../src/bank.ts");
  const [q, , practice, retest] = bank.resistance;
  s.log.push(
    await provider.check(
      q,
      q.wrong,
      q.trap,
      attempt(s, q, "후속", q.wrong, q.trap, "").context,
    ),
  );
  s.practice = await provider.check(
    practice,
    practice.answer,
    practice.why,
    attempt(s, practice, "연습", practice.answer, practice.why, "").context,
  );
  const text = "같은 전압에서 저항이 네 배이면 전류는 4분의 1이 된다.";
  const input = attempt(s, retest, "재확인", retest.answer, retest.why, text);
  const result = await provider.check(
    retest,
    retest.answer,
    retest.why,
    input.context,
  );
  console.table([s.log.at(-1), s.practice, result]);
  assert.equal(s.practice.mark, "근거 있음");
  assert.equal(result.mark, "근거 있음");
  assert.ok(result.quote && text.includes(result.quote));
});

test(model + " 실제 요청 · 04 후속 직접 설명", async () => {
  const { attempt } = await import("../src/attempt.ts");
  const { probes } = await import("../src/bank.ts");
  const q = probes.resistance;
  const text = "같은 전압에서 저항이 2배가 되면 전류는 절반이 된다.";
  const input = attempt(students[3], q, "후속", q.answer, q.why, text);
  const result = await ollama(model).check(q, q.answer, q.why, input.context);
  assert.equal(result.mark, "근거 있음");
  assert.equal(result.quote, text);
});
