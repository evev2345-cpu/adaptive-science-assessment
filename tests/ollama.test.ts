import test from "node:test";
import assert from "node:assert/strict";
import { models, validInput, parseEvidence, ollama } from "../server/ollama.ts";
import { ids, predictions } from "../src/content.ts";
import { status } from "../src/engine.ts";
const model = "gemma4:e4b";
const voltage = "저항을 그대로 두면 전압을 올렸을때 전류도 늘어나요!";
const resistance = "저항을 높이면 전류는 떨어질 것 같아요";
const input = {
  choice: predictions[0],
  reason: "뭔가... 그렇게 될것 같음",
  explain: voltage + " " + resistance,
  rows: [
    { v: 3, r: 6 },
    { v: 6, r: 6 },
  ],
};
const output = Object.fromEntries(
  ids.map((id) => [
    id,
    { mark: "근거 부족", quote: "", note: "추가 확인 필요" },
  ]),
);
output.voltage = {
  mark: "정성적 근거",
  quote: voltage,
  note: "정비례 관계 추가 확인",
};
output.resistance = {
  mark: "정성적 근거",
  quote: resistance,
  note: "전압 일정 조건 추가 확인",
};
test("Ollama 목록에서 로컬 Gemma 4만 선택하며 측정값과 답안만 보낸다", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url.endsWith("tags"))
      return Response.json({
        models: [
          { name: model },
          { name: "gemma4:cloud" },
          { name: "gemma4:large", remote_host: "external" },
          { name: "gemma3:4b" },
        ],
      });
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, model);
    assert.deepEqual(body.format.required, ids);
    assert.equal(body.stream, false);
    const sent = JSON.parse(body.messages[1].content);
    assert.match(sent.question.P, /저항을 6 Ω/);
    assert.match(sent.question.E, /전압을 6 V로 유지하고 저항을 6 Ω에서 12 Ω/);
    assert.equal(sent.explain, input.explain);
    assert.equal(sent.reason, input.reason);
    assert.deepEqual(Object.keys(sent).sort(), [
      "choice",
      "explain",
      "measurements",
      "question",
      "reason",
    ]);
    assert.deepEqual(
      sent.measurements.map((m: any) => m.amps),
      [0.5, 1],
    );
    return Response.json({ message: { content: JSON.stringify(output) } });
  });
  assert.deepEqual(await models(), [model]);
  await assert.rejects(ollama("gemma4:cloud").diagnose(input), /다시 선택/);
  const student = { ...input, assessment: "exit-v1" as const, name: "private", actions: [1], log: ["private"] };
  const log = await ollama(model).diagnose(student);
  assert.equal(calls.filter((s) => s.endsWith("/chat")).length, 1);
  assert.equal(log[1].response, voltage);
  assert.equal(log[2].response, resistance);
  assert.equal(log[1].correct, true);
  assert.equal(status(log, "voltage", 1), "추가 확인 필요");
  assert.equal(log[0].response, "");
});
test("잘못된 인용은 근거로 채택하지 않고 누락되거나 잘못된 스키마는 거절한다", () => {
  const fake = {
    ...output,
    voltage: {
      mark: "근거 있음",
      quote: "전압과 전류가 정비례한다",
      note: "부적절",
    },
  };
  const e = parseEvidence(JSON.stringify(fake), input, model)[1];
  assert.equal(e.response, "");
  assert.equal(e.mark, "근거 부족");
  assert.throws(() => parseEvidence("{}", input, model));
  assert.throws(() =>
    parseEvidence(
      JSON.stringify({ ...output, current: { mark: "통과" } }),
      input,
      model,
    ),
  );
  assert.ok(validInput(input));
  assert.ok(!validInput({ ...input, rows: [{ r: 0, v: 3 }] }));
});
test("서버 연결 실패, 시간 초과와 잘못된 응답은 Mock으로 자동 대체하지 않는다", async (t) => {
  const f = t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  await assert.rejects(ollama(model).diagnose(input), /연결/);
  f.mock.mockImplementation(async () => {
    throw new DOMException("slow", "TimeoutError");
  });
  await assert.rejects(models(), /초과/);
  f.mock.mockImplementation(async () =>
    Response.json({
      models: [{ name: model }],
      message: { content: "broken" },
    }),
  );
  await assert.rejects(ollama(model).diagnose(input), /형식/);
});
