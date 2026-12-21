import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { once } from "node:events";
import { ids } from "../src/content.ts";
test("Ollama 호환 HTTP 테스트 서버로 모델 선택, 실패 후 재제출, 인용 및 재진단 검증", async ({
  page,
}) => {
  const model = "gemma4:e4b";
  const quote = "저항을 그대로 두면 전압을 올렸을때 전류도 늘어나요!";
  let attempts = 0;
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/tags")
      return res.end(JSON.stringify({ models: [{ name: model }] }));
    if (req.url !== "/api/chat") {
      res.writeHead(404);
      return res.end();
    }
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    attempts++;
    if (attempts === 1 || attempts === 6) {
      res.writeHead(503);
      return res.end();
    }
    const output = Object.fromEntries(
      ids.map((id) => [
        id,
        { mark: "근거 부족", quote: "", note: "확인 필요" },
      ]),
    );
    output.voltage = {
      mark: "정성적 근거",
      quote: JSON.parse(body.messages[1].content).explain.split("!")[0] + "!",
      note: "정량적 관계 확인 필요",
    };
    res.end(JSON.stringify({ message: { content: JSON.stringify(output) } }));
  });
  server.listen(11499, "127.0.0.1");
  await once(server, "listening");
  try {
    await page.goto("/");
    await page
      .getByLabel("학급", { exact: true })
      .selectOption({ label: "2학년 1반" });
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("교사 대시보드");
    await click("Ollama 모델 찾기");
    await expect(page.getByRole("status")).toContainText("1개");
    await page.getByLabel("서술형 진단 모델").selectOption(model);
    await click("수업 활동");
    await click("두 배가 된다");
    await page.getByLabel("예측 이유").fill("뭔가... 그렇게 될것 같음");
    await click("예측 제출");
    await click("측정값 기록");
    for (let i = 0; i < 3; i++)
      await page.getByRole("slider", { name: "전압" }).press("ArrowRight");
    await click("측정값 기록");
    await click("관찰 기록 제출");
    await page
      .getByLabel("설명", { exact: true })
      .fill(quote + " 저항을 높이면 전류는 떨어질 것 같아요");
    await click("설명 제출");
    await expect(page.getByRole("alert")).toContainText("503");
    await click("설명 제출");
    await expect(page.getByText("추가 확인 · 전압과 전류")).toBeVisible();
    await click("교사 대시보드");
    await page.locator("summary").filter({ hasText: "학생 01" }).click();
    await expect(page.getByText("“" + quote + "”")).toBeVisible();
    for (const [id, text] of [
      ["voltage", quote],
      ["resistance", "저항을 높이면 전류는 떨어질 것 같아요"],
    ]) {
      const finding = page
        .locator(".finding")
        .filter({ hasText: "[" + id + "]" })
        .first();
      await expect(finding).toContainText("정성적 근거");
      await expect(finding).toContainText("“" + text + "”");
    }
    await click("Gemma로 다시 진단");
    await expect(page.getByText("이전 진단 1")).toBeVisible();
    await page.getByText("예시 답안 테스트").click();
    await click("예시 답안 분석");
    await expect(
      page
        .locator("section")
        .filter({ hasText: "예시 답안 테스트" })
        .locator(".finding"),
    ).toHaveCount(5);
    expect(attempts).toBe(4);
    await click("Gemma로 9명 재진단");
    await expect(page.getByText("Gemma로 1명 재진단")).toBeVisible();
    await expect(page.locator(".class-review")).toContainText(
      "학생 03 · Ollama 요청 실패",
    );
    expect(attempts).toBe(13);
    await click("Gemma로 1명 재진단");
    await expect(page.locator(".class-review")).toContainText(
      "제출자 10명 중 10명 분석 완료",
    );
    expect(attempts).toBe(14);
    await page.reload();
    await page
      .getByLabel("학급", { exact: true })
      .selectOption({ label: "2학년 1반" });
    await click("교사 대시보드");
    await expect(page.locator(".class-review")).toContainText(
      "제출자 10명 중 10명 분석 완료",
    );
    await expect(page.locator(".class-review button")).toHaveCount(0);
    await page.locator("summary").filter({ hasText: "학생 02" }).click();
    await expect(
      page.locator("details[open]").getByText("이전 근거 부족 →").first(),
    ).toBeVisible();
    const saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem("science.demo.v2")!)[1].students,
    );
    expect(saved[1].log).toHaveLength(6);
    expect(saved[1].prior[0]).toHaveLength(5);
    expect(saved[10].log).toHaveLength(0);
    expect(saved[11].log).toHaveLength(0);
    expect(saved[2].log[4].mark).toBe("계산 실수");
    expect(saved[7].log[2].response).toContain("반비례");
    // Existing results from the same model but a previous rubric must not be skipped.
    await page.evaluate(() => {
      const rooms = JSON.parse(localStorage.getItem("science.demo.v2")!);
      for (const e of rooms[1].students[2].log) delete e.revision;
      localStorage.setItem("science.demo.v2", JSON.stringify(rooms));
    });
    await page.reload();
    await page
      .getByLabel("학급", { exact: true })
      .selectOption({ label: "2학년 1반" });
    await click("교사 대시보드");
    await click("Gemma로 1명 재진단");
    await expect(page.locator(".class-review")).toContainText(
      "제출자 10명 중 10명 분석 완료",
    );
    expect(attempts).toBe(15);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
