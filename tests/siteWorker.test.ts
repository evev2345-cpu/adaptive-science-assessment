import test from "node:test";
import assert from "node:assert/strict";
import worker from "../server/siteWorker.ts";
import { googleAlias } from "../server/google.ts";

const endpoint = "https://science.example/api/local/";
const headers = { "X-Science-Lab": "1", "Content-Type": "application/json" };

test("비밀값이 없으면 모델을 노출하지 않고 Mock 모드를 사용할 수 있다", async () => {
  const result = await worker.fetch(new Request(endpoint + "models", { headers }), {});
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), []);
});

test("Site API는 같은 사이트 요청과 고정 모델 별칭만 수락한다", async () => {
  const denied = await worker.fetch(new Request(endpoint + "models", { headers: { ...headers, Origin: "https://other.example" } }), { GOOGLE_API_KEY: "test" });
  assert.equal(denied.status, 403);
  const invalid = await worker.fetch(new Request(endpoint + "diagnose", {
    method: "POST", headers, body: JSON.stringify({ model: "arbitrary", input: {} }),
  }), { GOOGLE_API_KEY: "test" });
  assert.equal(invalid.status, 400);
  assert.doesNotMatch(await invalid.text(), /test/);
  const noKey = await worker.fetch(new Request(endpoint + "check", {
    method: "POST", headers, body: JSON.stringify({ model: googleAlias, input: {} }),
  }), {});
  assert.equal(noKey.status, 400);
});
