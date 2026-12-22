import { externalBackend, type Task } from "./backend.ts";

// Optional server adapter. Bind a trusted SDK in server code only.
// The caller owns the credentials, endpoint, student-data permissions and rate limits.
type ChatRequest = {
  model: string;
  messages: { role: "system" | "user"; content: string }[];
  max_completion_tokens: number;
  stream: false;
  response_format: {
    type: "json_schema";
    json_schema: { name: string; strict: true; schema: object };
  };
};
type ChatResult = {
  choices?: {
    finish_reason?: string | null;
    message?: { refusal?: string | null; content?: string | null };
  }[];
};
export function structuredChatBackend(
  alias: string,
  model: string,
  allowed: readonly Task[],
  send: (
    body: ChatRequest,
    options: { signal: AbortSignal },
  ) => Promise<ChatResult>,
) {
  if (!model.trim()) throw Error("Missing model");
  return externalBackend(alias, allowed, async (request, signal) => {
    const result = await send(
      {
        model,
        messages: request.messages,
        max_completion_tokens: request.maxTokens,
        stream: false,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "science_" + request.task,
            strict: true,
            schema: request.schema,
          },
        },
      },
      { signal },
    );
    const choice = result.choices?.[0];
    if (
      result.choices?.length !== 1 ||
      choice?.finish_reason !== "stop" ||
      choice.message?.refusal ||
      typeof choice.message?.content !== "string"
    )
      throw Error("Missing or incomplete structured response");
    return choice.message.content;
  });
}
