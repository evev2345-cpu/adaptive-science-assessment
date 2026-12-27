import { parseAttempt } from "../src/attempt.ts";
import { briefingInput, createProvider, validInput } from "./assessment.ts";
import { ProviderError, type ModelBackend } from "./backend.ts";
import { googleAlias, googleBackend } from "./google.ts";
import { sharedApi, type SharedEnv } from "./shared.ts";

type Env = SharedEnv & { GOOGLE_API_KEY?: string };
const assetMap: Record<string, [string, string]> = "__SCIENCE_LAB_ASSET_MAP__" as unknown as Record<string, [string, string]>;
let cached: { key: string; backend: ModelBackend } | undefined;

function backend(env: Env): ModelBackend {
  const key = env.GOOGLE_API_KEY ?? "";
  if (!cached || cached.key !== key) cached = { key, backend: googleBackend(key) };
  return cached.backend;
}

function json(status: number, value: unknown): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

async function api(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.headers.get("x-science-lab") !== "1" ||
      (request.headers.get("origin") && request.headers.get("origin") !== url.origin))
    return json(403, { error: "이 사이트에서만 연결할 수 있습니다." });
  const path = url.pathname.slice("/api/local/".length);
  const ai = backend(env);
  try {
    if (request.method === "GET" && path === "models") return json(200, await ai.models());
    if (request.method !== "POST" || !["diagnose", "check", "briefing"].includes(path))
      return json(404, { error: "지원하지 않는 요청입니다." });
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      return json(415, { error: "요청 형식을 확인하세요." });
    const length = Number(request.headers.get("content-length"));
    if (length > 16000) return json(413, { error: "입력 크기를 확인하세요." });
    const body = await request.text();
    if (body.length > 16000) return json(413, { error: "입력 크기를 확인하세요." });
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== "object") return json(400, { error: "입력을 확인하세요." });
    const { model, input } = parsed;
    if (model !== googleAlias || !env.GOOGLE_API_KEY)
      return json(400, { error: "AI 모델 연결을 확인하세요." });
    const provider = createProvider(ai, model);
    if (path === "briefing") {
      if (!briefingInput(input)) return json(400, { error: "학급 집계를 확인하세요." });
      return json(200, await provider.choosePrompt(input));
    }
    if (path === "check") {
      const attempt = parseAttempt(input);
      if (!attempt) return json(400, { error: "문항과 응답을 확인하세요." });
      return json(200, await provider.check(attempt.question, attempt.answer, attempt.reason, attempt.context));
    }
    if (!validInput(input)) return json(400, { error: "예측과 설명, 측정값을 확인하세요." });
    return json(200, await provider.diagnose(input));
  } catch (error) {
    if (error instanceof SyntaxError) return json(400, { error: "입력 형식을 확인하세요." });
    const status = error instanceof ProviderError && [429, 503].includes(error.status ?? 0) ? error.status! : 502;
    return json(status, { error: error instanceof ProviderError ? error.message : "AI 요청을 완료하지 못했습니다. 다시 시도하세요." });
  }
}

function staticResponse(request: Request): Response {
  const url = new URL(request.url);
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  const file = assetMap[path] ?? (!path.includes(".") ? assetMap["/index.html"] : undefined);
  if (!file) return new Response("찾을 수 없습니다.", { status: 404 });
  const [mime, encoded] = file;
  const raw = atob(encoded);
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  return new Response(bytes, {
    headers: { "content-type": mime, "cache-control": path.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache" },
  });
}

export default {
  fetch(request: Request, env: Env) {
    if (new URL(request.url).pathname.startsWith("/api/local/")) return api(request, env);
    if (new URL(request.url).pathname.startsWith("/api/shared/")) return sharedApi(request, env);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
    return staticResponse(request);
  },
};
