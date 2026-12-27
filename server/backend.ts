import type { AIProvider } from "../src/provider.ts";
export type Task = "diagnose" | "check" | "briefing";
export type Generation = {
  task: Task;
  messages: { role: "system" | "user"; content: string }[];
  schema: object;
  maxTokens: number;
};
export interface ModelBackend {
  models(): Promise<string[]>;
  complete(model: string, request: Generation): Promise<string>;
}
export interface AssessmentProvider extends AIProvider {
  choosePrompt(input: unknown): Promise<{ choice: "A" | "B" }>;
}
export class ProviderError extends Error {
  status?: number;
}
// Server-only injection point. SDK credentials and remote model IDs stay in the caller's closure.
// No endpoint, credentials or external provider can be selected by browser input.
export function externalBackend(
  alias: string,
  allowed: readonly Task[],
  invoke: (request: Generation, signal: AbortSignal) => Promise<string>,
  timeoutMs = 30000,
): ModelBackend {
  const tasks = new Set(allowed);
  if (
    !/^external:[a-z0-9._-]{1,64}$/i.test(alias) ||
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 180000
  )
    throw new Error("Invalid server configuration");
  return {
    async models() {
      return tasks.size ? [alias] : [];
    },
    async complete(model, request) {
      if (model !== alias || !tasks.has(request.task))
        throw new ProviderError("허용되지 않은 모델 또는 작업입니다.");
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error());
            controller.abort();
          }, timeoutMs);
        });
        const raw = await Promise.race([
          invoke(request, controller.signal),
          timeout,
        ]);
        if (typeof raw !== "string" || !raw.trim() || raw.length > 32000)
          throw Error();
        return raw;
      } catch {
        throw new ProviderError(
          "외부 모델 요청을 완료하지 못했습니다. 기존 결과를 유지합니다.",
        );
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
