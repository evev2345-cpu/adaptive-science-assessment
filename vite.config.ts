import { parseAttempt } from "./src/attempt.ts";
import { defineConfig, type Connect } from "vite";
import {
  briefingInput,
  choosePrompt,
  LocalError,
  models,
  ollama,
  validInput,
} from "./server/ollama.ts";

const api: Connect.NextHandleFunction = async (req, res) => {
  const send = (status: number, data: unknown) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(data));
  };
  const host = req.headers.host;
  if (
    !host ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
    req.headers["x-science-lab"] !== "1" ||
    (req.headers.origin && req.headers.origin !== "http://" + host) ||
    !["::1", "127.0.0.1", "::ffff:127.0.0.1"].includes(
      req.socket.remoteAddress ?? "",
    )
  )
    return send(403, { error: "로컬 PC에서만 연결할 수 있습니다." });
  try {
    if (req.method === "GET" && req.url === "/models")
      return send(200, await models());
    if (
      req.method !== "POST" ||
      (req.url !== "/diagnose" &&
        req.url !== "/check" &&
        req.url !== "/briefing")
    )
      return send(404, { error: "지원하지 않는 요청입니다." });
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 16000)
        return send(413, { error: "입력 크기를 확인하세요." });
    }
    const { model, input } = JSON.parse(body);
    if (req.url === "/briefing") {
      if (typeof model !== "string" || !briefingInput(input))
        return send(400, { error: "학급 집계를 확인하세요." });
      return send(200, await choosePrompt(model, input));
    }
    if (req.url === "/check") {
      const a = parseAttempt(input);
      if (typeof model !== "string" || !a)
        return send(400, { error: "문항과 응답을 확인하세요." });
      return send(
        200,
        await ollama(model).check(a.question, a.answer, a.reason, a.context),
      );
    }
    if (typeof model !== "string" || !validInput(input))
      return send(400, { error: "예측과 설명, 측정값을 확인하세요." });
    send(200, await ollama(model).diagnose(input));
  } catch (e) {
    send(502, {
      error:
        e instanceof LocalError
          ? e.message
          : "로컬 진단 요청을 처리하지 못했습니다.",
    });
  }
};
export default defineConfig({
  plugins: [
    {
      name: "local-ollama",
      configureServer(s) {
        s.middlewares.use("/api/local", api);
      },
      configurePreviewServer(s) {
        s.middlewares.use("/api/local", api);
      },
    },
  ],
});
