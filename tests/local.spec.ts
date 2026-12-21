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
    await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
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
    await expect(page.getByText("추가 문제 · 전압과 전류")).toBeVisible();
    await click("교사 대시보드");
    await page.locator("summary").filter({ hasText: "학생 01" }).click();
    await page.getByText("상세 진단 근거 보기").first().click();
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
    await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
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
    await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
    await expect(page.locator(".class-review")).toContainText(
      "제출자 10명 중 10명 분석 완료",
    );
    await expect(page.locator(".class-review button")).toHaveCount(0);
    await page.getByRole("tab", { name: /학생 확인/ }).click();
    await page.locator("summary").filter({ hasText: "학생 02" }).click();
    await page
      .locator(".detail-pane")
      .getByText("상세 진단 근거 보기")
      .first()
      .click();
    await expect(
      page.locator(".detail-pane").getByText("이전 근거 부족 →").first(),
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
    await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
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

test("두 탭 · 모의 Ollama 이력 전송과 재확인 전후 집계 및 실패 복구", async ({
  page: p,
  context,
}) => {
  const model = "gemma4:e4b";
  const messages: {
    stage: string;
    concept: string;
    history: { stage: string; response: string }[];
    current: { explanation: string };
  }[] = [];
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/tags")
      return res.end(JSON.stringify({ models: [{ name: model }] }));
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    const sent = JSON.parse(JSON.parse(body).messages[1].content);
    const send = (obj: unknown) =>
      res.end(JSON.stringify({ message: { content: JSON.stringify(obj) } }));
    if (!sent.current)
      return send(
        Object.fromEntries(
          ids.map((id) => [id, { mark: "근거 부족", quote: "", note: "" }]),
        ),
      );
    messages.push(sent);
    if (messages.length === 1) {
      res.writeHead(503);
      return res.end();
    }
    return send({
      mark: "근거 있음",
      quote: sent.current.explanation || sent.current.reason,
      note: "새 답변 확인",
    });
  });
  server.listen(11499, "127.0.0.1");
  await once(server, "listening");
  try {
    const t = await context.newPage();
    for (const page of [p, t]) await page.goto("/");
    t.on("dialog", (d) => d.accept());
    const click = async (page: typeof p, ...names: string[]) => {
      await page.bringToFront();
      for (const name of names)
        await page.getByRole("button", { name, exact: true }).click();
    };
    await click(t, "교사 대시보드");
    await t.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
    await click(t, "Ollama 모델 찾기");
    await t.getByLabel("서술형 진단 모델").selectOption(model);
    await click(p, "두 배가 된다");
    await p.getByLabel("예측 이유").fill("찍음");
    await click(p, "예측 제출");
    await click(t, "관찰 단계 열기");
    await click(p, "측정값 기록");
    for (let i = 0; i < 3; i++)
      await p.getByRole("slider", { name: "전압" }).press("ArrowRight");
    await click(p, "측정값 기록", "관찰 기록 제출");
    await click(t, "설명 단계 열기");
    await p.bringToFront();
    await p
      .getByLabel("설명", { exact: true })
      .fill(
        "3V에서 0.5A, 6V에서 1A였다. 저항이 일정하면 전압과 전류는 정비례한다. 저항을 높이면 전류도 커진다.",
      );
    await click(p, "설명 제출");
    await expect(p.getByRole("status")).toContainText("추가 문제 단계");
    await click(t, "후속 진단 단계 열기");
    await click(p, "2배", "저항이 커질수록 전류도 커진다", "응답 제출");
    await expect(p.getByText(/저항이 3배/)).toBeVisible();
    await click(t, "수업 종료 및 저장", "수업 종료 후 전체 배부");
    const row = t
      .locator("table")
      .first()
      .locator("tbody tr")
      .filter({ hasText: "저항과 전류" });
    await expect(row.locator("td").nth(1)).toContainText("0 → 0명");
    await click(
      p,
      "보충 과제",
      "2배",
      "저항이 커질수록 전류가 작아진다",
      "응답 제출",
      "새 문제로 확인하기",
    );
    await t.getByText(/학급 세부 지표/).click();
    await expect(t.getByText(/수업 0명 → 재확인 반영 0명/)).toBeVisible();
    await expect(row.locator("td").nth(1)).toContainText("0 → 0명");
    await click(p, "1/4배", "저항이 커질수록 전류가 작아진다");
    const explanation = "전압이 같으면 저항과 전류는 반비례한다.";
    await p.getByLabel("추가 설명").fill(explanation);
    await click(p, "응답 제출");
    await expect(p.getByRole("alert")).toContainText("503");
    await expect(p.getByLabel("추가 설명")).toHaveValue(explanation);
    await expect(t.getByText(/독립 재확인 제출 0/)).toBeVisible();
    await click(p, "응답 제출");
    await expect(p.locator(".notice")).toContainText(
      "수업을 마쳤을 때 · 선생님과 함께 다시 살펴봐요",
    );
    await expect(p.locator(".notice")).toContainText(
      "새 문제를 푼 뒤 · 답에서 이해한 점이 잘 드러났어요",
    );
    await expect(row.locator("td").nth(1)).toContainText("0 → 1명");
    await expect(t.getByText(/수업 0명 → 재확인 반영 1명/)).toBeVisible();
    await expect(t.getByText(/독립 재확인 제출 1/)).toBeVisible();
    await t.getByRole("tab", { name: /학생 확인/ }).click();
    await t.locator("#student-0 > summary").click();
    const record = t.locator(".detail-pane");
    await expect(record.locator(".answer")).toHaveCount(3);
    await expect(
      record.locator(".answer").last().locator("blockquote").first(),
    ).toHaveText(explanation);
    await expect(record).toContainText("재확인 후 · 이해 근거 확보");
    await p.reload();
    await expect(
      p.getByText("답에서 이해한 점이 잘 드러났어요", { exact: true }),
    ).toHaveCount(3);
    expect(messages.map((m) => m.stage)).toEqual(["재확인", "재확인"]);
    expect(messages.every((m) => m.concept === "resistance")).toBeTruthy();
    expect(messages[1].history.map((h) => h.stage)).toEqual([
      "수업",
      "후속",
      "연습",
    ]);
    expect(messages[1].current.explanation).toBe(explanation);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("QA · 04 직접 설명은 잘못된 모델 인용과 별도로 검증해 다음 개념으로 이동", async ({
  page,
}) => {
  const model = "gemma4:e4b";
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/tags")
      return res.end(JSON.stringify({ models: [{ name: model }] }));
    res.end(
      JSON.stringify({
        message: {
          content: JSON.stringify({
            mark: "근거 부족",
            quote: "이전 학생 답변",
            note: "근거를 확인할 수 없음",
          }),
        },
      }),
    );
  });
  server.listen(11499, "127.0.0.1");
  await once(server, "listening");
  try {
    await page.goto("/");
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    await page.getByLabel("학급", { exact: true }).selectOption("1");
    await click("교사 대시보드");
    await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
    await click("Ollama 모델 찾기");
    await page.getByLabel("서술형 진단 모델").selectOption(model);
    await click("수업 활동");
    await page.getByLabel("학생", { exact: true }).selectOption("3");
    await click("절반");
    await click("저항이 커질수록 전류가 작아진다");
    const explanation = "같은 전압에서 저항이 2배가 되면 전류는 절반이 된다.";
    await page.getByLabel("추가 설명").fill(explanation);
    await click("응답 제출");
    await expect(page.getByText("추가 문제 · 실험 자료 해석")).toBeVisible();
    await click("교사 대시보드");
    await page.locator("#student-3 > summary").click();
    const answer = page.locator(".detail-pane .answer");
    await expect(answer).toContainText("정답 · 근거 있음");
    await answer.getByText("판정 근거 보기").click();
    await expect(answer).toContainText("“" + explanation + "”");
    await expect(answer).not.toContainText("이전 학생 답변");
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
