import { ProviderError as LocalError, type ModelBackend } from "./backend.ts";
import { createProvider } from "./assessment.ts";
export { LocalError };
export {
  parseEvidence,
  validInput,
  evaluateAttempt,
  briefingInput,
} from "./assessment.ts";
async function request(path: string, body?: object) {
  try {
    const port = Number(process.env.OLLAMA_LOCAL_PORT || 11434);
    const res = await fetch("http://127.0.0.1:" + port + "/api/" + path, {
      redirect: "error",
      signal: AbortSignal.timeout(body ? 180000 : 5000),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    if (!res.ok)
      throw new LocalError(
        "Ollama 요청 실패 (" +
          res.status +
          "). 모델과 메모리, Ollama 버전을 확인하세요.",
      );
    return await res.json();
  } catch (err) {
    if (err instanceof LocalError) throw err;
    if (err instanceof Error && err.name === "TimeoutError")
      throw new LocalError(
        "Ollama 응답 시간이 초과되었습니다. 다시 시도하세요.",
      );
    throw new LocalError(
      "Ollama에 연결할 수 없습니다. 이 PC에서 Ollama를 실행한 뒤 다시 시도하세요.",
    );
  }
}
export async function models(): Promise<string[]> {
  const { models } = await request("tags");
  return models
    .filter(
      (m: any) =>
        typeof m.name === "string" &&
        /(^|\/)gemma[-_.]?4(?:[:._-]|$)/i.test(m.name) &&
        !m.remote_model &&
        !m.remote_host &&
        !/cloud/i.test(m.name),
    )
    .map((m: any) => m.name);
}

export const ollamaBackend: ModelBackend = {
  models,
  async complete(model, { schema, maxTokens, messages }) {
    if (!(await models()).includes(model))
      throw new LocalError("설치된 로컬 Gemma 4 모델을 다시 선택하세요.");
    const result = await request("chat", {
      model,
      stream: false,
      think: false,
      format: schema,
      options: { temperature: 0, num_predict: maxTokens },
      messages,
    });
    const text = result?.message?.content;
    if (typeof text !== "string")
      throw new LocalError("모델 응답 형식을 확인하세요.");
    return text;
  },
};
// Keep the existing local QA and replay entry points.
export const ollama = (model: string) => createProvider(ollamaBackend, model);
export const choosePrompt = (model: string, input: unknown) =>
  ollama(model).choosePrompt(input);
