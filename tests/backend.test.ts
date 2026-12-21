import test from "node:test";
import assert from "node:assert/strict";
import {
  externalBackend,
  ProviderError,
  type Generation,
} from "../server/backend.ts";
import { createProvider } from "../server/assessment.ts";
import { bank } from "../src/bank.ts";
import { ids, predictions } from "../src/content.ts";
const alias = "external:fixture";
const input = {
  choice: predictions[0],
  reason: "그냥요",
  explain: "잘 모르겠어요",
  rows: [{ v: 6, r: 6 }],
  studentName: "PRIVATE",
};
const summary = { topic: "R", direct: 2, selected: 1, repeat: 1 };
const q = bank.resistance[0];
test("외부 모의 모델도 원문 검증 및 물리 계산을 공유한다", async () => {
  const backend = externalBackend(alias, ["diagnose"], async (req) => {
    assert.equal(req.task, "diagnose");
    const payload = JSON.parse(req.messages[1].content);
    assert.deepEqual(payload.measurements, [{ volts: 6, ohms: 6, amps: 1 }]);
    assert.ok(!JSON.stringify(payload).includes("PRIVATE"));
    return JSON.stringify(
      Object.fromEntries(
        ids.map((id) => [
          id,
          { mark: "근거 있음", quote: "전류는 전압에 정비례한다", note: "" },
        ]),
      ),
    );
  });
  const log = await createProvider(backend, alias).diagnose(input);
  assert.equal(log.length, 5);
  assert.equal(log[1].model, alias);
  assert.equal(log[1].response, "");
  assert.notEqual(log[1].mark, "근거 있음");
});
test("후속은 선택 검증을 우선하고 이력 필드를 제한한다", async () => {
  const calls: Generation[] = [];
  const provider = createProvider(
    externalBackend(alias, ["check"], async (req) => {
      calls.push(req);
      return JSON.stringify({
        mark: "근거 있음",
        quote: "저항과 전류는 반비례해요",
        note: "",
      });
    }),
    alias,
  );
  await provider.check(q, q.answer, q.why);
  assert.equal(calls.length, 0);
  const prior = {
    stage: "수업" as const,
    prompt: "실험",
    response: "모르겠음",
    mark: "근거 부족" as const,
    name: "PRIVATE",
  };
  const result = await provider.check(q, q.answer, q.why, {
    stage: "후속",
    explanation: "저항과 전류는 반비례해요",
    history: [prior],
  });
  assert.equal(result.mark, "근거 있음");
  assert.equal(calls[0].task, "check");
  assert.ok(!JSON.stringify(calls).includes("PRIVATE"));
});
test("브리핑 전용 허용 목록에서 다른 작업, 다른 모델과 원문을 차단한다", async () => {
  let calls = 0;
  const backend = externalBackend(alias, ["briefing"], async (req) => {
    calls++;
    assert.equal(req.task, "briefing");
    return '{"choice":"B"}';
  });
  const provider = createProvider(backend, alias);
  await assert.rejects(provider.diagnose(input), ProviderError);
  await assert.rejects(
    createProvider(backend, "external:other").choosePrompt(summary),
    ProviderError,
  );
  await assert.rejects(
    provider.choosePrompt({ ...summary, quote: "PRIVATE" }),
    ProviderError,
  );
  assert.equal(calls, 0);
  assert.deepEqual(await provider.choosePrompt(summary), { choice: "B" });
  assert.equal(calls, 1);
});
test("빈 허용 목록은 전송하지 않는다", async () => {
  let calls = 0;
  const backend = externalBackend(alias, [], async () => {
    calls++;
    return "";
  });
  assert.deepEqual(await backend.models(), []);
  await assert.rejects(
    createProvider(backend, alias).choosePrompt(summary),
    ProviderError,
  );
  assert.equal(calls, 0);
});
test("모의 공급자 오류, 민감한 예외와 잘못된 응답은 결과로 전달하지 않는다", async () => {
  for (const raw of [
    "INVALID",
    '{\"choice\":\"C\"}',
    '{"choice":"A","extra":"PRIVATE"}',
    "x".repeat(32001),
    "",
  ]) {
    const p = createProvider(
      externalBackend(
        alias,
        ["briefing", "diagnose", "check"],
        async () => raw,
      ),
      alias,
    );
    await assert.rejects(p.choosePrompt(summary), ProviderError);
    await assert.rejects(p.diagnose(input), ProviderError);
    await assert.rejects(
      p.check(q, q.answer, q.why, {
        stage: "후속",
        history: [],
        explanation: "직접 설명",
      }),
      ProviderError,
    );
  }
  const p = createProvider(
    externalBackend(alias, ["briefing"], async () => {
      throw Error("PRIVATE_KEY");
    }),
    alias,
  );
  await assert.rejects(
    p.choosePrompt(summary),
    (e) => e instanceof ProviderError && !e.message.includes("PRIVATE_KEY"),
  );
});
test("응답 지연 시 취소 신호를 보내고 재시도하지 않는다", async () => {
  let aborted = false,
    calls = 0;
  const p = createProvider(
    externalBackend(
      alias,
      ["briefing"],
      async (_, signal) => {
        calls++;
        signal.addEventListener("abort", () => {
          aborted = true;
        });
        return new Promise<string>(() => {});
      },
      20,
    ),
    alias,
  );
  await assert.rejects(p.choosePrompt(summary), ProviderError);
  assert.ok(aborted);
  assert.equal(calls, 1);
});
