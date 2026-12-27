import test from "node:test";
import assert from "node:assert/strict";
import { googleAlias, googleBackend } from "../server/google.ts";
import type { Generation } from "../server/backend.ts";

const task: Generation = {
  task: "briefing", maxTokens: 32,
  schema: { type: "object", properties: { choice: { type: "string" } } },
  messages: [{ role: "system", content: "교사 안내" }, { role: "user", content: "학생 자료" }],
};
const list = { models: [
  { name: "models/gemma-4-31b-it", displayName: "Gemma 4 31B", supportedGenerationMethods: ["generateContent"] },
  { name: "models/gemma-4-26b-a4b-it", displayName: "Gemma 4 26B", supportedGenerationMethods: ["generateContent"] },
] };
const reply = () => Response.json({ candidates: [{ content: { parts: [{ text: '{"choice":"B"}' }] }, finishReason: "STOP" }] });

test("AI Studio 31B를 먼저 사용하고 서버 비밀값만 헤더로 전달한다", async () => {
  const urls: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    urls.push(String(input));
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "private-test-key");
    assert.doesNotMatch(String(input), /private-test-key|학생 자료/);
    if (urls.length === 1) return Response.json(list);
    const body = JSON.parse(String(init?.body));
    assert.match(body.contents[0].parts[0].text, /학생 자료/);
    assert.equal(body.generationConfig.maxOutputTokens, 1024);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.deepEqual(body.generationConfig.responseSchema, {
      type: "OBJECT", properties: { choice: { type: "STRING" } },
    });
    return reply();
  };
  const backend = googleBackend("private-test-key", fetcher);
  assert.deepEqual(await backend.models(), [googleAlias]);
  assert.equal(await backend.complete(googleAlias, task), '{"choice":"B"}');
  assert.equal(urls.length, 2);
  assert.match(urls[1], /gemma-4-31b-it:generateContent$/);
});

test("31B 한도 오류에서만 26B를 한 번 호출한다", async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    calls.push(String(input));
    if (calls.length === 1) return Response.json(list);
    if (calls.length === 2) return new Response("quota", { status: 429 });
    return reply();
  };
  assert.equal(await googleBackend("test-key", fetcher).complete(googleAlias, task), '{"choice":"B"}');
  assert.match(calls[1], /31b-it/);
  assert.match(calls[2], /26b-a4b-it/);
  assert.equal(calls.length, 3);
});

test("POE 진단 출력 한도는 다섯 항목의 JSON을 마칠 만큼 확보한다", async () => {
  const requests: any[] = [];
  const fetcher: typeof fetch = async (_input, init) => {
    if (!init?.method) return Response.json(list);
    requests.push(JSON.parse(String(init.body)));
    return reply();
  };
  await googleBackend("test-key", fetcher).complete(googleAlias, { ...task, task: "diagnose", maxTokens: 1800 });
  assert.equal(requests[0].generationConfig.maxOutputTokens, 4096);
  assert.equal(requests[0].generationConfig.responseMimeType, "application/json");
});

test("잘못된 요청이나 키 부재는 모델 호출·자동 전환을 하지 않는다", async () => {
  let calls = 0;
  const fetcher: typeof fetch = async () => {
    calls++;
    return calls === 1 ? Response.json(list) : new Response("invalid", { status: 400 });
  };
  const backend = googleBackend("test-key", fetcher);
  await assert.rejects(backend.complete(googleAlias, task));
  assert.equal(calls, 2);
  await assert.rejects(backend.complete("arbitrary", task));
  assert.equal(calls, 2);
  const empty = googleBackend("", fetcher);
  assert.deepEqual(await empty.models(), []);
  assert.equal(calls, 2);
});

test("두 모델 모두 바쁠 때는 실패를 알려주며 결과를 만들어내지 않는다", async () => {
  let calls = 0;
  const waits: number[] = [];
  const fetcher: typeof fetch = async () => {
    calls++;
    return calls === 1 ? Response.json(list) : new Response("busy", { status: 503 });
  };
  await assert.rejects(
    googleBackend("test-key", fetcher, async (ms) => { waits.push(ms); }).complete(googleAlias, task),
    /모델 사용량이 많습니다/,
  );
  assert.equal(calls, 4);
  assert.equal(waits.length, 1);
  assert.ok(waits[0] >= 2000 && waits[0] < 2500);
});
