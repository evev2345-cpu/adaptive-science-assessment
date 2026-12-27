import { ProviderError, type Generation, type ModelBackend } from "./backend.ts";

export const googleAlias = "google:gemma4-31b-26b";
type Fetcher = typeof fetch;
type ModelList = { models?: { name?: string; displayName?: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
type GenerationResult = { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } };

function googleSchema(input: object): object {
  const source = input as { type?: string; properties?: Record<string, object>; required?: string[]; enum?: readonly string[] };
  return {
    ...(source.type ? { type: source.type.toUpperCase() } : {}),
    ...(source.properties ? { properties: Object.fromEntries(Object.entries(source.properties).map(([key, value]) => [key, googleSchema(value)])) } : {}),
    ...(source.required ? { required: source.required } : {}),
    ...(source.enum ? { enum: source.enum } : {}),
  };
}

export function googleBackend(
  apiKey: string,
  fetcher: Fetcher = fetch,
  pause: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): ModelBackend {
  if (!apiKey) return {
    models: async () => [],
    complete: async () => { throw new ProviderError("Google AI Studio API 키가 설정되지 않았습니다."); },
  };
  let resolved: { primary: string; backup: string; expires: number } | undefined;
  async function modelIds() {
    if (resolved && resolved.expires > Date.now()) return resolved;
    const found: ModelList["models"] = [];
    let pageToken = "";
    for (let page = 0; page < 5; page++) {
      const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
      url.searchParams.set("pageSize", "1000");
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const response = await fetcher(url, { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new ProviderError("AI Studio 모델 목록을 확인할 수 없습니다.");
      const body = await response.json() as ModelList;
      found.push(...(body.models ?? []));
      pageToken = body.nextPageToken ?? "";
      if (!pageToken) break;
    }
    const pick = (size: "31b" | "26b") => found.find((m) =>
      /gemma[\s._-]*4/i.test((m.displayName ?? "") + " " + (m.name ?? "")) &&
      new RegExp(size, "i").test((m.displayName ?? "") + " " + (m.name ?? "")) &&
      (!m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
    )?.name;
    const primary = pick("31b"), backup = pick("26b");
    if (!primary || !backup) throw new ProviderError("AI Studio에서 Gemma 4 31B와 26B 모델을 모두 확인할 수 없습니다.");
    resolved = { primary, backup, expires: Date.now() + 5 * 60_000 };
    return resolved;
  }
  async function generate(name: string, request: Generation): Promise<string> {
    const modelId = name.replace(/^models\//, "");
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelId) + ":generateContent";
    const prompt = request.messages.map((m) => m.role.toUpperCase() + "\n" + m.content).join("\n\n") +
      "\n\nJSON 객체만 출력하세요. 필수 구조: " + JSON.stringify(request.schema);
    const response = await fetcher(url, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: request.task === "briefing" ? 1024 : request.task === "diagnose" ? 4096 : 2048,
          responseMimeType: "application/json",
          responseSchema: googleSchema(request.schema),
        },
      }),
      signal: AbortSignal.timeout(request.task === "diagnose" ? 120000 : 60000),
    });
    if (!response.ok) {
      const message = response.status === 429
        ? "AI Studio 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요."
        : response.status >= 500
          ? "AI Studio 모델 사용량이 많습니다. 잠시 후 다시 시도하세요."
          : "AI Studio 모델 요청을 확인할 수 없습니다.";
      const error = new ProviderError(message);
      error.status = response.status;
      throw error;
    }
    const result = await response.json() as GenerationResult;
    const candidate = result.candidates?.[0];
    if (!candidate || (candidate.finishReason && candidate.finishReason !== "STOP")) {
      console.warn("ScienceLab AI incomplete", JSON.stringify({ task: request.task, model: modelId, finishReason: candidate?.finishReason ?? "missing", outputTokens: result.usageMetadata?.candidatesTokenCount ?? null }));
      throw new ProviderError("AI Studio 모델 응답이 완료되지 않았습니다.");
    }
    const text = candidate.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!text || text.length > 32000) throw new ProviderError("AI Studio 응답 형식이 올바르지 않습니다.");
    console.info("ScienceLab AI usage", JSON.stringify({
      task: request.task, model: modelId,
      inputTokens: result.usageMetadata?.promptTokenCount ?? null,
      outputTokens: result.usageMetadata?.candidatesTokenCount ?? null,
    }));
    return text.replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, "");
  }
  return {
    models: async () => { await modelIds(); return [googleAlias]; },
    async complete(model, request) {
      if (model !== googleAlias) throw new ProviderError("허용되지 않은 모델입니다.");
      const { primary, backup } = await modelIds();
      try {
        return await generate(primary, request);
      } catch (error) {
        const status = error instanceof ProviderError ? error.status : undefined;
        const temporary = status === 429 || status === 500 || status === 502 || status === 503 || status === 504 ||
          error instanceof TypeError || (error instanceof Error && error.name === "TimeoutError");
        if (!temporary) throw error;
        console.warn("ScienceLab AI fallback", JSON.stringify({ task: request.task, from: primary, to: backup, status: status ?? "network" }));
        try {
          return await generate(backup, request);
        } catch (backupError) {
          const retryable = backupError instanceof ProviderError && [500, 502, 503, 504].includes(backupError.status ?? 0);
          if (!retryable) throw backupError;
          await pause(2000 + Math.floor(Math.random() * 500));
          return generate(backup, request);
        }
      }
    },
  };
}
